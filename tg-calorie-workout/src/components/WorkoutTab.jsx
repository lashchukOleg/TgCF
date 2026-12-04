import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Ghost,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  EXERCISE_CATALOG,
  MESOCYCLE_WEEKS,
  SCIENTIFIC_SOURCES,
  WORKOUT_PRESETS,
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

export default function WorkoutTab({ profile, workouts, onProfileUpdate, onWorkoutsChanged }) {
  const [showScience, setShowScience] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState(todayStr);

  // Manual workout entry state for the selected calendar date
  const [showAddManual, setShowAddManual] = useState(false);
  const [manualCatalogId, setManualCatalogId] = useState(EXERCISE_CATALOG[0]?.id || '');
  const [manualCustomName, setManualCustomName] = useState('');
  const [manualWeight, setManualWeight] = useState('');
  const [manualSets, setManualSets] = useState('3');
  const [manualReps, setManualReps] = useState('10');
  const [calendarEntries, setCalendarEntries] = useState(() => getCalendarWorkouts());

  // Local drafts per exercise so typing + tapping checkmark never races with onBlur
  const [drafts, setDrafts] = useState({});

  // Ensure cycleStartDate is initialized once in profile
  useEffect(() => {
    if (!profile.cycleStartDate) {
      const startMon = getMondayStr(new Date());
      callServerless('updateProfile', { cycleStartDate: startMon });
      onProfileUpdate({ cycleStartDate: startMon });
    }
  }, [profile.cycleStartDate]);

  const activePreset =
    WORKOUT_PRESETS.find((p) => p.id === profile.activePresetId) || WORKOUT_PRESETS[0];

  const days = useMemo(() => {
    const custom = getCustomPrograms()[activePreset.id];
    const base = custom || activePreset.days;
    // Ensure weekday index is preserved even on older saved custom programs
    return base.map((d, idx) => ({
      ...d,
      weekday:
        typeof d.weekday === 'number'
          ? d.weekday
          : activePreset.days[idx]?.weekday ?? idx,
    }));
  }, [activePreset, profile._programRev]);

  const weekDays = useMemo(() => getWeekDays(weekOffset), [weekOffset]);

  // Automatically determine mesocycle week (1..4) and cycle number from the calendar!
  const { cycleNumber, weekNumber: currentWeek } = useMemo(
    () => getMesocycleForWeek(profile.cycleStartDate, weekDays[0].dateStr),
    [profile.cycleStartDate, weekDays]
  );

  const weekMeta = MESOCYCLE_WEEKS.find((w) => w.week === currentWeek) || MESOCYCLE_WEEKS[0];
  const scopedWeek = (cycle, week) => (cycle - 1) * 4 + week;

  function findLog(cycle, week, dayKey, exerciseId) {
    const targetWeek = scopedWeek(cycle, week);
    return (
      workouts.find(
        (w) =>
          w.presetId === activePreset.id &&
          w.weekNumber === targetWeek &&
          w.dayKey === dayKey &&
          w.exerciseId === exerciseId
      ) ||
      (cycle === 1
        ? workouts.find(
            (w) =>
              w.presetId === activePreset.id &&
              w.weekNumber === week &&
              w.dayKey === dayKey &&
              w.exerciseId === exerciseId
          )
        : null)
    );
  }

  function findPreviousWeight(dayKey, exerciseId) {
    for (let w = currentWeek - 1; w >= 1; w--) {
      const log = findLog(cycleNumber, w, dayKey, exerciseId);
      if (log?.weightKg > 0) return log.weightKg;
    }
    if (currentWeek === 1 && cycleNumber > 1) {
      for (const w of [2, 1, 3]) {
        const log = findLog(cycleNumber - 1, w, dayKey, exerciseId);
        if (log?.weightKg > 0) return log.weightKg;
      }
    }
    return null;
  }

  async function handleSaveExercise(dayKey, exercise, patch, fallbackWeight = 0) {
    const existing = findLog(cycleNumber, currentWeek, dayKey, exercise.id) || {};
    const draftKey = `${cycleNumber}:${currentWeek}:${dayKey}:${exercise.id}`;
    const draft = drafts[draftKey] || {};

    const resolvedWeight =
      patch.weightKg !== undefined
        ? patch.weightKg
        : draft.weightKg !== undefined
        ? Number(draft.weightKg) || 0
        : existing.weightKg || fallbackWeight || 0;

    const resolvedReps =
      patch.reps !== undefined
        ? patch.reps
        : draft.reps !== undefined
        ? Number(draft.reps) || 0
        : existing.reps || 0;

    await callServerless('saveWorkoutLog', {
      presetId: activePreset.id,
      weekNumber: scopedWeek(cycleNumber, currentWeek),
      dayKey,
      exerciseId: exercise.id,
      weightKg: resolvedWeight,
      reps: resolvedReps,
      setsDone: patch.setsDone ?? existing.setsDone ?? getTargetSets(exercise, currentWeek),
      completed: patch.completed ?? existing.completed ?? 0,
    });
    onWorkoutsChanged();
  }

  async function handleAddManualWorkout(e) {
    e.preventDefault();
    const cat = EXERCISE_CATALOG.find((c) => c.id === manualCatalogId);
    const title = manualCustomName.trim() || cat?.name;
    if (!title) return;
    await addCalendarWorkout({
      date: selectedDate,
      name: title,
      weightKg: Number(manualWeight) || 0,
      sets: Number(manualSets) || 3,
      reps: manualReps.trim() || '10',
    });
    setCalendarEntries(getCalendarWorkouts());
    setManualCustomName('');
    setManualWeight('');
    setShowAddManual(false);
  }

  async function handleDeleteManualWorkout(id) {
    await deleteCalendarWorkout(id);
    setCalendarEntries(getCalendarWorkouts());
  }

  const selectedDayInfo =
    weekDays.find((d) => d.dateStr === selectedDate) ||
    weekDays.find((d) => d.dateStr === todayStr) ||
    weekDays[0];

  const ghostDay = days.find((d) => d.weekday === selectedDayInfo.weekday) || null;
  const manualForSelectedDay = calendarEntries.filter(
    (entry) => entry.date === selectedDayInfo.dateStr
  );

  return (
    <div>
      {/* Weekly Calendar Header + 7-day Strip */}
      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Calendar size={16} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                Цикл {cycleNumber} · {weekMeta.title}
              </div>
              <div className="muted" style={{ fontSize: 12 }}>
                {activePreset.name} · RIR {weekMeta.rir}
              </div>
            </div>
          </div>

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

        {/* Week navigation */}
        <div className="row" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              const nextOff = weekOffset - 1;
              setWeekOffset(nextOff);
              setSelectedDate(getWeekDays(nextOff)[0].dateStr);
            }}
            aria-label="Предыдущая неделя"
          >
            <ChevronLeft size={16} />
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setWeekOffset(0);
              setSelectedDate(todayStr);
            }}
          >
            {weekOffset === 0 ? 'Текущая неделя' : 'Вернуться к текущей'}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              const nextOff = weekOffset + 1;
              setWeekOffset(nextOff);
              setSelectedDate(getWeekDays(nextOff)[0].dateStr);
            }}
            aria-label="Следующая неделя"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {/* 7-day calendar strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {weekDays.map((wd) => {
            const programDay = days.find((d) => d.weekday === wd.weekday);
            const hasProgramDone =
              programDay &&
              programDay.exercises.some(
                (ex) => findLog(cycleNumber, currentWeek, programDay.key, ex.id)?.completed
              );
            const hasManualDone = calendarEntries.some((e) => e.date === wd.dateStr);
            const isCompleted = hasProgramDone || hasManualDone;
            const isGhostOnly = Boolean(programDay) && !isCompleted;
            const isSelected = selectedDayInfo.dateStr === wd.dateStr;
            const isToday = wd.dateStr === todayStr;

            return (
              <button
                key={wd.dateStr}
                type="button"
                onClick={() => {
                  setSelectedDate(wd.dateStr);
                  setShowAddManual(false);
                }}
                style={{
                  padding: '8px 2px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 3,
                  background: isSelected
                    ? 'var(--accent)'
                    : isCompleted
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'var(--bg)',
                  color: isSelected ? 'var(--accent-text)' : 'var(--text)',
                  border: isSelected
                    ? '1.5px solid var(--accent)'
                    : isCompleted
                    ? '1.5px solid rgba(16, 185, 129, 0.55)'
                    : isGhostOnly
                    ? '1.5px dashed var(--hint)'
                    : '1px solid var(--border)',
                  opacity: isGhostOnly && !isSelected ? 0.72 : 1,
                }}
              >
                <span style={{ fontSize: 11, opacity: 0.8 }}>{wd.label}</span>
                <strong style={{ fontSize: 14 }}>{wd.dayNum}</strong>
                <span style={{ fontSize: 9, minHeight: 10 }}>
                  {isCompleted ? '●' : isGhostOnly ? '◌' : isToday ? '·' : ''}
                </span>
              </button>
            );
          })}
        </div>

        <div className="muted" style={{ marginTop: 8, fontSize: 12 }}>
          ◌ Пунктир — план по программе (призрак) · ● Зелёный — тренировка добавлена
        </div>
      </div>

      {/* Selected Day Panel */}
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <div>
            <strong>
              {selectedDayInfo.label}, {selectedDayInfo.dayNum} ({selectedDayInfo.dateStr})
            </strong>
            <div className="muted" style={{ fontSize: 12 }}>
              {weekMeta.description}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowAddManual(!showAddManual)}
          >
            <Plus size={14} /> Добавить
          </button>
        </div>

        {/* Manual Add Form (in addition to or instead of ghost) */}
        {showAddManual && (
          <form
            onSubmit={handleAddManualWorkout}
            style={{
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 10,
              marginBottom: 12,
              display: 'grid',
              gap: 8,
            }}
          >
            <div className="muted">Добавить тренировку / упражнение на этот день:</div>
            <select
              className="select"
              value={manualCatalogId}
              onChange={(e) => setManualCatalogId(e.target.value)}
            >
              {EXERCISE_CATALOG.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              className="input"
              placeholder="Или впишите своё (напр. Бег 30 мин, Растяжка)"
              value={manualCustomName}
              onChange={(e) => setManualCustomName(e.target.value)}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              <input
                className="input"
                type="number"
                inputMode="decimal"
                placeholder="Вес (кг)"
                value={manualWeight}
                onChange={(e) => setManualWeight(e.target.value)}
              />
              <input
                className="input"
                type="number"
                inputMode="numeric"
                placeholder="Подх."
                value={manualSets}
                onChange={(e) => setManualSets(e.target.value)}
              />
              <input
                className="input"
                placeholder="Повт."
                value={manualReps}
                onChange={(e) => setManualReps(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-sm">
              Сохранить в календарь
            </button>
          </form>
        )}

        {/* Ghost Block from Program */}
        {ghostDay ? (
          <div
            style={{
              border: '1.5px dashed var(--accent)',
              borderRadius: 12,
              padding: 12,
              background: 'rgba(37, 99, 235, 0.04)',
              marginBottom: manualForSelectedDay.length > 0 ? 12 : 0,
            }}
          >
            <div className="row" style={{ marginBottom: 8 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 600,
                  fontSize: 14,
                }}
              >
                <Ghost size={16} /> {ghostDay.title}
              </span>
              <span className="badge">План недели {currentWeek}</span>
            </div>

            {ghostDay.exercises.map((ex) => {
              const log = findLog(cycleNumber, currentWeek, ghostDay.key, ex.id);
              const prevWeight = findPreviousWeight(ghostDay.key, ex.id);
              const prog = getRecommendedProgression(prevWeight, ex, currentWeek);
              const targetSets = getTargetSets(ex, currentWeek);
              const isDone = Boolean(log?.completed);
              const draftKey = `${cycleNumber}:${currentWeek}:${ghostDay.key}:${ex.id}`;
              const draft = drafts[draftKey] || {};
              const weightVal =
                draft.weightKg !== undefined
                  ? draft.weightKg
                  : log?.weightKg || prog.weightKg || '';
              const repsVal =
                draft.reps !== undefined ? draft.reps : log?.reps ? String(log.reps) : '';

              return (
                <div key={ex.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{
                      flexShrink: 0,
                      marginTop: 2,
                      color: isDone ? 'var(--accent)' : 'var(--hint)',
                    }}
                    onClick={() =>
                      handleSaveExercise(
                        ghostDay.key,
                        ex,
                        { completed: isDone ? 0 : 1 },
                        prog.weightKg || 0
                      )
                    }
                    aria-label="Отметить выполнение"
                  >
                    {isDone ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                  </button>

                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        textDecoration: isDone ? 'line-through' : 'none',
                        opacity: isDone ? 0.65 : 1,
                      }}
                    >
                      {ex.name}
                    </div>
                    <div className="muted" style={{ marginBottom: 6 }}>
                      {targetSets} × {ex.reps} повт. · RIR {weekMeta.rir}
                      {prog.weightKg ? ` · Цель: ${prog.weightKg} кг (${prog.hint})` : ''}
                    </div>

                    <div className="row" style={{ justifyContent: 'flex-start' }}>
                      <input
                        className="input"
                        type="number"
                        inputMode="decimal"
                        step="2.5"
                        placeholder="Вес (кг)"
                        value={weightVal}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [draftKey]: { ...prev[draftKey], weightKg: e.target.value },
                          }))
                        }
                        onBlur={(e) =>
                          handleSaveExercise(
                            ghostDay.key,
                            ex,
                            { weightKg: Number(e.target.value) || 0 },
                            prog.weightKg || 0
                          )
                        }
                        style={{ maxWidth: 95, padding: '6px 8px', fontSize: 13 }}
                      />
                      <input
                        className="input"
                        type="number"
                        inputMode="numeric"
                        placeholder="Повт."
                        value={repsVal}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [draftKey]: { ...prev[draftKey], reps: e.target.value },
                          }))
                        }
                        onBlur={(e) =>
                          handleSaveExercise(
                            ghostDay.key,
                            ex,
                            { reps: Number(e.target.value) || 0 },
                            prog.weightKg || 0
                          )
                        }
                        style={{ maxWidth: 80, padding: '6px 8px', fontSize: 13 }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          manualForSelectedDay.length === 0 && (
            <div className="muted">
              По программе в этот день отдых. Нажмите <strong>«+ Добавить»</strong>, чтобы записать
              тренировку вручную.
            </div>
          )
        )}

        {/* Manually added entries for this date */}
        {manualForSelectedDay.length > 0 && (
          <div>
            <div className="muted" style={{ marginBottom: 4 }}>
              Добавлено вручную:
            </div>
            {manualForSelectedDay.map((entry) => (
              <div key={entry.id} className="list-item">
                <div>
                  <div style={{ fontWeight: 500 }}>{entry.name}</div>
                  <div className="muted">
                    {entry.sets} × {entry.reps}
                    {entry.weightKg > 0 ? ` · ${entry.weightKg} кг` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => handleDeleteManualWorkout(entry.id)}
                  aria-label="Удалить"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Scientific Basis */}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        style={{ width: '100%', marginBottom: 12 }}
        onClick={() => setShowScience(!showScience)}
      >
        <BookOpen size={14} />
        Научная база программы (настроить сплит — в шестерёнке)
        {showScience ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {showScience && (
        <div className="card" style={{ display: 'grid', gap: 8 }}>
          {SCIENTIFIC_SOURCES.map((s, idx) => (
            <div
              key={idx}
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 10,
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 13 }}>{s.title}</div>
              <div className="muted" style={{ marginTop: 2 }}>
                {s.detail}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
