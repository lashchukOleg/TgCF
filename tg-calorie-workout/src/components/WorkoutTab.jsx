import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Circle, ChevronDown, ChevronUp } from 'lucide-react';
import {
  MESOCYCLE_WEEKS,
  SCIENTIFIC_SOURCES,
  WORKOUT_PRESETS,
  getRecommendedWeight,
  getTargetSets,
} from '../data/workoutPresets';
import { callServerless } from '../lib/tgBridge';

export default function WorkoutTab({ profile, workouts, onProfileUpdate, onWorkoutsChanged }) {
  const [showScience, setShowScience] = useState(false);

  const activePreset =
    WORKOUT_PRESETS.find((p) => p.id === profile.activePresetId) || WORKOUT_PRESETS[0];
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

  async function handlePresetChange(presetId) {
    await callServerless('updateProfile', { activePresetId: presetId });
    onProfileUpdate({ activePresetId: presetId });
  }

  async function handleWeekChange(week) {
    await callServerless('updateProfile', { currentWeek: week });
    onProfileUpdate({ currentWeek: week });
  }

  async function handleSaveExercise(dayKey, exercise, patch) {
    const existing = findLog(currentWeek, dayKey, exercise.id) || {};
    await callServerless('saveWorkoutLog', {
      presetId: activePreset.id,
      weekNumber: currentWeek,
      dayKey,
      exerciseId: exercise.id,
      weightKg: patch.weightKg ?? existing.weightKg ?? 0,
      reps: patch.reps ?? existing.reps ?? 0,
      setsDone: patch.setsDone ?? existing.setsDone ?? getTargetSets(exercise, currentWeek),
      completed: patch.completed ?? existing.completed ?? 0,
    });
    onWorkoutsChanged();
  }

  return (
    <div>
      {/* Preset selector */}
      <div className="card">
        <div className="muted" style={{ marginBottom: 6 }}>
          Программа тренировок (пресет)
        </div>
        <select
          className="select"
          value={activePreset.id}
          onChange={(e) => handlePresetChange(e.target.value)}
        >
          {WORKOUT_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="muted" style={{ marginTop: 6 }}>
          {activePreset.subtitle}
        </div>
      </div>

      {/* Automatic 4-week mesocycle switcher */}
      <div className="pill-tabs">
        {MESOCYCLE_WEEKS.map((w) => (
          <button
            key={w.week}
            className={`pill ${currentWeek === w.week ? 'active' : ''}`}
            onClick={() => handleWeekChange(w.week)}
          >
            Нед. {w.week} {w.kind === 'deload' ? '(Deload)' : w.kind === 'heavy' ? '(Пик)' : ''}
          </button>
        ))}
      </div>

      {/* Week status card */}
      <div className="card">
        <div className="row" style={{ marginBottom: 6 }}>
          <strong>{weekMeta.title}</strong>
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
        <div className="muted">{weekMeta.description}</div>

        <button
          className="btn btn-ghost btn-sm"
          style={{ marginTop: 10, width: '100%' }}
          onClick={() => setShowScience(!showScience)}
        >
          <BookOpen size={14} />
          Научное обоснование методики
          {showScience ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {showScience && (
          <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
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

      {/* Days */}
      {activePreset.days.map((day) => (
        <div key={day.key} className="card">
          <strong style={{ display: 'block', marginBottom: 10 }}>{day.title}</strong>
          {day.exercises.map((ex) => {
            const log = findLog(currentWeek, day.key, ex.id);
            const prevLog = currentWeek > 1 ? findLog(currentWeek - 1, day.key, ex.id) : null;
            const recWeight = getRecommendedWeight(prevLog?.weightKg, currentWeek);
            const targetSets = getTargetSets(ex, currentWeek);
            const isDone = Boolean(log?.completed);

            return (
              <div key={ex.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                <button
                  className="icon-btn"
                  style={{
                    flexShrink: 0,
                    marginTop: 2,
                    color: isDone ? 'var(--accent)' : 'var(--hint)',
                  }}
                  onClick={() => handleSaveExercise(day.key, ex, { completed: isDone ? 0 : 1 })}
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
                    План: {targetSets} × {ex.reps} повт. · RIR {weekMeta.rir}
                    {recWeight ? ` · Реком. вес: ${recWeight} кг` : ''}
                  </div>

                  <div className="row" style={{ justifyContent: 'flex-start' }}>
                    <input
                      className="input"
                      type="number"
                      step="2.5"
                      placeholder={recWeight ? `${recWeight} кг` : 'Вес (кг)'}
                      defaultValue={log?.weightKg || ''}
                      onBlur={(e) =>
                        handleSaveExercise(day.key, ex, { weightKg: Number(e.target.value) || 0 })
                      }
                      style={{ maxWidth: 95, padding: '6px 8px', fontSize: 13 }}
                    />
                    <input
                      className="input"
                      type="number"
                      placeholder="Повт."
                      defaultValue={log?.reps || ''}
                      onBlur={(e) =>
                        handleSaveExercise(day.key, ex, { reps: Number(e.target.value) || 0 })
                      }
                      style={{ maxWidth: 80, padding: '6px 8px', fontSize: 13 }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
