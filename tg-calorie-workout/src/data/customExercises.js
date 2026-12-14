// «Мои упражнения»: свои упражнения (не из каталога), которые уже встречались в тренировках.
// Выбор из этого списка подставляет ровно ту же запись — история и рекомендации подтягиваются.

import { canonicalExerciseName, findCatalogExercise } from './workoutPresets';

/** Свои упражнения из истории, без дублей, последние использованные — первыми */
export function collectCustomExercises(workouts) {
  const byName = new Map();
  const sorted = [...(workouts || [])]
    .filter((w) => Array.isArray(w.exercises))
    .sort((a, b) => (a.date < b.date ? 1 : -1)); // новые первыми: берём их название и параметры
  for (const w of sorted) {
    for (const ex of w.exercises) {
      const name = String(ex?.name || '').trim();
      if (!name || findCatalogExercise(ex)) continue;
      const key = canonicalExerciseName(ex);
      const seen = byName.get(key);
      if (seen) {
        seen.timesDone += 1;
        continue;
      }
      byName.set(key, {
        id: ex.id || `custom_${key}`,
        name,
        muscle: ex.muscle || 'Другое',
        progressionType: ex.progressionType || 'generic',
        equipment: ex.equipment || 'generic',
        baseSets: ex.baseSets || 3,
        reps: ex.reps || '8–12',
        lastDate: w.date,
        timesDone: 1,
      });
    }
  }
  return [...byName.values()];
}
