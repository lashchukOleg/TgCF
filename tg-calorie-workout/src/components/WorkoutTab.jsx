import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Ghost,
  Keyboard,
  Mic,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Trophy,
  Weight,
  X,
} from 'lucide-react';
import {
  EXERCISE_CATALOG,
  MESOCYCLE_WEEKS,
  WORKOUT_PRESETS,
  formatFullDateRu,
  formatWeekRange,
  getMesocycleForWeek,
  getMondayStr,
  getRecommendedProgression,
  getTargetSets,
  getWeekDays,
} from '../data/workoutPresets';
import {
  addCalendarWorkout,
  callServerless,
  deleteCalendarWorkout,
  getCalendarWorkouts,
  getCustomPrograms,
} from '../lib/tgBridge';
import { localDateStr } from '../lib/date';
import { confirmAction, haptic } from '../lib/tgUi';
import { toast } from '../lib/toast';
import ExercisePickerModal from './ExercisePickerModal';
import { EmptyState, Spinner } from './ui';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.split(',')[1] || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function calcWorkoutVolume(exercises) {
  if (!Array.isArray(exercises)) return 0;
  let total = 0;
  for (const ex of exercises) {
    for (const s of ex.sets || []) {
      total += (Number(s.weightKg) || 0) * (Number(s.reps) || 0);
    }
  }
  return Math.round(total);
}

function formatVolume(kg) {
  return kg >= 10000 ? `${(kg / 1000).toFixed(1)} т` : `${kg.toLocaleString('ru-RU')} кг`;
}

const WEEK_BADGE_CLASS = {
  deload: 'badge-success',
  heavy: 'badge-danger',
};

export default function WorkoutTab({ profile, onProfileUpdate }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const todayStr = localDateStr();
  const [selectedDate, setSelectedDate] = useState(todayStr);

  // { id, date, exercises: [{ id, name, muscle, progressionType, sets: [{ weightKg, reps }] }], notes }
  const [calendarWorkouts, setCalendarWorkouts] = useState(() => getCalendarWorkouts());

  const [isEditing, setIsEditing] = useState(false);
  const [draftExercises, setDraftExercises] = useState([]);
  const [draftNotes, setDraftNotes] = useState('');
  const [showPicker, setShowPicker] = useState(false);

  const [recording, setRecording] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [showTextBox, setShowTextBox] = useState(false);
  const [quickText, setQuickText] = useState('');
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  useEffect(() => {
    if (!profile.cycleStartDate) {
      const startMon = getMondayStr(new Date());
      callServerless('updateProfile', { cycleStartDate: startMon });
      onProfileUpdate({ cycleStartDate: startMon });
    }
  }, [profile.cycleStartDate]);

  const activePreset =
    WORKOUT_PRESETS.find((p) => p.id === profile.activePresetId) || WORKOUT_PRESETS[0];

  const programDays = useMemo(() => {
    const custom = getCustomPrograms()[activePreset.id];
    const base = custom || activePreset.days;
    return base.map((d, idx) => ({
      ...d,
      weekday:
        typeof d.weekday === 'number'
          ? d.weekday
          : activePreset.days[idx]?.weekday ?? idx,
    }));
  }, [activePreset, profile._programRev]);

  const weekDays = useMemo(() => getWeekDays(weekOffset), [weekOffset]);

  const { cycleNumber, weekNumber: currentWeek } = useMemo(
    () => getMesocycleForWeek(profile.cycleStartDate, weekDays[0].dateStr),
    [profile.cycleStartDate, weekDays]
  );

  const weekMeta = MESOCYCLE_WEEKS.find((w) => w.week === currentWeek) || MESOCYCLE_WEEKS[0];

  function getSavedForDate(dateStr) {
    return calendarWorkouts.find((w) => w.date === dateStr && Array.isArray(w.exercises)) || null;
  }

  // Последняя сессия упражнения ДО beforeDate
  function getLastExerciseHistory(exerciseName, beforeDate) {
    const target = String(exerciseName || '').trim().toLowerCase();
    const earlier = calendarWorkouts
      .filter((w) => w.date < beforeDate && Array.isArray(w.exercises))
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    for (const w of earlier) {
      const found = w.exercises.find((e) => e.name.trim().toLowerCase() === target);
      if (found && found.sets?.length) {
        const bestSet = found.sets.reduce(
          (best, s) => ((Number(s.weightKg) || 0) >= (Number(best.weightKg) || 0) ? s : best),
          found.sets[0]
        );
        if ((Number(bestSet.weightKg) || 0) > 0 || (Number(bestSet.reps) || 0) > 0) {
          return {
            date: w.date,
            weightKg: Number(bestSet.weightKg) || 0,
            reps: Number(bestSet.reps) || 0,
            setsCount: found.sets.length,
          };
        }
      }
    }
    return null;
  }

  function getPreviousMaxWeight(exerciseName, beforeDate) {
    const target = String(exerciseName || '').trim().toLowerCase();
    let maxW = 0;
    for (const w of calendarWorkouts) {
      if (w.date >= beforeDate || !Array.isArray(w.exercises)) continue;
      for (const ex of w.exercises) {
        if (ex.name.trim().toLowerCase() !== target) continue;
        for (const s of ex.sets || []) {
          if ((Number(s.weightKg) || 0) > maxW) maxW = Number(s.weightKg);
        }
      }
    }
    return maxW;
  }

  const savedWorkout = getSavedForDate(selectedDate);

  useEffect(() => {
    const existing = getSavedForDate(selectedDate);
    if (existing) {
      setIsEditing(false);
      setDraftExercises(existing.exercises || []);
      setDraftNotes(existing.notes || '');
    } else {
      setIsEditing(true);
      setDraftExercises([]);
      setDraftNotes('');
    }
  }, [selectedDate, calendarWorkouts.length]);

  const weekStats = useMemo(() => {
    const dateSet = new Set(weekDays.map((d) => d.dateStr));
    const weekWorkouts = calendarWorkouts.filter(
      (w) => dateSet.has(w.date) && Array.isArray(w.exercises) && w.exercises.length > 0
    );
    const volume = weekWorkouts.reduce((acc, w) => acc + calcWorkoutVolume(w.exercises), 0);
    return { count: weekWorkouts.length, volume };
  }, [weekDays, calendarWorkouts]);

  const plannedThisWeek = useMemo(
    () => weekDays.filter((wd) => programDays.some((d) => d.weekday === wd.weekday)).length,
    [weekDays, programDays]
  );

  const selectedDayInfo =
    weekDays.find((d) => d.dateStr === selectedDate) ||
    weekDays.find((d) => d.dateStr === todayStr) ||
    weekDays[0];

  const ghostDay = programDays.find((d) => d.weekday === selectedDayInfo.weekday) || null;

  function goToWeek(next) {
    haptic.select();
    setWeekOffset(next);
    const days = getWeekDays(next);
    setSelectedDate(next === 0 ? todayStr : days[0].dateStr);
  }

  function addExerciseToDraft(exCatalog) {
    const hist = getLastExerciseHistory(exCatalog.name, selectedDate);
    const prog = getRecommendedProgression(hist?.weightKg, exCatalog, currentWeek);
    const defaultWeight = prog.weightKg ? String(prog.weightKg) : hist?.weightKg ? String(hist.weightKg) : '';
    const defaultReps = hist?.reps ? String(hist.reps) : '10';
    const targetSetsCount = getTargetSets(exCatalog, currentWeek, hist?.setsCount);

    const sets = Array.from({ length: Math.max(1, targetSetsCount) }, () => ({
      weightKg: defaultWeight,
      reps: defaultReps,
    }));

    setDraftExercises((prev) => [
      ...prev,
      {
        id: exCatalog.id || `ex_${Date.now()}`,
        name: exCatalog.name,
        muscle: exCatalog.muscle || '',
        progressionType: exCatalog.progressionType || 'upper_compound',
        compound: Boolean(exCatalog.compound),
        sets,
      },
    ]);
    setIsEditing(true);
    setShowPicker(false);
  }

  function handleLoadGhostPlan() {
    if (!ghostDay) return;
    haptic.tap();
    const loaded = ghostDay.exercises.map((ex) => {
      const hist = getLastExerciseHistory(ex.name, selectedDate);
      const prog = getRecommendedProgression(hist?.weightKg, ex, currentWeek);
      const w = prog.weightKg ? String(prog.weightKg) : hist?.weightKg ? String(hist.weightKg) : '';
      const r = hist?.reps ? String(hist.reps) : '10';
      const count = getTargetSets(ex, currentWeek, hist?.setsCount);
      return {
        id: ex.id,
        name: ex.name,
        muscle: ex.muscle || '',
        progressionType: ex.progressionType || 'upper_compound',
        compound: Boolean(ex.compound),
        sets: Array.from({ length: Math.max(1, count) }, () => ({ weightKg: w, reps: r })),
      };
    });
    setDraftExercises(loaded);
    setIsEditing(true);
  }

  function updateSet(exIdx, setIdx, field, val) {
    setDraftExercises((prev) =>
      prev.map((ex, i) =>
        i !== exIdx
          ? ex
          : {
              ...ex,
              sets: ex.sets.map((s, j) => (j !== setIdx ? s : { ...s, [field]: val })),
            }
      )
    );
  }

  function addSet(exIdx) {
    haptic.tap();
    setDraftExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const last = ex.sets[ex.sets.length - 1] || { weightKg: '', reps: '10' };
        return { ...ex, sets: [...ex.sets, { ...last }] };
      })
    );
  }

  function removeSet(exIdx, setIdx) {
    haptic.tap();
    setDraftExercises((prev) =>
      prev.map((ex, i) =>
        i !== exIdx ? ex : { ...ex, sets: ex.sets.filter((_, j) => j !== setIdx) }
      )
    );
  }

  function removeExercise(exIdx) {
    haptic.tap();
    setDraftExercises((prev) => prev.filter((_, i) => i !== exIdx));
  }

  function startEditingSaved() {
    haptic.tap();
    setDraftExercises(
      savedWorkout.exercises.map((ex) => ({
        ...ex,
        sets: (ex.sets || []).map((s) => ({
          weightKg: String(s.weightKg || ''),
          reps: String(s.reps || ''),
        })),
      }))
    );
    setDraftNotes(savedWorkout.notes || '');
    setIsEditing(true);
  }

  function cancelEditing() {
    haptic.tap();
    setDraftExercises(savedWorkout?.exercises || []);
    setDraftNotes(savedWorkout?.notes || '');
    setIsEditing(false);
  }

  async function handleSaveDayWorkout() {
    const cleaned = draftExercises
      .filter((ex) => ex.sets.length > 0)
      .map((ex) => ({
        ...ex,
        sets: ex.sets.map((s) => ({
          weightKg: Number(s.weightKg) || 0,
          reps: Number(s.reps) || 0,
        })),
      }));

    try {
      const existing = getSavedForDate(selectedDate);
      if (existing) {
        await deleteCalendarWorkout(existing.id);
      }
      if (cleaned.length > 0 || draftNotes.trim()) {
        await addCalendarWorkout({
          date: selectedDate,
          exercises: cleaned,
          notes: draftNotes.trim(),
        });
      }
      setCalendarWorkouts(getCalendarWorkouts());
      setIsEditing(false);
      toast.success(`Тренировка сохранена · ${formatVolume(calcWorkoutVolume(cleaned))}`);
    } catch (err) {
      toast.error(err.message || 'Не удалось сохранить тренировку');
    }
  }

  async function handleDeleteSavedWorkout() {
    const existing = getSavedForDate(selectedDate);
    if (!existing) return;
    haptic.warning();
    const ok = await confirmAction('Удалить тренировку за этот день?');
    if (!ok) return;
    await deleteCalendarWorkout(existing.id);
    setCalendarWorkouts(getCalendarWorkouts());
    setDraftExercises([]);
    setDraftNotes('');
    setIsEditing(true);
    toast.info('Тренировка удалена');
  }

  function applyAiParsedExercises(res) {
    const parsed = (res?.exercises || []).map((item, idx) => {
      const cat = EXERCISE_CATALOG.find(
        (c) => c.name.toLowerCase() === String(item.name || '').toLowerCase()
      );
      return {
        id: cat?.id || `ai_${Date.now()}_${idx}`,
        name: item.name || 'Упражнение',
        muscle: cat?.muscle || '',
        progressionType: cat?.progressionType || 'upper_compound',
        sets: (item.sets || [{ weightKg: 0, reps: 10 }]).map((s) => ({
          weightKg: String(s.weightKg || ''),
          reps: String(s.reps || 10),
        })),
      };
    });
    if (parsed.length > 0) {
      setDraftExercises((prev) => [...prev, ...parsed]);
      if (res.notes) setDraftNotes((prev) => (prev ? `${prev}\n${res.notes}` : res.notes));
      setIsEditing(true);
      toast.success(`Распознано упражнений: ${parsed.length}. Проверьте и сохраните`);
    } else {
      toast.error('Не удалось распознать упражнения');
    }
  }

  async function handleVoiceToggle() {
    if (recording) {
      haptic.tap();
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setAiLoading(true);
        try {
          const audioBase64 = await fileToBase64(blob);
          const res = await callServerless('parseVoiceWorkout', {
            audioBase64,
            mimeType: blob.type || 'audio/webm',
          });
          applyAiParsedExercises(res);
        } catch (err) {
          toast.error(err.message);
        } finally {
          setAiLoading(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      haptic.tap();
      setRecording(true);
    } catch {
      toast.error('Доступ к микрофону запрещён или недоступен');
    }
  }

  async function handleQuickTextParse(e) {
    e.preventDefault();
    if (!quickText.trim()) return;
    setAiLoading(true);
    try {
      const res = await callServerless('parseVoiceWorkout', { transcript: quickText.trim() });
      applyAiParsedExercises(res);
      setQuickText('');
      setShowTextBox(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  const draftVolume = calcWorkoutVolume(draftExercises);

  return (
    <div>
      {showPicker && (
        <ExercisePickerModal
          onSelect={addExerciseToDraft}
          onClose={() => setShowPicker(false)}
          getLastWeight={(name) => getLastExerciseHistory(name, selectedDate)}
        />
      )}

      {/* Неделя + мезоцикл */}
      <div className="week-nav">
        <button
          type="button"
          className="icon-btn"
          onClick={() => goToWeek(weekOffset - 1)}
          aria-label="Предыдущая неделя"
        >
          <ChevronLeft size={18} />
        </button>

        <div className="week-nav-center">
          <div className="muted text-xs">{formatWeekRange(weekDays)}</div>
          <div className="week-nav-title">
            <span>
              Цикл {cycleNumber} · Нед. {currentWeek}
            </span>
            <span className={`badge ${WEEK_BADGE_CLASS[weekMeta.kind] || 'badge-accent'}`}>
              {weekMeta.badge}
            </span>
          </div>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => goToWeek(weekOffset + 1)}
          aria-label="Следующая неделя"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Календарь недели */}
      <div className="day-strip">
        {weekDays.map((wd) => {
          const programDay = programDays.find((d) => d.weekday === wd.weekday);
          const daySaved = getSavedForDate(wd.dateStr);
          const isCompleted = Boolean(daySaved && daySaved.exercises?.length > 0);
          const isPlanned = Boolean(programDay) && !isCompleted;
          const cls = [
            'day-cell',
            selectedDate === wd.dateStr && 'is-selected',
            isCompleted && 'is-done',
            isPlanned && 'is-planned',
            wd.dateStr === todayStr && 'is-today',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={wd.dateStr}
              type="button"
              className={cls}
              onClick={() => {
                if (selectedDate !== wd.dateStr) haptic.select();
                setSelectedDate(wd.dateStr);
              }}
              aria-label={`${wd.label} ${wd.dayNum}${isCompleted ? ', выполнено' : isPlanned ? ', по плану' : ''}`}
            >
              <span className="dow">{wd.label}</span>
              <span className="dnum">{wd.dayNum}</span>
              <span className="dot" />
            </button>
          );
        })}
      </div>

      {/* Статистика недели */}
      <div className="stat-row">
        <div className="stat">
          <span className="stat-icon">
            <CalendarCheck size={17} />
          </span>
          <div>
            <div className="stat-value num">
              {weekStats.count}
              {plannedThisWeek > 0 && <span className="muted"> / {plannedThisWeek}</span>}
            </div>
            <div className="muted text-xs">тренировок</div>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon">
            <Weight size={17} />
          </span>
          <div>
            <div className="stat-value num">{formatVolume(weekStats.volume)}</div>
            <div className="muted text-xs">объём за неделю</div>
          </div>
        </div>
      </div>

      {/* Голос / текст */}
      <div className="action-row">
        <button
          type="button"
          className={`btn grow ${recording ? 'is-recording' : ''}`}
          disabled={aiLoading}
          onClick={handleVoiceToggle}
        >
          {aiLoading ? <Spinner /> : recording ? <Square size={15} fill="currentColor" /> : <Mic size={17} />}
          <span>{recording ? 'Остановить запись' : aiLoading ? 'Разбираем…' : 'Записать голосом'}</span>
        </button>
        <button
          type="button"
          className={`btn ${showTextBox ? '' : 'btn-secondary'}`}
          onClick={() => {
            haptic.tap();
            setShowTextBox(!showTextBox);
          }}
          aria-label="Ввести текстом"
        >
          <Keyboard size={17} /> Текстом
        </button>
      </div>

      {showTextBox && (
        <form onSubmit={handleQuickTextParse} className="card stack-sm">
          <textarea
            className="textarea"
            rows={2}
            autoFocus
            placeholder="Например: жим гантелей 24 кг 3 по 10, махи 10 кг 3 по 12"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
          />
          <button type="submit" className="btn btn-sm" disabled={aiLoading || !quickText.trim()}>
            {aiLoading ? <Spinner /> : <Sparkles size={15} />} Распознать в подходы
          </button>
        </form>
      )}

      {/* Карточка выбранного дня */}
      <div className="card">
        <div className="card-title" style={{ alignItems: 'flex-start' }}>
          <div>
            <div>{formatFullDateRu(selectedDate)}</div>
            <div className="muted text-xs" style={{ fontWeight: 400 }}>
              {weekMeta.description}
            </div>
          </div>
          {selectedDate !== todayStr && (
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                haptic.select();
                setWeekOffset(0);
                setSelectedDate(todayStr);
              }}
            >
              Сегодня
            </button>
          )}
        </div>

        {savedWorkout && !isEditing ? (
          /* --- Просмотр сохранённой тренировки --- */
          <div>
            {savedWorkout.exercises.map((ex, idx) => {
              const prevMax = getPreviousMaxWeight(ex.name, selectedDate);
              const curMax = Math.max(...(ex.sets || []).map((s) => Number(s.weightKg) || 0), 0);
              const isPR = curMax > 0 && prevMax > 0 && curMax > prevMax;

              return (
                <div key={`${ex.id}-${idx}`} className="tile">
                  <div className="tile-head">
                    <span>{ex.name}</span>
                    {isPR && (
                      <span className="badge badge-warning">
                        <Trophy size={12} /> Рекорд
                      </span>
                    )}
                  </div>

                  {(ex.sets || []).map((s, sIdx) => (
                    <div key={sIdx} className="set-view num">
                      <span className="set-num">{sIdx + 1}</span>
                      <strong>{s.weightKg} кг</strong>
                      <span className="muted">×</span>
                      <strong>{s.reps}</strong>
                    </div>
                  ))}
                </div>
              );
            })}

            {savedWorkout.notes && (
              <div className="hint-box" style={{ marginTop: 10 }}>
                {savedWorkout.notes}
              </div>
            )}

            <div className="volume-total muted">
              Общий объём: <strong className="num" style={{ color: 'var(--text)' }}>
                {formatVolume(calcWorkoutVolume(savedWorkout.exercises))}
              </strong>
            </div>

            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-secondary grow" onClick={startEditingSaved}>
                <Pencil size={16} /> Редактировать
              </button>
              <button
                type="button"
                className="btn btn-danger-soft"
                onClick={handleDeleteSavedWorkout}
                aria-label="Удалить тренировку"
              >
                <Trash2 size={17} />
              </button>
            </div>
          </div>
        ) : (
          /* --- Редактор / новая тренировка --- */
          <div className="stack-sm">
            {ghostDay && draftExercises.length === 0 && (
              <button type="button" className="dashed-action" onClick={handleLoadGhostPlan}>
                <div className="dashed-action-title">
                  <Ghost size={16} /> План на этот день: {ghostDay.title}
                </div>
                <div className="muted text-xs" style={{ marginTop: 2 }}>
                  Нажмите, чтобы загрузить упражнения недели {currentWeek} ({weekMeta.badge})
                </div>
              </button>
            )}

            {!ghostDay && draftExercises.length === 0 && (
              <EmptyState icon={Dumbbell} title="День отдыха по плану">
                Можно всё равно записать тренировку — добавьте упражнение или надиктуйте её
              </EmptyState>
            )}

            {draftExercises.map((ex, exIdx) => {
              const prevHist = getLastExerciseHistory(ex.name, selectedDate);
              const prog = getRecommendedProgression(prevHist?.weightKg, ex, currentWeek);
              const recSets = getTargetSets(ex, currentWeek, prevHist?.setsCount);

              return (
                <div key={`${ex.id}-${exIdx}`} className="tile stack-sm" style={{ marginTop: 0 }}>
                  <div className="row">
                    <span className="strong">{ex.name}</span>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm is-plain"
                      onClick={() => removeExercise(exIdx)}
                      aria-label="Убрать упражнение"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {prevHist && (
                    <div className="hint-box">
                      <span className="muted">Прошлый раз: </span>
                      <strong className="num">
                        {prevHist.weightKg} кг × {prevHist.reps}
                      </strong>{' '}
                      <span className="muted">({prevHist.setsCount} подх.)</span>
                      {prog.weightKg ? (
                        <div className="row-start" style={{ gap: 4, marginTop: 2 }}>
                          <TrendingUp size={14} className="text-accent" />
                          <span>
                            Цель: <strong className="num">{prog.weightKg} кг · {recSets} подх.</strong>{' '}
                            <span className="muted">{prog.hint}</span>
                          </span>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {ex.sets.map((s, sIdx) => (
                    <div key={sIdx} className="set-row">
                      <span className="set-num">{sIdx + 1}</span>
                      <input
                        className="input input-sm num"
                        type="number"
                        inputMode="decimal"
                        step="2.5"
                        placeholder="кг"
                        aria-label={`Подход ${sIdx + 1}, вес`}
                        value={s.weightKg}
                        onChange={(e) => updateSet(exIdx, sIdx, 'weightKg', e.target.value)}
                      />
                      <span className="muted" style={{ textAlign: 'center' }}>
                        ×
                      </span>
                      <input
                        className="input input-sm num"
                        type="number"
                        inputMode="numeric"
                        placeholder="повт."
                        aria-label={`Подход ${sIdx + 1}, повторения`}
                        value={s.reps}
                        onChange={(e) => updateSet(exIdx, sIdx, 'reps', e.target.value)}
                      />
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm is-plain"
                        onClick={() => removeSet(exIdx, sIdx)}
                        aria-label="Удалить подход"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}

                  <button type="button" className="link-btn row-start" style={{ gap: 4 }} onClick={() => addSet(exIdx)}>
                    <Plus size={14} /> Добавить подход
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={() => {
                haptic.tap();
                setShowPicker(true);
              }}
            >
              <Plus size={17} /> Добавить упражнение
            </button>

            <textarea
              className="textarea"
              rows={2}
              placeholder="Заметки: самочувствие, техника…"
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
            />

            {draftExercises.length > 0 && (
              <div className="muted text-sm" style={{ textAlign: 'center' }}>
                Объём: <strong className="num" style={{ color: 'var(--text)' }}>{formatVolume(draftVolume)}</strong>
              </div>
            )}

            <div className="row" style={{ gap: 8 }}>
              {savedWorkout && (
                <button type="button" className="btn btn-ghost" onClick={cancelEditing}>
                  Отмена
                </button>
              )}
              <button
                type="button"
                className="btn grow"
                disabled={draftExercises.length === 0 && !draftNotes.trim() && !savedWorkout}
                onClick={handleSaveDayWorkout}
              >
                <Save size={17} /> Сохранить тренировку
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
