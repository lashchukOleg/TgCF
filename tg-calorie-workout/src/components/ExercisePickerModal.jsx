import React, { useMemo, useState } from 'react';
import { Dumbbell, Plus, Search } from 'lucide-react';
import { EXERCISE_CATALOG } from '../data/workoutPresets';
import { haptic } from '../lib/tgUi';
import { EmptyState, Sheet } from './ui';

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
    haptic.success();
    onSelect({
      id: `custom_${Date.now()}`,
      name: customName.trim(),
      muscle: muscle === 'Все' ? 'Другое' : muscle,
      progressionType: 'generic',
      equipment: 'generic',
      baseSets: 3,
      reps: '8–12',
    });
  }

  return (
    <Sheet title="Выберите упражнение" tall onClose={onClose}>
      <div className="stack-sm">
        <div className="search-field">
          <Search size={17} />
          <input
            className="input"
            placeholder="Поиск упражнения…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="chip-row">
          {MUSCLE_FILTERS.map((m) => (
            <button
              key={m}
              type="button"
              className={`chip chip-sm ${muscle === m ? 'active' : ''}`}
              onClick={() => {
                if (muscle !== m) haptic.select();
                setMuscle(m);
              }}
            >
              {m}
            </button>
          ))}
        </div>

        {!showCustom ? (
          <button type="button" className="dashed-action" onClick={() => setShowCustom(true)}>
            <div className="dashed-action-title">
              <Plus size={16} /> Своё упражнение
            </div>
            <div className="muted text-xs">Добавить упражнение, которого нет в списке</div>
          </button>
        ) : (
          <form onSubmit={handleAddCustom} className="tile stack-sm">
            <input
              className="input"
              placeholder="Название упражнения…"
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

        <div>
          {filtered.length === 0 ? (
            <EmptyState icon={Dumbbell} title="Ничего не найдено">
              Попробуйте другой фильтр или добавьте своё упражнение
            </EmptyState>
          ) : (
            filtered.map((ex) => {
              const prev = getLastWeight ? getLastWeight(ex) : null;
              return (
                <button
                  key={ex.id}
                  type="button"
                  className="list-btn"
                  onClick={() => {
                    haptic.tap();
                    onSelect(ex);
                  }}
                >
                  <div className="grow">
                    <div className="item-title">{ex.name}</div>
                    <div className="muted text-xs">
                      {ex.muscle}
                      {prev ? ` · Прошлый раз: ${prev.weightKg} кг × ${prev.reps}` : ''}
                    </div>
                  </div>
                  <Plus size={18} className="plus" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </Sheet>
  );
}
