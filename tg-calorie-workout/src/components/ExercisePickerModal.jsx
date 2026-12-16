import React, { useMemo, useState } from 'react';
import { Dumbbell, History, Plus, Search } from 'lucide-react';
import { EXERCISE_CATALOG, exerciseLabel } from '../data/workoutPresets';
import { haptic } from '../lib/tgUi';
import { EmptyState, Sheet } from './ui';

import { t } from '../i18n';
const MUSCLE_FILTERS = ['Все', 'Грудь', 'Спина', 'Ноги', 'Плечи', 'Руки', 'Пресс'];

export default function ExercisePickerModal({ onSelect, onClose, getLastWeight, customExercises = [] }) {
  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState('Все');
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return EXERCISE_CATALOG.filter((ex) => {
      if (muscle !== 'Все' && ex.muscle !== muscle) return false;
      if (q && !ex.name.toLowerCase().includes(q) && !exerciseLabel(ex).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [search, muscle]);

  // Свои упражнения из истории — с теми же фильтрами, что и каталог
  const myFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customExercises.filter((ex) => {
      if (muscle !== 'Все' && ex.muscle !== muscle) return false;
      if (q && !ex.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [customExercises, search, muscle]);

  function renderItem(ex, extra = '') {
    const prev = getLastWeight ? getLastWeight(ex) : null;
    return (
      <button
        key={ex.id || ex.name}
        type="button"
        className="list-btn"
        onClick={() => {
          haptic.tap();
          onSelect(ex);
        }}
      >
        <div className="grow">
          <div className="item-title">{exerciseLabel(ex)}</div>
          <div className="muted text-xs">
            {t(ex.muscle)}
            {prev ? t(' · Прошлый раз: {weightKg} кг × {reps}', { weightKg: prev.weightKg, reps: prev.reps }) : ''}
            {extra}
          </div>
        </div>
        <Plus size={18} className="plus" />
      </button>
    );
  }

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
    <Sheet title={t('Выберите упражнение')} tall onClose={onClose}>
      <div className="stack-sm">
        <div className="search-field">
          <Search size={17} />
          <input
            className="input"
            placeholder={t('Поиск упражнения…')}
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
              {t(m)}
            </button>
          ))}
        </div>

        {!showCustom ? (
          <button type="button" className="dashed-action" onClick={() => setShowCustom(true)}>
            <div className="dashed-action-title">
              <Plus size={16} /> {t('Своё упражнение')}
            </div>
            <div className="muted text-xs">{t('Добавить упражнение, которого нет в списке')}</div>
          </button>
        ) : (
          <form onSubmit={handleAddCustom} className="tile stack-sm">
            <input
              className="input"
              placeholder={t('Название упражнения…')}
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              autoFocus
            />
            <div className="row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCustom(false)}>
                {t('Отмена')}
              </button>
              <button type="submit" className="btn btn-sm" disabled={!customName.trim()}>
                <Plus size={14} /> {t('Добавить')}
              </button>
            </div>
          </form>
        )}

        {myFiltered.length > 0 && (
          <div>
            <div className="section-label row-start" style={{ gap: 4, marginTop: 4 }}>
              <History size={13} /> {t('Мои упражнения')}
            </div>
            {myFiltered.map((ex) => renderItem(ex))}
            <div className="section-label" style={{ marginTop: 12 }}>
              {t('Каталог')}
            </div>
          </div>
        )}

        <div>
          {filtered.length === 0 && myFiltered.length === 0 ? (
            <EmptyState icon={Dumbbell} title={t('Ничего не найдено')}>
              {t('Попробуйте другой фильтр или добавьте своё упражнение')}
            </EmptyState>
          ) : (
            filtered.map((ex) => renderItem(ex))
          )}
        </div>
      </div>
    </Sheet>
  );
}
