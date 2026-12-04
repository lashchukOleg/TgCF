import React, { useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { WORKOUT_PRESETS } from '../data/workoutPresets';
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
  const [newExName, setNewExName] = useState('');
  const [newExSets, setNewExSets] = useState('3');
  const [newExReps, setNewExReps] = useState('8–12');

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

  function handleAddExercise(e) {
    e.preventDefault();
    if (!newExName.trim() || !currentDay) return;
    const nextEx = {
      id: `custom_${Date.now()}`,
      name: newExName.trim(),
      baseSets: Math.max(1, Number(newExSets) || 3),
      reps: newExReps.trim() || '8–12',
      compound: true,
    };
    const nextDays = days.map((d) =>
      d.key === currentDay.key ? { ...d, exercises: [...d.exercises, nextEx] } : d
    );
    persistDays(nextDays);
    setNewExName('');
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
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleResetPreset}
          >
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
                  <input
                    className="input"
                    value={ex.name}
                    onChange={(e) => handleUpdateExercise(idx, { name: e.target.value })}
                    style={{ padding: '6px 8px', fontSize: 13 }}
                  />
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
                      handleUpdateExercise(idx, { baseSets: Math.max(1, Number(e.target.value) || 3) })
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

            <form
              onSubmit={handleAddExercise}
              style={{
                display: 'grid',
                gap: 6,
                paddingTop: 6,
                borderTop: '1px solid var(--border)',
              }}
            >
              <input
                className="input"
                placeholder="Новое упражнение..."
                value={newExName}
                onChange={(e) => setNewExName(e.target.value)}
                style={{ padding: '7px 10px', fontSize: 13 }}
              />
              <div className="row">
                <input
                  className="input"
                  type="number"
                  min="1"
                  value={newExSets}
                  onChange={(e) => setNewExSets(e.target.value)}
                  style={{ maxWidth: 65, padding: '6px 8px', fontSize: 13 }}
                />
                <span className="muted">×</span>
                <input
                  className="input"
                  value={newExReps}
                  onChange={(e) => setNewExReps(e.target.value)}
                  style={{ maxWidth: 85, padding: '6px 8px', fontSize: 13 }}
                />
                <button type="submit" className="btn btn-sm" disabled={!newExName.trim()}>
                  <Plus size={14} /> Добавить
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
