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
  getRecommendedWeight,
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
  const weekMeta = MESOCYCLE_WEEKS.find((w) => w.week === currentWeek) || MESOCYCLE_WEEKS[0];

  function findLog(weekNumber, dayKey, exerciseId) {
    return workouts.find(
      (w) =>
        w.presetId === activePreset.id &&
        w.weekNumber === weekNumber &&
        w.dayKey === dayKey &&
        w.exerciseId === exerciseId
    );
  }

  function findPreviousWeight(dayKey, exerciseId) {
    for (let w = currentWeek - 1; w >= 1; w--) {
      const log = findLog(w, dayKey, exerciseId);
      if (log?.weightKg > 0) return log.weightKg;
    }
    return null;
  }

  const weekProgress = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const d of days) {
      for (const ex of d.exercises) {
        total++;
        if (findLog(currentWeek, d.key, ex.id)?.completed) done++;
      }
    }
    return { total, done, allDone: total > 0 && done === total };
  }, [days, workouts, currentWeek, activePreset.id]);

  // Open the first incomplete day by default
  const defaultOpenDay = useMemo(() => {
    const firstIncomplete = days.find((d) =>
      d.exercises.some((ex) => !findLog(currentWeek, d.key, ex.id)?.completed)
    );
    return firstIncomplete?.key || days[0]?.key || null;
  }, [days, workouts, currentWeek]);

  const [openDayKey, setOpenDayKey] = useState(defaultOpenDay);

  async function handleWeekChange(week) {
    await callServerless('updateProfile', { currentWeek: week });
    onProfileUpdate({ currentWeek: week });
  }

  async function handleSaveExercise(dayKey, exercise, patch, fallbackWeight = 0) {
    const existing = findLog(currentWeek, dayKey, exercise.id) || {};
    await callServerless('saveWorkoutLog', {
      presetId: activePreset.id,
      weekNumber: currentWeek,
      dayKey,
      exerciseId: exercise.id,
      weightKg: patch.weightKg ?? (existing.weightKg || fallbackWeight || 0),
      reps: patch.reps ?? existing.reps ?? 0,
      setsDone: patch.setsDone ?? existing.setsDone ?? getTargetSets(exercise, currentWeek),
      completed: patch.completed ?? existing.completed ?? 0,
    });
    onWorkoutsChanged();
  }

  const nextWeek = currentWeek < 4 ? currentWeek + 1 : 1;

  return (
    <div>
      {/* Clean Week Status Card */}
      <div className="card">
        <div className="row" style={{ marginBottom: 6 }}>
          <div>
            <div className="muted">{activePreset.name}</div>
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
            onClick={() => handleWeekChange(nextWeek)}
          >
            {currentWeek < 4
              ? `Неделя завершена! Перейти к Неделе ${nextWeek}`
              : 'Цикл завершён! Начать Неделю 1'}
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
          (ex) => findLog(currentWeek, day.key, ex.id)?.completed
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
                  const log = findLog(currentWeek, day.key, ex.id);
                  const prevWeight = currentWeek > 1 ? findPreviousWeight(day.key, ex.id) : null;
                  const recWeight = getRecommendedWeight(prevWeight, currentWeek);
                  const targetSets = getTargetSets(ex, currentWeek);
                  const isDone = Boolean(log?.completed);
                  const displayWeight = log?.weightKg || recWeight || '';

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
                            recWeight || 0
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
                          {recWeight ? ` · Авто-цель: ${recWeight} кг` : ''}
                        </div>

                        <div className="row" style={{ justifyContent: 'flex-start' }}>
                          <input
                            className="input"
                            type="number"
                            inputMode="decimal"
                            step="2.5"
                            placeholder="Вес (кг)"
                            defaultValue={displayWeight}
                            key={`${currentWeek}-${day.key}-${ex.id}-${displayWeight}`}
                            onBlur={(e) =>
                              handleSaveExercise(
                                day.key,
                                ex,
                                { weightKg: Number(e.target.value) || 0 },
                                recWeight || 0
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
                            key={`${currentWeek}-${day.key}-${ex.id}-reps-${log?.reps || ''}`}
                            onBlur={(e) =>
                              handleSaveExercise(
                                day.key,
                                ex,
                                { reps: Number(e.target.value) || 0 },
                                recWeight || 0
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
