import { describe, expect, it } from 'vitest';
import { WORKOUT_PRESETS } from '../data/workoutPresets';
import {
  FINISH_AFTER_MS,
  RETRY_AFTER_MS,
  analysisStatus,
  buildWeeklySummaryInput,
  buildWorkoutAnalysisInput,
  buildWorkoutAnalysisRequest,
  estimate1RM,
  pickWeekToSummarize,
  pickWorkoutsToAnalyze,
  sanitizeWorkoutAnalysis,
} from './workoutAnalysis';

const days = WORKOUT_PRESETS[0].days; // upper_lower
const profile = { cycleStartDate: '2026-11-23', activePresetId: 'upper_lower', goalMode: 'surplus', dailyCalorieGoal: 2800, proteinGoal: 160 };
const set = (w, r, n = 3) => Array.from({ length: n }, () => ({ weightKg: w, reps: r }));
const bench = (w, r) => ({ id: 'bench_press', name: 'Жим штанги лёжа', sets: set(w, r) });
const incline = (w, r) => ({ id: 'incline_db', name: 'Жим гантелей на наклонной', sets: set(w, r) });
const squat = (w, r) => ({ id: 'squat', name: 'Приседания со штангой', sets: set(w, r) });

describe('1ПМ по Эпли', () => {
  it('сравнивает разные вес×повторы на одной шкале', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(60, 8)).toBe(76);
    expect(estimate1RM(0, 10)).toBeNull();
  });
});

describe('данные для разбора тренировки', () => {
  const workouts = [
    { date: '2026-11-30', exercises: [bench(60, 8), squat(80, 6)] }, // нед. 2
    { date: '2026-12-03', exercises: [incline(22, 10)] }, // грудь, но другое упражнение
    { date: '2026-12-07', updatedAt: '2026-12-07T18:00:00Z', exercises: [bench(62.5, 8)], notes: 'Отлично' }, // нед. 3
  ];
  const foods = [
    { date: '2026-12-07', calories: 2500, protein: 120, fat: 70, carbs: 300 },
    { date: '2026-12-07', calories: 300, protein: 40, fat: 10, carbs: 20 },
  ];
  const input = buildWorkoutAnalysisInput({ workout: workouts[2], workouts, profile, programDays: days, foods });

  it('сделанное, план, рекомендация и рекорд по упражнению', () => {
    const ex = input.workout.exercises[0];
    expect(ex).toMatchObject({ name: 'Жим штанги лёжа', muscle: 'Грудь', done: '62.5×8, 62.5×8, 62.5×8', personalRecord: true });
    expect(ex.plannedSets).toBe(4); // пиковая неделя: +1 подход в базовом
    expect(ex.recommended.weightKg).toBe(62.5); // прошлый раз 60×8 — верх диапазона 6–8 → +2,5 кг
    expect(ex.history[0]).toMatchObject({ date: '2026-11-30', done: '60×8, 60×8, 60×8' });
  });

  it('прошлая тренировка той же мышечной группы — даже с другим упражнением', () => {
    expect(input.previousSameMuscles).toEqual([
      expect.objectContaining({ muscle: 'Грудь', date: '2026-12-03', daysAgo: 4, exercises: [expect.objectContaining({ name: 'Жим гантелей на наклонной' })] }),
    ]);
  });

  it('неделя мезоцикла, цель, питание (без дневника — logged: false) и заметки', () => {
    expect(input.workout.mesocycle).toMatchObject({ week: 3, type: 'Тяжёлая' });
    expect(input.athlete).toMatchObject({ nutritionGoal: 'Набор', proteinGoalG: 160 });
    expect(input.nutrition).toEqual([
      { date: '2026-12-06', logged: false },
      { date: '2026-12-07', logged: true, kcal: 2800, proteinG: 160, fatG: 80, carbsG: 320 },
    ]);
    expect(input.workout.notes).toBe('Отлично');
  });

  it('недельный тренд только по мышцам этой тренировки', () => {
    const last = input.weeklyMuscleTrend.at(-1);
    expect(last.weekStart).toBe('2026-12-07');
    expect(Object.keys(last.byMuscle)).toEqual(['Грудь']);
    expect(input.weeklyMuscleTrend.find((w) => w.weekStart === '2026-11-30').byMuscle['Грудь'].hardSets).toBe(6);
  });

  it('данные целиком уходят в запрос со схемой ответа', () => {
    const req = buildWorkoutAnalysisRequest(input);
    expect(req.parts[0].text).toContain('"previousSameMuscles"');
    expect(req.schema.required).toContain('verdict');
  });
});

describe('итог недели', () => {
  it('выполнение плана, прогресс упражнений против прошлых 3 недель, среднее питание', () => {
    const workouts = [
      { date: '2026-11-24', exercises: [bench(60, 8)] },
      { date: '2026-12-01', exercises: [bench(62.5, 8), squat(80, 6)] },
      { date: '2026-12-04', exercises: [squat(85, 6)] },
    ];
    const foods = [{ date: '2026-12-01', calories: 2600, protein: 150 }, { date: '2026-12-02', calories: 2400, protein: 130 }];
    const input = buildWeeklySummaryInput({ weekStart: '2026-11-30', workouts, profile, programDays: days, foods });
    expect(input.week).toMatchObject({ plannedWorkouts: 4, doneWorkouts: 2 });
    expect(input.week.mesocycle.week).toBe(2);
    expect(input.week.nextWeekMesocycle.week).toBe(3);
    const b = input.exerciseProgress.find((e) => e.name === 'Жим штанги лёжа');
    expect(b.thisWeekBest1RM).toBeGreaterThan(b.previous3WeeksBest1RM);
    expect(input.nutritionWeek).toEqual({ daysLogged: 2, avgKcal: 2500, avgProteinG: 140 });
  });
});

describe('когда разбирать тренировку', () => {
  const now = new Date('2026-12-08T12:00:00Z').getTime();
  const w = (date, minutesAgo) => ({
    date,
    updatedAt: new Date(now - minutesAgo * 60000).toISOString(),
    exercises: [bench(60, 8)],
  });

  it('ждёт час после последнего сохранения, потом разбирает', () => {
    expect(analysisStatus(w('2026-12-08', 20), null, null, now)).toMatchObject({ state: 'waiting' });
    expect(analysisStatus(w('2026-12-08', 61), null, null, now).state).toBe('due');
  });

  it('разбор готов → не повторяем; тренировку изменили → разбираем заново', () => {
    const t = w('2026-12-08', 90);
    expect(analysisStatus(t, { basedOn: t.updatedAt }, null, now).state).toBe('done');
    expect(analysisStatus(t, { basedOn: '2026-12-08T09:00:00Z' }, null, now).state).toBe('due');
  });

  it('после ошибки ждёт 30 минут', () => {
    const t = w('2026-12-08', 90);
    const err = { at: now - 10 * 60000, basedOn: t.updatedAt, message: 'x' };
    expect(analysisStatus(t, null, err, now).state).toBe('failed');
    expect(analysisStatus(t, null, { ...err, at: now - RETRY_AFTER_MS - 1 }, now).state).toBe('due');
  });

  it('старые записи без updatedAt и старше 14 дней сами не разбираются', () => {
    const list = [
      { date: '2026-12-05', exercises: [bench(60, 8)] },
      w('2026-11-10', 60 * 24 * 28),
      w('2026-12-06', 60 * 30),
      w('2026-12-08', 10),
    ];
    expect(pickWorkoutsToAnalyze(list, {}, {}, now).map((x) => x.date)).toEqual(['2026-12-06']);
    expect(FINISH_AFTER_MS).toBe(3600000);
  });
});

describe('когда собирать итог недели', () => {
  const wk = (date, updatedAt) => ({ date, updatedAt, exercises: [bench(60, 8)] });
  const local = (s) => new Date(s); // TZ тестов — Москва

  it('в воскресенье с 18:00 — текущая неделя, раньше — прошлая', () => {
    const list = [wk('2026-11-30', '2026-11-30T15:00:00Z'), wk('2026-12-07', '2026-12-07T15:00:00Z')];
    expect(pickWeekToSummarize(list, {}, {}, local('2026-12-13T18:30:00')).weekStart).toBe('2026-12-07');
    expect(pickWeekToSummarize(list, {}, {}, local('2026-12-13T17:00:00')).weekStart).toBe('2026-11-30');
  });

  it('итог уже есть и неделю не меняли — не пересобираем; добавили тренировку — пересобираем', () => {
    const list = [wk('2026-12-07', '2026-12-07T15:00:00Z')];
    const first = pickWeekToSummarize(list, {}, {}, local('2026-12-13T19:00:00'));
    const done = { [first.weekStart]: { signature: first.signature } };
    expect(pickWeekToSummarize(list, done, {}, local('2026-12-13T20:00:00'))).toBeNull();
    const more = [...list, wk('2026-12-13', '2026-12-13T14:00:00Z')];
    expect(pickWeekToSummarize(more, done, {}, local('2026-12-13T20:00:00'))?.weekStart).toBe('2026-12-07');
  });

  it('не собирает, пока последняя тренировка недели не закончена, и без тренировок', () => {
    const list = [wk('2026-12-13', '2026-12-13T15:30:00Z')]; // 18:30 МСК
    expect(pickWeekToSummarize(list, {}, {}, local('2026-12-13T19:00:00'))).toBeNull();
    expect(pickWeekToSummarize([], {}, {}, local('2026-12-13T19:00:00'))).toBeNull();
  });
});

describe('чистка ответа Gemini', () => {
  it('неизвестный вердикт → «на уровне», пустые элементы отбрасываются, пустой разбор — ошибка', () => {
    const r = sanitizeWorkoutAnalysis({
      verdict: 'awesome',
      headline: '',
      summary: '  Жим вырос   на 2,5 кг. ',
      muscles: [{ muscle: 'Грудь', verdict: 'better', comment: '+2,5 кг' }, { muscle: '', comment: 'x' }],
      nextTime: ['Добавь повтор', ''],
    });
    expect(r).toMatchObject({ verdict: 'same', headline: 'Жим вырос на 2,5 кг.', summary: 'Жим вырос на 2,5 кг.', nextTime: ['Добавь повтор'] });
    expect(r.muscles).toHaveLength(1);
    expect(() => sanitizeWorkoutAnalysis({ verdict: 'better' })).toThrow();
  });
});
