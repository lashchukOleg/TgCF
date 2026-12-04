import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
  ArrowRight,
} from 'lucide-react';
import {
  MESOCYCLE_WEEKS,
  SCIENTIFIC_SOURCES,
  WORKOUT_PRESETS,
  getRecommendedProgression,
  getTargetSets,
} from '../data/workoutPresets';
import { callServerless, getCustomPrograms } from '../lib/tgBridge';

export default function WorkoutTab({ profile, workouts, onProfileUpdate, onWorkoutsChanged }) {
  const [showScience, setShowScience] = useState(false);

  const activePreset =
    WORKOUT_PRESETS.find((p) => p.id === profile.activePresetId) || WORKOUT_PRESETS[0];
  const days = useMemo(() => {
    const custom = getCustomPrograms()[activePreset.id];
    return custom || activePreset.days;
  }, [activePreset, profile._programRev]);

  const currentWeek = profile.currentWeek || 1;
  const cycleNumber = profile.cycleNumber || 1;
  const weekMeta = MESOCYCLE_WEEKS.find((w) => w.week === currentWeek) || MESOCYCLE_WEEKS[0];

  // Encode cycle into week key so previous cycles stay preserved in existing schema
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
      // Backward compatibility for Cycle 1 logs saved with plain week 1..4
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
    // If starting Week 1 of Cycle 2+, look at previous cycle's Week 2 (or Week 1) as base
    if (currentWeek === 1 && cycleNumber > 1) {
      for (const w of [2, 1, 3]) {
        const log = findLog(cycleNumber - 1, w, dayKey, exerciseId);
        if (log?.weightKg > 0) return log.weightKg;
      }
    }
    return null;
  }

  const weekProgress = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const d of days) {
      for (const ex of d.exercises) {
        total++;
        if (findLog(cycleNumber, currentWeek, d.key, ex.id)?.completed) done++;
      }
    }
    return { total, done, allDone: total > 0 && done === total };
  }, [days, workouts, currentWeek, cycleNumber, activePreset.id]);

  const defaultOpenDay = useMemo(() => {
    const firstIncomplete = days.find((d) =>
      d.exercises.some((ex) => !findLog(cycleNumber, currentWeek, d.key, ex.id)?.completed)
    );
    return firstIncomplete?.key || days[0]?.key || null;
  }, [days, workouts, currentWeek, cycleNumber]);

  const [openDayKey, setOpenDayKey] = useState(defaultOpenDay);

  async function handleAdvanceWeek() {
    if (currentWeek < 4) {
      const nextW = currentWeek + 1;
      await callServerless('updateProfile', { currentWeek: nextW });
      onProfileUpdate({ currentWeek: nextW });
    } else {
      const nextCycle = cycleNumber + 1;
      await callServerless('updateProfile', { currentWeek: 1, cycleNumber: nextCycle });
      onProfileUpdate({ currentWeek: 1, cycleNumber: nextCycle });
    }
  }

  async function handleWeekChange(week) {
    await callServerless('updateProfile', { currentWeek: week });
    onProfileUpdate({ currentWeek: week });
  }

  async function handleSaveExercise(dayKey, exercise, patch, fallbackWeight = 0) {
    const existing = findLog(cycleNumber, currentWeek, dayKey, exercise.id) || {};
    await callServerless('saveWorkoutLog', {
      presetId: activePreset.id,
      weekNumber: scopedWeek(cycleNumber, currentWeek),
      dayKey,
      exerciseId: exercise.id,
      weightKg: patch.weightKg ?? (existing.weightKg || fallbackWeight || 0),
      reps: patch.reps ?? existing.reps ?? 0,
      setsDone: patch.setsDone ?? existing.setsDone ?? getTargetSets(exercise, currentWeek),
      completed: patch.completed ?? existing.completed ?? 0,
    });
    onWorkoutsChanged();
  }

  return (
    <div>
      {/* Clean Week Status Card */}
      <div className="card">
        <div className="row" style={{ marginBottom: 6 }}>
          <div>
            <div className="muted">
              {activePreset.name} · Цикл {cycleNumber}
            </div>
            <strong style={{ fontSize: 16 }}>{weekMeta.title}</strong>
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
            {weekMeta.badge} · RIR {weekMeta.rir}
          </span>
        </div>

        <div className="muted" style={{ marginBottom: 10 }}>
          {weekMeta.description}
        </div>

        <div className="row" style={{ marginBottom: 6 }}>
          <span className="muted">Прогресс недели</span>
          <strong style={{ fontSize: 13 }}>
            {weekProgress.done} / {weekProgress.total} упр.
          </strong>
        </div>
        <div className="progress-track">
          <div
            className="progress-fill"
            style={{
              width: `${
                weekProgress.total ? Math.round((weekProgress.done / weekProgress.total) * 100) : 0
              }%`,
            }}
          />
        </div>

        {weekProgress.allDone && (
          <button
            type="button"
            className="btn"
            style={{ width: '100%', marginTop: 12 }}
            onClick={handleAdvanceWeek}
          >
            {currentWeek < 4
              ? `Неделя завершена! Перейти к Неделе ${currentWeek + 1}`
              : `Цикл ${cycleNumber} завершён! Начать Цикл ${cycleNumber + 1}`}
            <ArrowRight size={16} />
          </button>
        )}
      </div>

      {/* Week switcher */}
      <div className="pill-tabs">
        {MESOCYCLE_WEEKS.map((w) => (
          <button
            key={w.week}
            type="button"
            className={`pill ${currentWeek === w.week ? 'active' : ''}`}
            onClick={() => handleWeekChange(w.week)}
          >
            Нед. {w.week} {w.kind === 'deload' ? '(Deload)' : w.kind === 'heavy' ? '(Пик)' : ''}
          </button>
        ))}
      </div>

      {/* Collapsible Day Cards */}
      {days.map((day) => {
        const isOpen = openDayKey === day.key;
        const doneCount = day.exercises.filter(
          (ex) => findLog(cycleNumber, currentWeek, day.key, ex.id)?.completed
        ).length;
        const dayDone = day.exercises.length > 0 && doneCount === day.exercises.length;

        return (
          <div key={day.key} className="card">
            <div
              className="row"
              style={{ cursor: 'pointer' }}
              onClick={() => setOpenDayKey(isOpen ? null : day.key)}
            >
              <div>
                <strong style={{ opacity: dayDone ? 0.65 : 1 }}>{day.title}</strong>
                <div className="muted">
                  Выполнено {doneCount} из {day.exercises.length}
                </div>
              </div>
              {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </div>

            {isOpen && (
              <div style={{ marginTop: 10 }}>
                {day.exercises.map((ex) => {
                  const log = findLog(cycleNumber, currentWeek, day.key, ex.id);
                  const prevWeight = findPreviousWeight(day.key, ex.id);
                  const prog = getRecommendedProgression(prevWeight, ex, currentWeek);
                  const targetSets = getTargetSets(ex, currentWeek);
                  const isDone = Boolean(log?.completed);
                  const displayWeight = log?.weightKg || prog.weightKg || '';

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
                            day.key,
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
                            defaultValue={displayWeight}
                            key={`${cycleNumber}-${currentWeek}-${day.key}-${ex.id}-${displayWeight}`}
                            onBlur={(e) =>
                              handleSaveExercise(
                                day.key,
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
                            defaultValue={log?.reps || ''}
                            key={`${cycleNumber}-${currentWeek}-${day.key}-${ex.id}-reps-${log?.reps || ''}`}
                            onBlur={(e) =>
                              handleSaveExercise(
                                day.key,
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
            )}
          </div>
        );
      })}

      {/* Collapsible Scientific Basis */}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        style={{ width: '100%', marginBottom: 12 }}
        onClick={() => setShowScience(!showScience)}
      >
        <BookOpen size={14} />
        Научная база программы (изменить программу — в шестерёнке)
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
