// Режим «по очереди»: программа — это цикл тренировок A → B → C → A…,
// без привязки к дням недели. Следующая тренировка определяется по последней сделанной.

import { canonicalExerciseName } from './workoutPresets';
import { t } from '../i18n';

export const SCHEDULE_MODES = [
  { id: 'queue', label: 'По очереди' },
  { id: 'weekdays', label: 'По дням недели' },
];

export const DEFAULT_SCHEDULE_MODE = 'queue';

export function getScheduleMode(profile) {
  return profile?.scheduleMode === 'weekdays' ? 'weekdays' : DEFAULT_SCHEDULE_MODE;
}

/** «Пн · Верх A (Сила)» → «Верх A (Сила)»: в режиме очереди день недели в названии лишний */
export function stripWeekdayPrefix(title) {
  return String(title || '').replace(/^(Пн|Вт|Ср|Чт|Пт|Сб|Вс)\s*·\s*/, '');
}

/** Название дня программы на языке интерфейса (в режиме очереди — без дня недели). */
export function dayTitleLabel(title, isQueue) {
  return t(isQueue ? stripWeekdayPrefix(title) : String(title || ''));
}

/**
 * Какому дню программы соответствует сохранённая тренировка.
 * Новые записи хранят dayKey; для старых — по совпадению упражнений
 * (нужно, чтобы хотя бы половина упражнений тренировки была из этого дня).
 */
export function inferProgramDayKey(workout, programDays) {
  if (!workout || !Array.isArray(programDays) || programDays.length === 0) return null;
  if (workout.dayKey && programDays.some((d) => d.key === workout.dayKey)) return workout.dayKey;

  const done = new Set((workout.exercises || []).map(canonicalExerciseName));
  if (done.size === 0) return null;

  let best = null;
  let bestScore = 0;
  for (const day of programDays) {
    const planned = (day.exercises || []).map(canonicalExerciseName);
    if (planned.length === 0) continue;
    const common = planned.filter((name) => done.has(name)).length;
    // Доля совпадений от большего из списков: «Верх A» не спутать с «Верх B», где пересекается 1 упражнение
    const score = common / Math.max(planned.length, done.size);
    if (score > bestScore) {
      best = day.key;
      bestScore = score;
    }
  }
  return bestScore >= 0.5 ? best : null;
}

/**
 * Следующий день программы для даты dateStr: после последней тренировки ДО этой даты,
 * которую удалось сопоставить с программой. Если таких нет — первый день программы.
 */
export function getNextProgramDay(programDays, workouts, dateStr) {
  if (!Array.isArray(programDays) || programDays.length === 0) return null;
  const earlier = (workouts || [])
    .filter((w) => w.date < dateStr && Array.isArray(w.exercises) && w.exercises.length > 0)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const w of earlier) {
    const key = inferProgramDayKey(w, programDays);
    if (!key) continue;
    const idx = programDays.findIndex((d) => d.key === key);
    return programDays[(idx + 1) % programDays.length];
  }
  return programDays[0];
}
