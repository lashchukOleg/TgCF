import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Ghost,
  Keyboard,
  Mic,
  MicOff,
  Plus,
  Save,
  Trash2,
  Trophy,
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
import ExercisePickerModal from './ExercisePickerModal';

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

export default function WorkoutTab({ profile, onProfileUpdate }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState(todayStr);

  // Stored day-level workouts: { id, date, exercises: [{ id, name, muscle, progressionType, sets: [{ weightKg, reps }] }], notes }
  const [calendarWorkouts, setCalendarWorkouts] = useState(() => getCalendarWorkouts());

  // Editor state for selectedDate
  const [isEditing, setIsEditing] = useState(false);
  const [draftExercises, setDraftExercises] = useState([]);
  const [draftNotes, setDraftNotes] = useState('');
  const [showPicker, setShowPicker] = useState(false);

  // Voice & Text AI entry
  const [recording, setRecording] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [showTextBox, setShowTextBox] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [error, setError] = useState('');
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

  // Find saved workout for a specific date (matching structured day workouts)
  function getSavedForDate(dateStr) {
    return calendarWorkouts.find((w) => w.date === dateStr && Array.isArray(w.exercises)) || null;
  }

  // Find most recent previous session for an exercise BEFORE `beforeDate`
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

  // Check if a weight is a new PR compared to all earlier dates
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

  // Sync editor when switching date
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

  const selectedDayInfo =
    weekDays.find((d) => d.dateStr === selectedDate) ||
    weekDays.find((d) => d.dateStr === todayStr) ||
    weekDays[0];

  const ghostDay = programDays.find((d) => d.weekday === selectedDayInfo.weekday) || null;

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
    setDraftExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const last = ex.sets[ex.sets.length - 1] || { weightKg: '', reps: '10' };
        return { ...ex, sets: [...ex.sets, { ...last }] };
      })
    );
  }

  function removeSet(exIdx, setIdx) {
    setDraftExercises((prev) =>
      prev.map((ex, i) =>
        i !== exIdx ? ex : { ...ex, sets: ex.sets.filter((_, j) => j !== setIdx) }
      )
    );
  }

  function removeExercise(exIdx) {
    setDraftExercises((prev) => prev.filter((_, i) => i !== exIdx));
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

    // Replace any existing workout on selectedDate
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
  }

  async function handleDeleteSavedWorkout() {
    const existing = getSavedForDate(selectedDate);
    if (!existing) return;
    await deleteCalendarWorkout(existing.id);
    setCalendarWorkouts(getCalendarWorkouts());
    setDraftExercises([]);
    setDraftNotes('');
    setIsEditing(true);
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
    }
  }

  async function handleVoiceToggle() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setError('');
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
          setError(err.message);
        } finally {
          setAiLoading(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Доступ к микрофону запрещён или недоступен.');
    }
  }

  async function handleQuickTextParse(e) {
    e.preventDefault();
    if (!quickText.trim()) return;
    setError('');
    setAiLoading(true);
    try {
      const res = await callServerless('parseVoiceWorkout', { transcript: quickText.trim() });
      applyAiParsedExercises(res);
      setQuickText('');
      setShowTextBox(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div>
      {showPicker && (
        <ExercisePickerModal
          onSelect={addExerciseToDraft}
          onClose={() => setShowPicker(false)}
          getLastWeight={(name) => getLastExerciseHistory(name, selectedDate)}
        />
      )}

      {/* Top Date Range + Navigation (matching Screenshot 1/2) */}
      <div className="row" style={{ marginBottom: 10 }}>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            const next = weekOffset - 1;
            setWeekOffset(next);
            setSelectedDate(getWeekDays(next)[0].dateStr);
          }}
          aria-label="Предыдущая неделя"
        >
          <ChevronLeft size={16} />
        </button>

        <div style={{ textAlign: 'center' }}>
          <div className="muted" style={{ fontSize: 11, letterSpacing: '0.04em' }}>
            {formatWeekRange(weekDays)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <strong style={{ fontSize: 16 }}>
              Цикл {cycleNumber} · Нед. {currentWeek}
            </strong>
            <span
              className={`badge ${
                weekMeta.kind === 'deload'
                  ? 'badge-deload'
                  : weekMeta.kind === 'heavy'
                  ? 'badge-heavy'
                  : ''
              }`}
            >
              {weekMeta.badge}
            </span>
          </div>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            const next = weekOffset + 1;
            setWeekOffset(next);
            setSelectedDate(getWeekDays(next)[0].dateStr);
          }}
          aria-label="Следующая неделя"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* 7-day Calendar Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: 5,
          marginBottom: 10,
        }}
      >
        {weekDays.map((wd) => {
          const programDay = programDays.find((d) => d.weekday === wd.weekday);
          const daySaved = getSavedForDate(wd.dateStr);
          const isCompleted = Boolean(daySaved && daySaved.exercises?.length > 0);
          const isGhostOnly = Boolean(programDay) && !isCompleted;
          const isSelected = selectedDate === wd.dateStr;

          return (
            <button
              key={wd.dateStr}
              type="button"
              onClick={() => setSelectedDate(wd.dateStr)}
              style={{
                padding: '8px 2px',
                borderRadius: 12,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 2,
                background: isSelected ? '#f59e0b' : 'var(--bg-sec)',
                color: isSelected ? '#111827' : 'var(--text)',
                border: isSelected
                  ? '1.5px solid #f59e0b'
                  : isGhostOnly
                  ? '1.5px dashed var(--hint)'
                  : '1px solid var(--border)',
              }}
            >
              <span style={{ fontSize: 10, fontWeight: 600, opacity: isSelected ? 0.85 : 0.65 }}>
                {wd.label.toUpperCase()}
              </span>
              <strong style={{ fontSize: 15 }}>{wd.dayNum}</strong>
              <span style={{ fontSize: 10, lineHeight: '10px', minHeight: 10 }}>
                {isCompleted ? '•' : isGhostOnly ? '◌' : ''}
              </span>
            </button>
          );
        })}
      </div>

      {/* Weekly Stats Pills (matching Screenshot 2) */}
      <div className="row" style={{ justifyContent: 'flex-start', marginBottom: 12 }}>
        <span className="badge" style={{ padding: '5px 10px', fontSize: 12 }}>
          <strong>{weekStats.count}</strong> тренировок
        </span>
        <span className="badge" style={{ padding: '5px 10px', fontSize: 12 }}>
          <strong>{weekStats.volume}</strong> кг (объём)
        </span>
      </div>

      {/* Voice AI + Text Bar (matching Screenshot 1/2/3) */}
      <div className="row" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className="btn"
          style={{
            flex: 1,
            background: recording ? '#dc2626' : '#f59e0b',
            color: recording ? '#ffffff' : '#111827',
          }}
          disabled={aiLoading}
          onClick={handleVoiceToggle}
        >
          {recording ? <MicOff size={16} /> : <Mic size={16} />}
          <span>
            {recording ? 'Стоп...' : aiLoading ? 'Разбираем...' : 'Записать голосом'}
          </span>
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setShowTextBox(!showTextBox)}
        >
          <Keyboard size={16} /> Текстом
        </button>
      </div>

      {showTextBox && (
        <form onSubmit={handleQuickTextParse} className="card" style={{ display: 'grid', gap: 8 }}>
          <textarea
            className="textarea"
            rows={2}
            placeholder="Например: жим гантелей 24 кг 3 по 10, махи 10 кг 3 по 12"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
          />
          <button type="submit" className="btn btn-sm" disabled={aiLoading || !quickText.trim()}>
            {aiLoading ? 'Разбираем...' : 'Распознать в подходы'}
          </button>
        </form>
      )}

      {error && (
        <div className="card" style={{ borderColor: '#dc2626', color: '#dc2626' }}>
          {error}
        </div>
      )}

      {/* Selected Day Card */}
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: 16 }}>{formatFullDateRu(selectedDate)}</strong>
            <div className="muted" style={{ fontSize: 12 }}>
              {weekMeta.description}
            </div>
          </div>
          {savedWorkout && !isEditing && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSelectedDate(todayStr)}
              aria-label="Сбросить"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* SAVED VIEW (matching Screenshot 2) */}
        {savedWorkout && !isEditing ? (
          <div>
            {savedWorkout.exercises.map((ex, idx) => {
              const prevMax = getPreviousMaxWeight(ex.name, selectedDate);
              const curMax = Math.max(...(ex.sets || []).map((s) => Number(s.weightKg) || 0), 0);
              const isPR = curMax > 0 && prevMax > 0 && curMax > prevMax;

              return (
                <div
                  key={`${ex.id}-${idx}`}
                  style={{
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: 12,
                    marginBottom: 10,
                  }}
                >
                  <div className="row" style={{ marginBottom: 8 }}>
                    <strong>{ex.name}</strong>
                    {isPR && (
                      <span
                        className="badge"
                        style={{
                          color: '#f59e0b',
                          borderColor: 'rgba(245, 158, 11, 0.45)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Trophy size={12} /> PR
                      </span>
                    )}
                  </div>

                  {(ex.sets || []).map((s, sIdx) => (
                    <div
                      key={sIdx}
                      className="row"
                      style={{ justifyContent: 'flex-start', marginBottom: 4, fontSize: 14 }}
                    >
                      <span className="badge" style={{ minWidth: 24, textAlign: 'center' }}>
                        {sIdx + 1}
                      </span>
                      <strong>{s.weightKg} кг</strong>
                      <span className="muted">×</span>
                      <strong>{s.reps}</strong>
                    </div>
                  ))}
                </div>
              );
            })}

            {savedWorkout.notes && (
              <div className="muted" style={{ marginBottom: 10 }}>
                Заметка: {savedWorkout.notes}
              </div>
            )}

            <div className="muted" style={{ textAlign: 'center', marginBottom: 12 }}>
              Общий объём: <strong>{calcWorkoutVolume(savedWorkout.exercises)} кг</strong>
            </div>

            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ flex: 1 }}
                onClick={() => {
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
                }}
              >
                <Dumbbell size={16} /> Редактировать
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: '#dc2626', color: '#fff', padding: '10px 14px' }}
                onClick={handleDeleteSavedWorkout}
                aria-label="Удалить тренировку"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ) : (
          /* EDIT / NEW WORKOUT VIEW (matching Screenshot 1 & 3) */
          <div style={{ display: 'grid', gap: 10 }}>
            {/* Ghost Plan Loader if weekday has a program plan and draft is empty */}
            {ghostDay && draftExercises.length === 0 && (
              <button
                type="button"
                onClick={handleLoadGhostPlan}
                style={{
                  border: '1.5px dashed #f59e0b',
                  borderRadius: 12,
                  padding: '12px',
                  background: 'rgba(245, 158, 11, 0.06)',
                  color: 'var(--text)',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontWeight: 600,
                    color: '#f59e0b',
                  }}
                >
                  <Ghost size={16} /> План на этот день: {ghostDay.title}
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                  Нажмите, чтобы загрузить упражнения недели {currentWeek} ({weekMeta.badge})
                </div>
              </button>
            )}

            {/* Draft Exercises with Top Progression Hint */}
            {draftExercises.map((ex, exIdx) => {
              const prevHist = getLastExerciseHistory(ex.name, selectedDate);
              const prog = getRecommendedProgression(prevHist?.weightKg, ex, currentWeek);
              const recSets = getTargetSets(ex, currentWeek, prevHist?.setsCount);

              return (
                <div
                  key={`${ex.id}-${exIdx}`}
                  style={{
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: 12,
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div className="row">
                    <strong>{ex.name}</strong>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeExercise(exIdx)}
                      aria-label="Убрать упражнение"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  {/* TOP PROGRESSION HINT from previous week */}
                  {prevHist && (
                    <div
                      style={{
                        background: 'rgba(245, 158, 11, 0.12)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        borderRadius: 8,
                        padding: '6px 10px',
                        fontSize: 12,
                      }}
                    >
                      Прошлый раз: <strong>{prevHist.weightKg} кг × {prevHist.reps}</strong> ({prevHist.setsCount} подх.)
                      {prog.weightKg ? (
                        <>
                          {' '}→ Цель ({weekMeta.badge}): <strong>{prog.weightKg} кг · {recSets} подх.</strong> ({prog.hint})
                        </>
                      ) : null}
                    </div>
                  )}

                  {/* Per-set rows */}
                  {ex.sets.map((s, sIdx) => (
                    <div key={sIdx} className="row" style={{ gap: 6 }}>
                      <span className="muted" style={{ minWidth: 18 }}>
                        {sIdx + 1}.
                      </span>
                      <input
                        className="input"
                        type="number"
                        inputMode="decimal"
                        step="2.5"
                        placeholder="кг"
                        value={s.weightKg}
                        onChange={(e) => updateSet(exIdx, sIdx, 'weightKg', e.target.value)}
                        style={{ padding: '7px 10px', textAlign: 'center' }}
                      />
                      <span className="muted">×</span>
                      <input
                        className="input"
                        type="number"
                        inputMode="numeric"
                        placeholder="повт."
                        value={s.reps}
                        onChange={(e) => updateSet(exIdx, sIdx, 'reps', e.target.value)}
                        style={{ padding: '7px 10px', textAlign: 'center' }}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => removeSet(exIdx, sIdx)}
                        aria-label="Удалить подход"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => addSet(exIdx)}
                  >
                    <Plus size={14} /> Добавить подход
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%' }}
              onClick={() => setShowPicker(true)}
            >
              <Plus size={16} /> Добавить упражнение
            </button>

            <textarea
              className="textarea"
              rows={2}
              placeholder="Дополнительные заметки..."
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
            />

            <button
              type="button"
              className="btn"
              style={{ width: '100%', background: '#f59e0b', color: '#111827' }}
              onClick={handleSaveDayWorkout}
            >
              <Save size={16} /> Сохранить
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
