import { describe, expect, it } from 'vitest';
import {
  EXERCISE_CATALOG,
  canonicalExerciseName,
  getRecommendation,
  getTargetSets,
  parseRepRange,
  resolveExerciseMeta,
  summarizeSession,
  weightStep,
} from './workoutPresets';

const ex = (id) => EXERCISE_CATALOG.find((e) => e.id === id);

/**
 * Симуляция: каждую неделю пользователь берёт рекомендованный вес и делает
 * performReps(weight, rec) повторов во всех подходах. Упражнение — раз в неделю.
 */
function simulate(exercise, startWeight, { cycles = 3, performReps } = {}) {
  const [lo, hi] = parseRepRange(resolveExerciseMeta(exercise).reps);
  const doReps = performReps || (() => hi); // по умолчанию — всегда верх диапазона
  const sessions = [];
  const log = [];
  for (let c = 0; c < cycles; c++) {
    for (let wk = 1; wk <= 4; wk++) {
      const isStart = c === 0 && wk === 1;
      const rec = isStart
        ? { weightKg: startWeight, reps: lo, sets: getTargetSets(exercise, 1) }
        : getRecommendation({ exercise, sessions, weekNumber: wk });
      const reps = wk === 4 ? rec.reps : doReps(rec.weightKg, rec);
      const sets = Array.from({ length: rec.sets }, () => ({ weightKg: rec.weightKg, reps }));
      sessions.unshift({ date: `c${c}w${wk}`, weekNumber: wk, sets });
      log.push({ cycle: c + 1, week: wk, weightKg: rec.weightKg, reps, sets: rec.sets, trend: rec.trend });
    }
  }
  return log;
}

const peakOfCycle = (log, cycle, assisted = false) => {
  const ws = log.filter((l) => l.cycle === cycle && l.week !== 4).map((l) => l.weightKg);
  return assisted ? Math.min(...ws) : Math.max(...ws);
};

describe('parseRepRange', () => {
  it('разбирает диапазоны и одиночные значения', () => {
    expect(parseRepRange('6–8')).toEqual([6, 8]);
    expect(parseRepRange('8-12')).toEqual([8, 12]);
    expect(parseRepRange('10')).toEqual([10, 10]);
    expect(parseRepRange('')).toEqual([8, 12]);
  });
});

describe('getTargetSets — объём не «залипает» после разгрузки', () => {
  it('база: 3 → 3 → 4 → 2 → снова 3', () => {
    const bench = ex('bench_press');
    expect([1, 2, 3, 4, 1].map((w) => getTargetSets(bench, w))).toEqual([3, 3, 4, 2, 3]);
  });
  it('изоляция не получает +1 подход на пиковой неделе', () => {
    expect(getTargetSets(ex('lateral_raise'), 3)).toBe(3);
  });
  it('учитывает подходы, изменённые пользователем в программе', () => {
    expect(getTargetSets({ ...ex('squat'), baseSets: 5 }, 1)).toBe(5);
  });
  it('за 3 цикла в симуляции подходы на 1-й неделе всегда равны базе', () => {
    const log = simulate(ex('bench_press'), 60);
    log.filter((l) => l.week === 1).forEach((l) => expect(l.sets).toBe(3));
  });
});

describe('прогрессия при выполнении верха диапазона', () => {
  it.each([
    ['bench_press', 100],
    ['bench_press', 60],
    ['squat', 100],
    ['db_bench', 24],
    ['db_bench', 10],
    ['lateral_raise', 8],
    ['leg_press', 150],
    ['bicep_curl', 12],
  ])('%s со старта %d кг: пик каждого цикла выше предыдущего', (id, start) => {
    const log = simulate(ex(id), start);
    expect(peakOfCycle(log, 2)).toBeGreaterThan(peakOfCycle(log, 1));
    expect(peakOfCycle(log, 3)).toBeGreaterThan(peakOfCycle(log, 2));
  });

  it('новый цикл продолжает с уровня до разгрузки, а не от облегчённого веса', () => {
    const log = simulate(ex('bench_press'), 100, { cycles: 2 });
    const preDeload = log.find((l) => l.cycle === 1 && l.week === 3).weightKg;
    const deload = log.find((l) => l.cycle === 1 && l.week === 4).weightKg;
    const nextW1 = log.find((l) => l.cycle === 2 && l.week === 1).weightKg;
    expect(deload).toBeLessThan(preDeload);
    expect(nextW1).toBeGreaterThan(preDeload);
  });

  it('прибавка за раз не больше 10% (кроме минимального шага снаряда)', () => {
    for (const id of ['bench_press', 'squat', 'leg_press', 'db_bench', 'ohp']) {
      const log = simulate(ex(id), 80);
      for (let i = 1; i < log.length; i++) {
        const prev = log[i - 1];
        const cur = log[i];
        if (prev.week === 4 || cur.week === 4) continue;
        const inc = cur.weightKg - prev.weightKg;
        const step = weightStep(resolveExerciseMeta(ex(id)).equipment, prev.weightKg);
        expect(inc <= Math.max(step, prev.weightKg * 0.1) + 1e-9).toBe(true);
      }
    }
  });
});

describe('прогрессия по результату', () => {
  const bench = ex('bench_press'); // 6–8
  const session = (weightKg, reps, weekNumber = 2, n = 3) => ({
    date: 'x',
    weekNumber,
    sets: Array.from({ length: n }, () => ({ weightKg, reps })),
  });

  it('верх диапазона на всех подходах → +вес, повторы с низа', () => {
    const rec = getRecommendation({ exercise: bench, sessions: [session(100, 8)], weekNumber: 2 });
    expect(rec.weightKg).toBe(102.5);
    expect(rec.reps).toBe(6);
    expect(rec.trend).toBe('up');
  });

  it('в диапазоне → тот же вес, +1 повтор', () => {
    const rec = getRecommendation({ exercise: bench, sessions: [session(100, 6)], weekNumber: 2 });
    expect(rec.weightKg).toBe(100);
    expect(rec.reps).toBe(7);
  });

  it('не все подходы на верхе → вес не растёт', () => {
    const s = { date: 'x', weekNumber: 2, sets: [{ weightKg: 100, reps: 8 }, { weightKg: 100, reps: 8 }, { weightKg: 100, reps: 6 }] };
    const rec = getRecommendation({ exercise: bench, sessions: [s], weekNumber: 3 });
    expect(rec.weightKg).toBe(100);
  });

  it('ниже диапазона → вес не растёт; сильно ниже → −1 шаг', () => {
    expect(getRecommendation({ exercise: bench, sessions: [session(100, 5)], weekNumber: 2 }).weightKg).toBe(100);
    expect(getRecommendation({ exercise: bench, sessions: [session(100, 3)], weekNumber: 2 }).weightKg).toBe(97.5);
  });

  it('если пользователь не справляется, симуляция не наращивает вес', () => {
    const log = simulate(bench, 100, { performReps: () => 6 });
    const nonDeload = log.filter((l) => l.week !== 4).map((l) => l.weightKg);
    expect(Math.max(...nonDeload)).toBe(100);
  });

  it('разгрузка: −10% и меньше подходов, ориентир — неделя до разгрузки', () => {
    const rec = getRecommendation({ exercise: bench, sessions: [session(100, 8, 3, 4)], weekNumber: 4 });
    expect(rec.weightKg).toBe(90);
    expect(rec.sets).toBe(2);
    const afterDeload = getRecommendation({
      exercise: bench,
      sessions: [session(90, 8, 4, 2), session(100, 8, 3, 4)],
      weekNumber: 1,
    });
    expect(afterDeload.weightKg).toBe(102.5);
    expect(afterDeload.sets).toBe(3);
  });

  it('разгрузка лёгких гантелей реально снижает вес', () => {
    const rec = getRecommendation({ exercise: ex('db_bench'), sessions: [session(12, 10, 3)], weekNumber: 4 });
    expect(rec.weightKg).toBeLessThan(12);
  });
});

describe('шаг веса по снаряду', () => {
  it('гантели: +1 кг до 10 кг, дальше +2 кг (без «+3.5» от округления)', () => {
    const s = (w) => [{ date: 'x', weekNumber: 2, sets: [{ weightKg: w, reps: 15 }] }]; // махи: 12–15
    expect(getRecommendation({ exercise: ex('lateral_raise'), sessions: s(8), weekNumber: 2 }).weightKg).toBe(9);
    expect(getRecommendation({ exercise: ex('db_bench'), sessions: [{ date: 'x', weekNumber: 2, sets: [{ weightKg: 24, reps: 10 }] }], weekNumber: 2 }).weightKg).toBe(26);
  });
  it('тренажёр с блинами — прибавка кратна 5 кг', () => {
    const rec = getRecommendation({ exercise: ex('leg_press'), sessions: [{ date: 'x', weekNumber: 2, sets: [{ weightKg: 150, reps: 12 }] }], weekNumber: 2 });
    // 5% от 150 = 7.5 кг → ближайшее кратное шагу 5 кг = 10 кг (6.7%, в пределах 2–10%)
    expect(rec.weightKg).toBe(160);
  });
});

describe('гравитрон: прогресс — меньше помощи', () => {
  const grav = ex('gravitron');
  it('верх диапазона → помощь уменьшается', () => {
    const rec = getRecommendation({ exercise: grav, sessions: [{ date: 'x', weekNumber: 2, sets: [{ weightKg: 30, reps: 12 }] }], weekNumber: 2 });
    expect(rec.weightKg).toBe(25);
  });
  it('за 3 цикла помощь в пике каждого цикла уменьшается', () => {
    const log = simulate(grav, 40);
    expect(peakOfCycle(log, 2, true)).toBeLessThan(peakOfCycle(log, 1, true));
    expect(peakOfCycle(log, 3, true)).toBeLessThan(peakOfCycle(log, 2, true));
  });
  it('рабочий подход — с наименьшей помощью', () => {
    expect(summarizeSession([{ weightKg: 30, reps: 10 }, { weightKg: 25, reps: 8 }], 'assisted').weightKg).toBe(25);
  });
});

describe('свой вес', () => {
  it('подтягивания без веса: верх диапазона → отягощение 2.5 кг', () => {
    const rec = getRecommendation({ exercise: ex('pullups'), sessions: [{ date: 'x', weekNumber: 2, sets: [{ weightKg: 0, reps: 10 }] }], weekNumber: 2 });
    expect(rec.weightKg).toBe(2.5);
  });
});

describe('история и переименования', () => {
  it('старое имя «Подтягивания / Гравитрон» сопоставляется с подтягиваниями', () => {
    expect(canonicalExerciseName({ name: 'Подтягивания / Гравитрон' })).toBe(canonicalExerciseName(ex('pullups')));
  });
  it('старые копии упражнений без equipment получают его из каталога', () => {
    const stale = { id: 'db_bench', name: 'Жим гантелей лёжа', baseSets: 4, reps: '6–10' };
    const meta = resolveExerciseMeta(stale);
    expect(meta.equipment).toBe('dumbbell');
    expect(meta.baseSets).toBe(4);
    expect(meta.reps).toBe('6–10');
  });
  it('новое упражнение без истории: вес не предлагается, повторы — низ диапазона', () => {
    const rec = getRecommendation({ exercise: ex('squat'), sessions: [], weekNumber: 2 });
    expect(rec.weightKg).toBeNull();
    expect(rec.reps).toBe(6);
  });
});

describe('пик не «съедает» прибавку (жим 65 кг, месяц за месяцем)', () => {
  const bench = ex('bench_press'); // 6–8, 3 подхода, на пике 4
  const s = (weekNumber, weightKg, reps, date) => ({
    date,
    weekNumber,
    sets: reps.map((r) => ({ weightKg, reps: r })),
  });

  it('4-й бонусный подход на пике не отменяет прибавку, если 3 основных на 8', () => {
    expect(summarizeSession(s(3, 65, [8, 8, 8, 6]).sets, 'barbell', 3).reps).toBe(8);
    const rec = getRecommendation({ exercise: bench, sessions: [s(3, 65, [8, 8, 8, 6], 'w3')], weekNumber: 1 });
    expect(rec.weightKg).toBe(67.5);
    expect(rec.trend).toBe('up');
  });

  it('порядок подходов не важен: 6/8/8/8 тоже план выполнен', () => {
    const rec = getRecommendation({ exercise: bench, sessions: [s(3, 65, [6, 8, 8, 8], 'w3')], weekNumber: 1 });
    expect(rec.weightKg).toBe(67.5);
  });

  it('если в основных подходах не дотянул (8/8/6) — вес держим, как и раньше', () => {
    const rec = getRecommendation({ exercise: bench, sessions: [s(3, 65, [8, 8, 6, 5], 'w3')], weekNumber: 2 });
    expect(rec.weightKg).toBe(65);
  });

  it('новый цикл берёт лучшую неделю прошлого: 8/8/8 на 2-й неделе, тяжёлый пик → 67,5', () => {
    const sessions = [
      s(4, 57.5, [8, 8], 'w4'),
      s(3, 65, [7, 7, 6, 5], 'w3'),
      s(2, 65, [8, 8, 8], 'w2'),
      s(1, 65, [7, 7, 6], 'w1'),
    ];
    const rec = getRecommendation({ exercise: bench, sessions, weekNumber: 1 });
    expect(rec.weightKg).toBe(67.5);
    expect(rec.reference.date).toBe('w2');
  });

  it('лучшая неделя ищется только в прошлом цикле, не в позапрошлом', () => {
    const sessions = [
      s(3, 60, [7, 7, 6, 6], 'c2w3'),
      s(2, 60, [7, 7, 7], 'c2w2'),
      s(1, 60, [6, 6, 6], 'c2w1'),
      s(3, 62.5, [8, 8, 8, 8], 'c1w3'), // позапрошлый цикл, без записанной разгрузки
    ];
    const rec = getRecommendation({ exercise: bench, sessions, weekNumber: 1 });
    expect(rec.reference.date).toBe('c2w2');
    expect(rec.weightKg).toBe(60);
  });

  it('внутри цикла ориентир — последняя тренировка (откат тоже виден)', () => {
    const rec = getRecommendation({
      exercise: bench,
      sessions: [s(2, 65, [3, 3, 3], 'w2'), s(1, 65, [8, 8, 8], 'w1')],
      weekNumber: 3,
    });
    expect(rec.weightKg).toBe(62.5);
  });

  it('симуляция как у пользователя: +1 повтор в неделю, на пике 4-й подход на 2 хуже → новый месяц начинается с 67,5', () => {
    const sessions = [];
    const starts = [];
    for (let c = 0; c < 3; c++) {
      for (let wk = 1; wk <= 4; wk++) {
        const rec =
          c === 0 && wk === 1
            ? { weightKg: 65, sets: 3, reps: 6 }
            : getRecommendation({ exercise: bench, sessions, weekNumber: wk });
        if (wk === 1) starts.push(rec.weightKg);
        const reps = Array.from({ length: rec.sets }, (_, i) => (wk === 3 && i === 3 ? rec.reps - 2 : rec.reps));
        sessions.unshift(s(wk, rec.weightKg, reps, `c${c}w${wk}`));
      }
    }
    // Месяц 1: 6 → 7 → 8/8/8/6 повторов на 65 кг. Раньше месяц 2 снова начинался с 65.
    expect(starts).toEqual([65, 67.5, 70]);
  });
});
