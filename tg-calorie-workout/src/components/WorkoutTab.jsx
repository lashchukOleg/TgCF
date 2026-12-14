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
  Repeat,
  Save,
  Sparkles,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
  Trophy,
  Weight,
  X,
} from 'lucide-react';
import {
  MESOCYCLE_WEEKS,
  WORKOUT_PRESETS,
  formatFullDateRu,
  canonicalExerciseName,
  findCatalogExercise,
  fmtKg,
  formatWeekRange,
  getMesocycleForWeek,
  getMondayStr,
  getRecommendation,
  getWeekDays,
  getWeekNumberForDate,
  resolveExerciseMeta,
  summarizeSession,
} from '../data/workoutPresets';
import {
  getNextProgramDay,
  getScheduleMode,
  inferProgramDayKey,
  stripWeekdayPrefix,
} from '../data/workoutQueue';
import {
  addCalendarWorkout,
  callServerless,
  deleteCalendarWorkout,
  getCalendarWorkouts,
  getCustomPrograms,
} from '../lib/tgBridge';
import { localDateStr } from '../lib/date';
import { MAX_RECORDING_MS, blobToBase64, recorderOptions } from '../lib/media';
import { useElapsedSeconds } from '../lib/useElapsed';
import { confirmAction, haptic } from '../lib/tgUi';
import { LIMITS, checkRange, validateSets } from '../lib/limits';
import { toast } from '../lib/toast';
import ExercisePickerModal from './ExercisePickerModal';
import AnalysisCard from './AnalysisCard';
import { collectCustomExercises } from '../data/customExercises';
import { analysisStatus } from '../lib/workoutAnalysis';
import { analyzeWorkout, summarizeWeek, useAnalyses } from '../lib/useWorkoutAnalyzer';
import { EmptyState, Spinner } from './ui';

function calcWorkoutVolume(exercises) {
  if (!Array.isArray(exercises)) return 0;
  let total = 0;
  for (const ex of exercises) {
    // В гравитроне вес — это помощь, в тоннаж его не считаем
    if (resolveExerciseMeta(ex).equipment === 'assisted') continue;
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
  // Какой день программы выполняется (сохраняется с тренировкой — по нему считается очередь)
  const [draftDayKey, setDraftDayKey] = useState(null);
  const analyses = useAnalyses();
  const [showPicker, setShowPicker] = useState(false);

  const [recording, setRecording] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [showTextBox, setShowTextBox] = useState(false);
  const [quickText, setQuickText] = useState('');
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordLimitRef = useRef(null);
  const aiSeconds = useElapsedSeconds(aiLoading);

  useEffect(() => () => clearTimeout(recordLimitRef.current), []);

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
  const scheduleMode = getScheduleMode(profile);
  const isQueue = scheduleMode === 'queue';
  const dayTitle = (day) => (isQueue ? stripWeekdayPrefix(day?.title) : day?.title || '');

  const { cycleNumber, weekNumber: currentWeek } = useMemo(
    () => getMesocycleForWeek(profile.cycleStartDate, weekDays[0].dateStr),
    [profile.cycleStartDate, weekDays]
  );

  const weekMeta = MESOCYCLE_WEEKS.find((w) => w.week === currentWeek) || MESOCYCLE_WEEKS[0];

  function getSavedForDate(dateStr) {
    return calendarWorkouts.find((w) => w.date === dateStr && Array.isArray(w.exercises)) || null;
  }

  // Все прошлые тренировки упражнения ДО beforeDate, от новых к старым,
  // с номером недели мезоцикла (нужен, чтобы пропускать разгрузку).
  function getExerciseSessions(ex, beforeDate) {
    const key = canonicalExerciseName(ex);
    const sessions = [];
    const earlier = calendarWorkouts
      .filter((w) => w.date < beforeDate && Array.isArray(w.exercises))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    for (const w of earlier) {
      const found = w.exercises.find((e) => canonicalExerciseName(e) === key);
      if (found?.sets?.length) {
        sessions.push({
          date: w.date,
          weekNumber: getWeekNumberForDate(profile.cycleStartDate, w.date),
          sets: found.sets,
        });
      }
    }
    return sessions;
  }

  // Последняя фактическая тренировка упражнения (для «Прошлый раз»)
  function getLastExerciseHistory(ex, beforeDate) {
    const meta = resolveExerciseMeta(ex);
    for (const s of getExerciseSessions(ex, beforeDate)) {
      const sum = summarizeSession(s.sets, meta.equipment);
      if (sum) return { ...sum, date: s.date, weekNumber: s.weekNumber };
    }
    return null;
  }

  // Лучший прошлый результат для отметки рекорда (у гравитрона лучше — меньше помощь)
  function getPreviousBest(ex, beforeDate) {
    const assisted = resolveExerciseMeta(ex).equipment === 'assisted';
    let best = null;
    for (const s of getExerciseSessions(ex, beforeDate)) {
      for (const set of s.sets || []) {
        if (!(Number(set.reps) > 0)) continue;
        const w = Number(set.weightKg) || 0;
        if (best === null || (assisted ? w < best : w > best)) best = w;
      }
    }
    return best;
  }

  function isPersonalRecord(ex, dateStr) {
    const assisted = resolveExerciseMeta(ex).equipment === 'assisted';
    const prev = getPreviousBest(ex, dateStr);
    const done = (ex.sets || []).filter((s) => Number(s.reps) > 0).map((s) => Number(s.weightKg) || 0);
    if (prev === null || done.length === 0) return false;
    return assisted ? Math.min(...done) < prev : Math.max(...done) > prev && Math.max(...done) > 0;
  }

  function getRecommendationFor(ex, dateStr) {
    return getRecommendation({
      exercise: ex,
      sessions: getExerciseSessions(ex, dateStr),
      weekNumber: currentWeek,
    });
  }

  // Новое упражнение в черновике: вес, повторы и число подходов — из рекомендации
  function buildDraftExercise(source) {
    const meta = resolveExerciseMeta(source);
    const rec = getRecommendationFor(meta, selectedDate);
    const weight = rec.weightKg != null ? String(rec.weightKg) : '';
    return {
      id: source.id || `ex_${Date.now()}`,
      name: meta.name,
      muscle: meta.muscle || '',
      progressionType: meta.progressionType,
      equipment: meta.equipment,
      compound: meta.compound,
      reps: meta.reps,
      baseSets: meta.baseSets,
      sets: Array.from({ length: Math.max(1, rec.sets) }, () => ({
        weightKg: weight,
        reps: String(rec.reps),
      })),
    };
  }

  const savedWorkout = getSavedForDate(selectedDate);

  useEffect(() => {
    const existing = getSavedForDate(selectedDate);
    if (existing) {
      setIsEditing(false);
      setDraftExercises(existing.exercises || []);
      setDraftNotes(existing.notes || '');
      setDraftDayKey(existing.dayKey || null);
    } else {
      setIsEditing(true);
      setDraftExercises([]);
      setDraftNotes('');
      setDraftDayKey(null);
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

  // В режиме очереди цель недели — пройти программу один раз
  const plannedThisWeek = useMemo(
    () =>
      isQueue
        ? programDays.length
        : weekDays.filter((wd) => programDays.some((d) => d.weekday === wd.weekday)).length,
    [isQueue, weekDays, programDays]
  );

  const selectedDayInfo =
    weekDays.find((d) => d.dateStr === selectedDate) ||
    weekDays.find((d) => d.dateStr === todayStr) ||
    weekDays[0];

  // План на выбранный день: по очереди — следующая после последней сделанной, иначе — по дню недели
  const ghostDay = isQueue
    ? getNextProgramDay(programDays, calendarWorkouts, selectedDate)
    : programDays.find((d) => d.weekday === selectedDayInfo.weekday) || null;
  const savedDay = savedWorkout
    ? programDays.find((d) => d.key === inferProgramDayKey(savedWorkout, programDays)) || null
    : null;

  function goToWeek(next) {
    haptic.select();
    setWeekOffset(next);
    const days = getWeekDays(next);
    setSelectedDate(next === 0 ? todayStr : days[0].dateStr);
  }

  function addExerciseToDraft(exCatalog) {
    setDraftExercises((prev) => [...prev, buildDraftExercise(exCatalog)]);
    setIsEditing(true);
    setShowPicker(false);
  }

  function loadProgramDay(day) {
    if (!day) return;
    haptic.tap();
    setDraftExercises(day.exercises.map(buildDraftExercise));
    setDraftDayKey(day.key);
    setIsEditing(true);
  }

  function handleLoadGhostPlan() {
    loadProgramDay(ghostDay);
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
    setDraftDayKey(savedWorkout.dayKey || null);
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
    const setsError = validateSets(draftExercises);
    if (setsError) {
      haptic.error();
      toast.error(setsError);
      return;
    }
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
          // Загружено из программы — помним день; собрано вручную — пробуем узнать по упражнениям
          dayKey: draftDayKey || inferProgramDayKey({ exercises: cleaned }, programDays),
          // От этого времени отсчитывается час до ИИ-разбора
          updatedAt: new Date().toISOString(),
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
      const cat = findCatalogExercise({ name: item.name });
      return {
        id: cat?.id || `ai_${Date.now()}_${idx}`,
        name: cat?.name || item.name || 'Упражнение',
        muscle: cat?.muscle || '',
        progressionType: cat?.progressionType || 'generic',
        equipment: cat?.equipment || 'generic',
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
      clearTimeout(recordLimitRef.current);
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let recorder;
      try {
        recorder = new MediaRecorder(stream, recorderOptions());
      } catch {
        recorder = new MediaRecorder(stream);
      }
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearTimeout(recordLimitRef.current);
        setRecording(false);
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 1000) {
          toast.error('Запись получилась пустой — говорите ближе к микрофону');
          return;
        }
        setAiLoading(true);
        try {
          const audioBase64 = await blobToBase64(blob);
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
      recordLimitRef.current = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, MAX_RECORDING_MS);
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
          getLastWeight={(ex) => getLastExerciseHistory(ex, selectedDate)}
          customExercises={collectCustomExercises(calendarWorkouts)}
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
          const isPlanned = !isQueue && Boolean(programDay) && !isCompleted;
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

      {/* Итог недели от Gemini */}
      {(() => {
        const weekStart = weekDays[0].dateStr;
        const summary = analyses.week.items[weekStart];
        const error = analyses.week.errors[weekStart];
        const busy = analyses.busy.has(`k:${weekStart}`);
        const hasWorkouts = weekStats.count > 0 && weekStart <= getMondayStr(new Date());
        if (!summary && !busy && !error && !hasWorkouts) return null;
        return (
          <AnalysisCard
            title="Итог недели"
            data={summary}
            status={summary ? { state: 'done' } : error ? { state: 'failed', message: error.message } : { state: 'none' }}
            busy={busy}
            runLabel="Подвести итог"
            onRun={
              hasWorkouts
                ? () => summarizeWeek(weekStart, profile).catch((err) => toast.error(err.message))
                : null
            }
          />
        );
      })()}

      {/* Голос / текст */}
      <div className="action-row">
        <button
          type="button"
          className={`btn grow ${recording ? 'is-recording' : ''}`}
          disabled={aiLoading}
          onClick={handleVoiceToggle}
        >
          {aiLoading ? <Spinner /> : recording ? <Square size={15} fill="currentColor" /> : <Mic size={17} />}
          <span>{recording ? 'Остановить запись' : aiLoading ? `Разбираем… ${aiSeconds} с` : 'Записать голосом'}</span>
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
              {savedWorkout && !isEditing && savedDay ? `${dayTitle(savedDay)} · ` : ''}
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
              const isPR = isPersonalRecord(ex, selectedDate);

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

            <AnalysisCard
              title="Разбор Gemini"
              data={analyses.workout.items[selectedDate]}
              status={analysisStatus(
                savedWorkout,
                analyses.workout.items[selectedDate],
                analyses.workout.errors[selectedDate]
              )}
              busy={analyses.busy.has(`w:${selectedDate}`)}
              onRun={() => analyzeWorkout(savedWorkout, profile).catch((err) => toast.error(err.message))}
            />

            <div className="row" style={{ gap: 8, marginTop: 10 }}>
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
                  <Ghost size={16} /> {isQueue ? 'Следующая по очереди' : 'План на этот день'}: {dayTitle(ghostDay)}
                </div>
                <div className="muted text-xs" style={{ marginTop: 2 }}>
                  Нажмите, чтобы загрузить упражнения недели {currentWeek} ({weekMeta.badge})
                </div>
              </button>
            )}

            {isQueue && ghostDay && draftExercises.length === 0 && programDays.length > 1 && (
              // minWidth: 0 — иначе прокручиваемая строка чипов растягивает сетку шире экрана
              <div style={{ minWidth: 0 }}>
                <div className="muted text-xs" style={{ marginBottom: 6 }}>
                  Или другая тренировка из программы:
                </div>
                <div className="chip-row">
                  {programDays
                    .filter((d) => d.key !== ghostDay.key)
                    .map((d) => (
                      <button key={d.key} type="button" className="chip chip-sm" onClick={() => loadProgramDay(d)}>
                        {dayTitle(d)}
                      </button>
                    ))}
                </div>
              </div>
            )}

            {!ghostDay && draftExercises.length === 0 && (
              <EmptyState icon={Dumbbell} title="День отдыха по плану">
                Можно всё равно записать тренировку — добавьте упражнение или надиктуйте её
              </EmptyState>
            )}

            {draftExercises.map((ex, exIdx) => {
              const prevHist = getLastExerciseHistory(ex, selectedDate);
              const rec = getRecommendationFor(ex, selectedDate);
              const refDiffers =
                rec.reference && prevHist && rec.reference.date !== prevHist.date;
              const TrendIcon =
                rec.trend === 'up' ? TrendingUp : rec.trend === 'down' || rec.trend === 'deload' ? TrendingDown : Repeat;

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

                  <div className="hint-box">
                    {prevHist && (
                      <div>
                        <span className="muted">Прошлый раз: </span>
                        <strong className="num">
                          {fmtKg(prevHist.weightKg)} кг × {prevHist.reps}
                        </strong>{' '}
                        <span className="muted">({prevHist.setsCount} подх.)</span>
                      </div>
                    )}
                    {refDiffers && (
                      <div className="muted text-xs">
                        Ориентир — до разгрузки: {fmtKg(rec.reference.weightKg)} кг × {rec.reference.reps}
                      </div>
                    )}
                    <div className="row-start" style={{ gap: 4, marginTop: prevHist ? 2 : 0, alignItems: 'flex-start' }}>
                      <TrendIcon size={14} className="text-accent" style={{ flexShrink: 0, marginTop: 3 }} />
                      <span>
                        {rec.weightKg != null && (
                          <>
                            Цель:{' '}
                            <strong className="num">
                              {fmtKg(rec.weightKg)} кг × {rec.reps} · {rec.sets} подх.
                            </strong>{' '}
                          </>
                        )}
                        <span className="muted">{rec.hint}</span>
                      </span>
                    </div>
                  </div>

                  {ex.sets.map((s, sIdx) => (
                    <div key={sIdx} className="set-row">
                      <span className="set-num">{sIdx + 1}</span>
                      <input
                        className="input input-sm num"
                        type="number"
                        inputMode="decimal"
                        step="2.5"
                        min="0"
                        max={LIMITS.weightKg.max}
                        aria-invalid={Boolean(checkRange(s.weightKg, LIMITS.weightKg, { required: false }))}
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
                        min="0"
                        max={LIMITS.reps.max}
                        aria-invalid={Boolean(checkRange(s.reps, LIMITS.reps, { required: false }))}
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
