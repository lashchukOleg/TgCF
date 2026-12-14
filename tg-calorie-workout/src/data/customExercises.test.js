import { describe, expect, it } from 'vitest';
import { collectCustomExercises } from './customExercises';

describe('Мои упражнения', () => {
  const workouts = [
    { date: '2026-12-01', exercises: [{ id: 'custom_1', name: 'Жим в хаммере', muscle: 'Грудь', sets: [] }, { id: 'bench_press', name: 'Жим штанги лёжа' }] },
    { date: '2026-12-08', exercises: [{ id: 'custom_2', name: '  жим в хаммере ', muscle: 'Грудь' }, { id: 'ai_1', name: 'Махи с канатом', muscle: '' }] },
    { date: '2026-12-05', exercises: [{ name: 'Подтягивания / Гравитрон' }] }, // старое имя каталога — не своё
  ];

  it('только свои, без дублей по названию, последние первыми', () => {
    const list = collectCustomExercises(workouts);
    expect(list.map((e) => e.name)).toEqual(['жим в хаммере', 'Махи с канатом']);
    expect(list[0]).toMatchObject({ muscle: 'Грудь', lastDate: '2026-12-08', timesDone: 2 });
    expect(list[1].muscle).toBe('Другое');
  });

  it('пустая история', () => {
    expect(collectCustomExercises([])).toEqual([]);
    expect(collectCustomExercises(undefined)).toEqual([]);
  });
});
