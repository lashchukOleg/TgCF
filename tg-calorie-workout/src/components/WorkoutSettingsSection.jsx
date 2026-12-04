import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { EXERCISE_CATALOG, WORKOUT_PRESETS } from '../data/workoutPresets';
import {
  callServerless,
  getCustomPrograms,
  resetCustomProgramDays,
  saveCustomProgramDays,
} from '../lib/tgBridge';

export default function WorkoutSettingsSection({ profile, onProfileUpdate }) {
  const activePresetId = profile.activePresetId || 'upper_lower';
  const preset = WORKOUT_PRESETS.find((p) => p.id === activePresetId) || WORKOUT_PRESETS[0];

  const [days, setDays] = useState(() => {
    const custom = getCustomPrograms()[preset.id];
    return custom || preset.days;
  });
  const [selectedDayKey, setSelectedDayKey] = useState(() => days[0]?.key || '');
  const [showAllExercises, setShowAllExercises] = useState(false);

  async function handlePresetChange(nextId) {
    const nextPreset = WORKOUT_PRESETS.find((p) => p.id === nextId) || WORKOUT_PRESETS[0];
    const nextDays = getCustomPrograms()[nextPreset.id] || nextPreset.days;
    setDays(nextDays);
    setSelectedDayKey(nextDays[0]?.key || '');
    await callServerless('updateProfile', { activePresetId: nextId });
    onProfileUpdate({ activePresetId: nextId });
  }

  async function persistDays(nextDays) {
    setDays(nextDays);
    await saveCustomProgramDays(preset.id, nextDays);
    onProfileUpdate({ _programRev: Date.now() });
  }

  async function handleResetPreset() {
    await resetCustomProgramDays(preset.id);
    setDays(preset.days);
    setSelectedDayKey(preset.days[0]?.key || '');
    onProfileUpdate({ _programRev: Date.now() });
  }

  const currentDay = days.find((d) => d.key === selectedDayKey) || days[0];

  const availableToAdd = useMemo(() => {
    if (!currentDay) return [];
    const existingIds = new Set(currentDay.exercises.map((e) => e.id));
    const dayTag = currentDay.tag;
    return EXERCISE_CATALOG.filter((item) => {
      if (existingIds.has(item.id)) return false;
      if (showAllExercises || !dayTag) return true;
      return item.tags?.includes(dayTag);
    });
  }, [currentDay, showAllExercises]);

  function handleUpdateExercise(exIndex, patch) {
    const nextDays = days.map((d) => {
      if (d.key !== currentDay.key) return d;
      return {
        ...d,
        exercises: d.exercises.map((ex, i) => (i === exIndex ? { ...ex, ...patch } : ex)),
      };
    });
    persistDays(nextDays);
  }

  function handleDeleteExercise(exIndex) {
    const nextDays = days.map((d) => {
      if (d.key !== currentDay.key) return d;
      return {
        ...d,
        exercises: d.exercises.filter((_, i) => i !== exIndex),
      };
    });
    persistDays(nextDays);
  }

  function handleAddFromCatalog(catalogItem) {
    if (!currentDay || !catalogItem) return;
    const nextDays = days.map((d) =>
      d.key === currentDay.key
        ? { ...d, exercises: [...d.exercises, { ...catalogItem }] }
        : d
    );
    persistDays(nextDays);
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div>
        <div className="muted" style={{ marginBottom: 6 }}>
          Программа тренировок
        </div>
        <select
          className="select"
          value={preset.id}
          onChange={(e) => handlePresetChange(e.target.value)}
        >
          {WORKOUT_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="muted" style={{ marginTop: 4 }}>
          {preset.subtitle}
        </div>
      </div>

      <div>
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="muted">Упражнения по дням</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleResetPreset}>
            <RotateCcw size={13} /> Сбросить
          </button>
        </div>

        <div className="pill-tabs" style={{ marginBottom: 8 }}>
          {days.map((d) => (
            <button
              key={d.key}
              type="button"
              className={`pill ${currentDay?.key === d.key ? 'active' : ''}`}
              onClick={() => setSelectedDayKey(d.key)}
            >
              {d.title}
            </button>
          ))}
        </div>

        {currentDay && (
          <div style={{ display: 'grid', gap: 8 }}>
            {currentDay.exercises.map((ex, idx) => (
              <div
                key={ex.id}
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: 8,
                  display: 'grid',
                  gap: 6,
                }}
              >
                <div className="row">
                  <strong style={{ fontSize: 13 }}>{ex.name}</strong>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleDeleteExercise(idx)}
                    aria-label="Удалить упражнение"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="row" style={{ justifyContent: 'flex-start' }}>
                  <input
                    className="input"
                    type="number"
                    min="1"
                    max="10"
                    value={ex.baseSets}
                    onChange={(e) =>
                      handleUpdateExercise(idx, {
                        baseSets: Math.max(1, Number(e.target.value) || 3),
                      })
                    }
                    style={{ maxWidth: 65, padding: '5px 8px', fontSize: 13 }}
                  />
                  <span className="muted">подх. ×</span>
                  <input
                    className="input"
                    value={ex.reps}
                    onChange={(e) => handleUpdateExercise(idx, { reps: e.target.value })}
                    placeholder="8–12"
                    style={{ maxWidth: 90, padding: '5px 8px', fontSize: 13 }}
                  />
                  <span className="muted">повт.</span>
                </div>
              </div>
            ))}

            {/* Curated exercise picker (no manual input) */}
            <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <div className="row" style={{ marginBottom: 6 }}>
                <span className="muted">Добавить на этот день:</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowAllExercises(!showAllExercises)}
                >
                  {showAllExercises ? 'Только для этого дня' : 'Показать все'}
                </button>
              </div>

              {availableToAdd.length === 0 ? (
                <div className="muted">Все подходящие упражнения уже добавлены.</div>
              ) : (
                <div style={{ maxHeight: 190, overflowY: 'auto', display: 'grid', gap: 6 }}>
                  {availableToAdd.map((item) => (
                    <div
                      key={item.id}
                      className="row"
                      style={{
                        background: 'var(--bg)',
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        padding: '6px 10px',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 500 }}>{item.name}</div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {item.baseSets} × {item.reps} ·{' '}
                          {item.progressionType === 'lower_compound'
                            ? 'База низ (+5%)'
                            : item.progressionType === 'upper_compound'
                            ? 'База верх (+2.5–5%)'
                            : 'Изоляция (двойная прогр.)'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleAddFromCatalog(item)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
