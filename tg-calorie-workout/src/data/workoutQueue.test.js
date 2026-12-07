import { describe, expect, it } from 'vitest';
import { WORKOUT_PRESETS } from './workoutPresets';
import { getNextProgramDay, getScheduleMode, inferProgramDayKey, stripWeekdayPrefix } from './workoutQueue';

const days = WORKOUT_PRESETS.find((p) => p.id === 'upper_lower').days; // Верх A, Низ A, Верх B, Низ B
const keys = days.map((d) => d.key);
const asDone = (day, date, extra = {}) => ({
  date,
  exercises: day.exercises.map((e) => ({ id: e.id, name: e.name, sets: [{ weightKg: 50, reps: 8 }] })),
  ...extra,
});

describe('режим расписания', () => {
  it('по умолчанию — очередь, «по дням недели» только явно', () => {
    expect(getScheduleMode({})).toBe('queue');
    expect(getScheduleMode(null)).toBe('queue');
    expect(getScheduleMode({ scheduleMode: 'weekdays' })).toBe('weekdays');
  });

  it('день недели убирается из названия', () => {
    expect(stripWeekdayPrefix('Пт · Низ B (Задняя цепь)')).toBe('Низ B (Задняя цепь)');
    expect(stripWeekdayPrefix('Своя тренировка')).toBe('Своя тренировка');
  });
});

describe('какой день программы сделан', () => {
  it('сохранённый dayKey важнее упражнений', () => {
    expect(inferProgramDayKey(asDone(days[0], '2026-12-01', { dayKey: 'lower_b' }), days)).toBe('lower_b');
  });

  it('старые записи без dayKey узнаются по упражнениям, даже неполные', () => {
    const partial = { ...asDone(days[2], '2026-12-01'), exercises: asDone(days[2], '').exercises.slice(0, 3) };
    expect(inferProgramDayKey(partial, days)).toBe('upper_b');
  });

  it('чужая тренировка (1 общее упражнение) не считается днём программы', () => {
    const other = { date: '2026-12-01', exercises: [{ id: 'bench_press', name: 'Жим штанги лёжа' }, { name: 'Бокс' }, { name: 'Скакалка' }] };
    expect(inferProgramDayKey(other, days)).toBeNull();
  });
});

describe('следующая тренировка по очереди', () => {
  it('без истории — первый день программы', () => {
    expect(getNextProgramDay(days, [], '2026-12-07').key).toBe(keys[0]);
  });

  it('суббота после пятницы: идёт следующая по кругу, а не «день отдыха»', () => {
    const history = [asDone(days[0], '2026-12-01'), asDone(days[1], '2026-12-02'), asDone(days[2], '2026-12-04')];
    // В субботу 5-го — Низ B, хотя по дням недели он был в пятницу
    expect(getNextProgramDay(days, history, '2026-12-05').key).toBe('lower_b');
    // После Низ B круг начинается заново
    const after = [...history, asDone(days[3], '2026-12-05')];
    expect(getNextProgramDay(days, after, '2026-12-08').key).toBe('upper_a');
  });

  it('считается только то, что было ДО выбранного дня; посторонние тренировки пропускаются', () => {
    const history = [
      asDone(days[0], '2026-12-01'),
      { date: '2026-12-02', exercises: [{ name: 'Бег' }] },
      asDone(days[1], '2026-12-09'),
    ];
    expect(getNextProgramDay(days, history, '2026-12-03').key).toBe('lower_a');
  });
});
