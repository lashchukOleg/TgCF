import React, { useMemo, useState } from 'react';
import { Dumbbell, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { confirmAction, haptic } from '../lib/tgUi';
import { toast } from '../lib/toast';
import { EmptyState, Field, Segmented } from './ui';
import { SCHEDULE_MODES, dayTitleLabel, getScheduleMode } from '../data/workoutQueue';
import { EXERCISE_CATALOG, WORKOUT_PRESETS, exerciseLabel } from '../data/workoutPresets';
import {
  callServerless,
  getCustomPrograms,
  resetCustomProgramDays,
  saveCustomProgramDays,
} from '../lib/tgBridge';
import { LIMITS, clampNum } from '../lib/limits';

import { t } from '../i18n';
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

  const scheduleMode = getScheduleMode(profile);

  async function handleScheduleModeChange(mode) {
    onProfileUpdate({ scheduleMode: mode });
    try {
      await callServerless('updateProfile', { scheduleMode: mode });
    } catch (err) {
      toast.error(err.message || t('Не удалось сохранить режим'));
    }
  }

  async function persistDays(nextDays) {
    setDays(nextDays);
    await saveCustomProgramDays(preset.id, nextDays);
    onProfileUpdate({ _programRev: Date.now() });
  }

  async function handleResetPreset() {
    const ok = await confirmAction(t('Сбросить упражнения программы к стандартным? Ваши правки удалятся.'));
    if (!ok) return;
    await resetCustomProgramDays(preset.id);
    setDays(preset.days);
    setSelectedDayKey(preset.days[0]?.key || '');
    onProfileUpdate({ _programRev: Date.now() });
    toast.info(t('Программа сброшена к стандартной'));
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
    <div className="stack">
      <Field label={t('Программа тренировок')}>
        <select
          className="select"
          value={preset.id}
          onChange={(e) => handlePresetChange(e.target.value)}
        >
          {WORKOUT_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {t(p.name)}
            </option>
          ))}
        </select>
        <span className="muted text-xs">{t(preset.subtitle)}</span>
      </Field>

      <div>
        <div className="section-label">{t('Расписание')}</div>
        <Segmented value={scheduleMode} onChange={handleScheduleModeChange} options={SCHEDULE_MODES.map((m) => ({ ...m, label: t(m.label) }))} />
        <div className="muted text-xs" style={{ marginTop: 6 }}>
          {scheduleMode === 'queue'
            ? t('Тренировки идут по кругу в любые дни: после последней сделанной предлагается следующая.')
            : t('Каждая тренировка закреплена за своим днём недели.')}
        </div>
      </div>

      <div>
        <div className="row" style={{ marginBottom: 8 }}>
          <span className="section-label" style={{ margin: 0 }}>
            {t('Упражнения по дням')}
          </span>
          <button type="button" className="link-btn row-start" style={{ gap: 4 }} onClick={handleResetPreset}>
            <RotateCcw size={13} /> {t('Сбросить')}
          </button>
        </div>

        <div className="chip-row" style={{ marginBottom: 10 }}>
          {days.map((d) => (
            <button
              key={d.key}
              type="button"
              className={`chip chip-sm ${currentDay?.key === d.key ? 'active' : ''}`}
              onClick={() => {
                if (currentDay?.key !== d.key) haptic.select();
                setSelectedDayKey(d.key);
              }}
            >
              {dayTitleLabel(d.title, scheduleMode === 'queue')}
            </button>
          ))}
        </div>

        {currentDay && (
          <div className="stack-sm">
            {currentDay.exercises.length === 0 && (
              <EmptyState icon={Dumbbell} title={t('На этот день упражнений нет')}>
                {t('Добавьте их из списка ниже')}
              </EmptyState>
            )}

            {currentDay.exercises.map((ex, idx) => (
              <div key={ex.id} className="tile stack-sm" style={{ marginTop: 0 }}>
                <div className="row">
                  <span className="strong">{exerciseLabel(ex)}</span>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm is-plain"
                    onClick={() => {
                      haptic.tap();
                      handleDeleteExercise(idx);
                    }}
                    aria-label={t('Удалить упражнение')}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="row-start">
                  <input
                    className="input input-sm num"
                    type="number"
                    min="1"
                    max="10"
                    value={ex.baseSets}
                    onChange={(e) =>
                      handleUpdateExercise(idx, {
                        baseSets: Math.round(clampNum(e.target.value, LIMITS.baseSets, 3)),
                      })
                    }
                    style={{ maxWidth: 64 }}
                  />
                  <span className="muted">{t('подх. ×')}</span>
                  <input
                    className="input input-sm num"
                    value={ex.reps}
                    onChange={(e) => handleUpdateExercise(idx, { reps: e.target.value })}
                    placeholder="8–12"
                    style={{ maxWidth: 84 }}
                  />
                  <span className="muted">{t('повт.')}</span>
                </div>
              </div>
            ))}

            <hr className="divider" />

            <div className="row">
              <span className="section-label" style={{ margin: 0 }}>
                {t('Добавить на этот день')}
              </span>
              <button
                type="button"
                className="link-btn"
                onClick={() => setShowAllExercises(!showAllExercises)}
              >
                {showAllExercises ? t('Только подходящие') : t('Показать все')}
              </button>
            </div>

            {availableToAdd.length === 0 ? (
              <div className="muted">{t('Все подходящие упражнения уже добавлены.')}</div>
            ) : (
              <div>
                {availableToAdd.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="list-btn"
                    onClick={() => {
                      haptic.tap();
                      handleAddFromCatalog(item);
                    }}
                  >
                    <div className="grow">
                      <div className="item-title">{exerciseLabel(item)}</div>
                      <div className="muted text-xs">
                        {item.baseSets} × {item.reps} ·{' '}
                        {item.progressionType === 'lower_compound'
                          ? t('База низ (+5%)')
                          : item.progressionType === 'upper_compound'
                          ? t('База верх (+2.5–5%)')
                          : t('Изоляция (двойная прогр.)')}
                      </div>
                    </div>
                    <Plus size={18} className="plus" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
