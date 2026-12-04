import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { EXERCISE_CATALOG } from '../data/workoutPresets';

const MUSCLE_FILTERS = ['Все', 'Грудь', 'Спина', 'Ноги', 'Плечи', 'Руки', 'Пресс'];

export default function ExercisePickerModal({ onSelect, onClose, getLastWeight }) {
  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState('Все');
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return EXERCISE_CATALOG.filter((ex) => {
      if (muscle !== 'Все' && ex.muscle !== muscle) return false;
      if (q && !ex.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [search, muscle]);

  function handleAddCustom(e) {
    e.preventDefault();
    if (!customName.trim()) return;
    onSelect({
      id: `custom_${Date.now()}`,
      name: customName.trim(),
      muscle: muscle === 'Все' ? 'Другое' : muscle,
      progressionType: 'upper_compound',
      baseSets: 3,
      reps: '10',
    });
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'var(--bg)',
        display: 'flex',
        flexDirection: 'column',
        padding: '16px 16px 88px',
        maxWidth: 520,
        margin: '0 auto',
      }}
    >
      <div className="row" style={{ marginBottom: 12 }}>
        <strong style={{ fontSize: 18 }}>Выберите упражнение</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      {/* Search */}
      <div style={{ position: 'relative', marginBottom: 10 }}>
        <Search
          size={16}
          style={{
            position: 'absolute',
            left: 12,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--hint)',
          }}
        />
        <input
          className="input"
          placeholder="Поиск упражнения..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ paddingLeft: 36 }}
        />
      </div>

      {/* Muscle filter pills */}
      <div className="pill-tabs" style={{ marginBottom: 12 }}>
        {MUSCLE_FILTERS.map((m) => (
          <button
            key={m}
            type="button"
            className={`pill ${muscle === m ? 'active' : ''}`}
            onClick={() => setMuscle(m)}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Scrollable list */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gap: 8, alignContent: 'start' }}>
        {/* Custom exercise dashed button (matching Screenshot 4) */}
        {!showCustom ? (
          <button
            type="button"
            onClick={() => setShowCustom(true)}
            style={{
              textAlign: 'left',
              padding: '12px 14px',
              borderRadius: 12,
              border: '1.5px dashed var(--accent)',
              background: 'rgba(245, 158, 11, 0.06)',
              color: 'var(--text)',
              cursor: 'pointer',
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--accent)' }}>+ Своё упражнение</div>
            <div className="muted" style={{ fontSize: 12 }}>
              Добавить упражнение, которого нет в списке
            </div>
          </button>
        ) : (
          <form
            onSubmit={handleAddCustom}
            className="card"
            style={{ marginBottom: 0, display: 'grid', gap: 8 }}
          >
            <input
              className="input"
              placeholder="Название упражнения..."
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              autoFocus
            />
            <div className="row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCustom(false)}>
                Отмена
              </button>
              <button type="submit" className="btn btn-sm" disabled={!customName.trim()}>
                <Plus size={14} /> Добавить
              </button>
            </div>
          </form>
        )}

        {filtered.map((ex) => {
          const prev = getLastWeight ? getLastWeight(ex.name) : null;
          return (
            <button
              key={ex.id}
              type="button"
              onClick={() => onSelect(ex)}
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: 'var(--bg-sec)',
                color: 'var(--text)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{ex.name}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {ex.muscle}
                  {prev ? ` · Прошлый раз: ${prev.weightKg} кг × ${prev.reps}` : ''}
                </div>
              </div>
              <Plus size={16} style={{ color: 'var(--hint)', flexShrink: 0 }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
