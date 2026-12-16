import { localDateStr } from '../lib/date';
import { t, getLang, locale, translationsOf } from '../i18n';

export const SCIENTIFIC_SOURCES = [
  {
    title: 'ACSM (2009) — Прогрессия нагрузки 2–10%',
    detail:
      'Для крупных базовых упражнений на низ тела оптимален шаг +5–10% (+2.5–5 кг), для верха тела — +2–5% (+1.25–2.5 кг) при выполнении целевых повторений с запасом.',
  },
  {
    title: 'Plotkin et al. (2022) — Двойная прогрессия',
    detail:
      'В изолирующих и лёгких упражнениях рост повторений (+1–2 повт. до верхней границы диапазона) даёт такую же гипертрофию, как и добавление веса, без перегрузки суставов.',
  },
  {
    title: 'Bosquet et al. (2007); Bell et al. (2023/2024) — Deload',
    detail:
      'Плановая разгрузочная неделя (снижение объёма на ~45% и веса на 10%) снимает накопленную усталость, сохраняя силу и вызывая суперкомпенсацию.',
  },
  {
    title: 'Schoenfeld et al. (2016/2017) — Объём и частота',
    detail:
      '10–20 рабочих подходов на мышечную группу в неделю при тренировке мышцы 2 раза в неделю.',
  },
];

export const MESOCYCLE_WEEKS = [
  {
    week: 1,
    title: 'Неделя 1 · База',
    badge: 'Умеренная',
    kind: 'base',
    rir: 3,
    description: 'Продолжаем с уровня до разгрузки. Запас 3 повторения до отказа (RIR 3).',
  },
  {
    week: 2,
    title: 'Неделя 2 · Прогрессия',
    badge: 'Прогрессия +',
    kind: 'progress',
    rir: 2,
    description: 'Двойная прогрессия: +1 повтор до верха диапазона, затем +вес (RIR 2).',
  },
  {
    week: 3,
    title: 'Неделя 3 · Пик',
    badge: 'Тяжёлая',
    kind: 'heavy',
    rir: 1,
    description: 'Пиковый стимул: +1 подход в базовых упражнениях, работа ближе к отказу (RIR 1).',
  },
  {
    week: 4,
    title: 'Неделя 4 · Deload',
    badge: 'Лёгкая / Deload',
    kind: 'deload',
    rir: 4,
    description: 'Подходов ~вдвое меньше, вес −10%, RIR 4. Следующий цикл продолжит с уровня до разгрузки.',
  },
];

// Каталог упражнений.
// equipment определяет шаг веса:
//   barbell — штанга (2.5 кг), dumbbell — гантели (1 кг до 10 кг, дальше 2 кг),
//   stack — блок/тренажёр с плитками (2.5 кг), plate — тренажёр с блинами (5 кг),
//   bodyweight — свой вес (+ отягощение 2.5 кг), assisted — гравитрон (вес = помощь, прогресс = меньше помощи)
export const EXERCISE_CATALOG = [
  // Грудь (Push / Upper)
  { id: 'bench_press', name: 'Жим штанги лёжа', muscle: 'Грудь', baseSets: 3, reps: '6–8', compound: true, progressionType: 'upper_compound', equipment: 'barbell', tags: ['upper', 'push', 'full_body'] },
  { id: 'db_bench', name: 'Жим гантелей лёжа', muscle: 'Грудь', baseSets: 3, reps: '8–10', compound: true, progressionType: 'upper_compound', equipment: 'dumbbell', tags: ['upper', 'push', 'full_body'] },
  { id: 'incline_db', name: 'Жим гантелей на наклонной', muscle: 'Грудь', baseSets: 3, reps: '8–12', compound: true, progressionType: 'upper_compound', equipment: 'dumbbell', tags: ['upper', 'push', 'full_body'] },
  { id: 'dips', name: 'Отжимания на брусьях', muscle: 'Грудь', baseSets: 3, reps: '8–12', compound: true, progressionType: 'upper_compound', equipment: 'bodyweight', tags: ['upper', 'push'] },
  { id: 'pec_deck', name: 'Сведение рук в тренажёре (Бабочка)', muscle: 'Грудь', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', equipment: 'stack', tags: ['upper', 'push'] },

  // Спина (Pull / Upper)
  { id: 'pullups', name: 'Подтягивания', aliases: ['Подтягивания / Гравитрон'], muscle: 'Спина', baseSets: 3, reps: '6–10', compound: true, progressionType: 'upper_compound', equipment: 'bodyweight', tags: ['upper', 'pull', 'full_body'] },
  { id: 'gravitron', name: 'Подтягивания в гравитроне', muscle: 'Спина', baseSets: 3, reps: '8–12', compound: true, progressionType: 'upper_compound', equipment: 'assisted', tags: ['upper', 'pull', 'full_body'] },
  { id: 'barbell_row', name: 'Тяга штанги в наклоне', muscle: 'Спина', baseSets: 3, reps: '6–10', compound: true, progressionType: 'upper_compound', equipment: 'barbell', tags: ['upper', 'pull', 'full_body'] },
  { id: 'lat_pulldown', name: 'Тяга верхнего блока', muscle: 'Спина', baseSets: 3, reps: '10–12', compound: true, progressionType: 'upper_compound', equipment: 'stack', tags: ['upper', 'pull', 'full_body'] },
  { id: 'cable_row', name: 'Тяга горизонтального блока', muscle: 'Спина', baseSets: 3, reps: '10–12', compound: true, progressionType: 'upper_compound', equipment: 'stack', tags: ['upper', 'pull', 'full_body'] },
  { id: 'db_row', name: 'Тяга гантели одной рукой', muscle: 'Спина', baseSets: 3, reps: '8–12', compound: true, progressionType: 'upper_compound', equipment: 'dumbbell', tags: ['upper', 'pull', 'full_body'] },

  // Плечи
  { id: 'ohp', name: 'Армейский жим / Жим сидя', muscle: 'Плечи', baseSets: 3, reps: '8–10', compound: true, progressionType: 'upper_compound', equipment: 'barbell', tags: ['upper', 'push', 'full_body'] },
  { id: 'lateral_raise', name: 'Махи гантелями в стороны', muscle: 'Плечи', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', equipment: 'dumbbell', tags: ['upper', 'push', 'full_body'] },
  { id: 'face_pull', name: 'Тяга к лицу (задняя дельта)', muscle: 'Плечи', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', equipment: 'stack', tags: ['upper', 'pull'] },

  // Руки
  { id: 'bicep_curl', name: 'Сгибание рук с гантелями', muscle: 'Руки', baseSets: 3, reps: '10–12', compound: false, progressionType: 'isolation', equipment: 'dumbbell', tags: ['upper', 'pull', 'full_body'] },
  { id: 'barbell_curl', name: 'Сгибание рук со штангой', muscle: 'Руки', baseSets: 3, reps: '8–12', compound: false, progressionType: 'isolation', equipment: 'barbell', tags: ['upper', 'pull'] },
  { id: 'hammer_curl', name: 'Молотки', muscle: 'Руки', baseSets: 3, reps: '10–12', compound: false, progressionType: 'isolation', equipment: 'dumbbell', tags: ['upper', 'pull'] },
  { id: 'tricep_push', name: 'Разгибание рук на блоке', muscle: 'Руки', baseSets: 3, reps: '10–15', compound: false, progressionType: 'isolation', equipment: 'stack', tags: ['upper', 'push', 'full_body'] },
  { id: 'tricep_db', name: 'Разгибание руки с гантелью', muscle: 'Руки', baseSets: 3, reps: '10–12', compound: false, progressionType: 'isolation', equipment: 'dumbbell', tags: ['upper', 'push'] },
  { id: 'french_press', name: 'Французский жим', muscle: 'Руки', baseSets: 3, reps: '10–12', compound: false, progressionType: 'isolation', equipment: 'barbell', tags: ['upper', 'push'] },

  // Ноги (Lower / Legs)
  { id: 'squat', name: 'Приседания со штангой', muscle: 'Ноги', baseSets: 3, reps: '6–8', compound: true, progressionType: 'lower_compound', equipment: 'barbell', tags: ['lower', 'legs', 'full_body'] },
  { id: 'rdl', name: 'Румынская тяга', muscle: 'Ноги', baseSets: 3, reps: '8–10', compound: true, progressionType: 'lower_compound', equipment: 'barbell', tags: ['lower', 'legs', 'full_body'] },
  { id: 'leg_press', name: 'Жим ногами', muscle: 'Ноги', baseSets: 3, reps: '10–12', compound: true, progressionType: 'lower_compound', equipment: 'plate', tags: ['lower', 'legs', 'full_body'] },
  { id: 'hip_thrust', name: 'Ягодичный мост со штангой', muscle: 'Ноги', baseSets: 3, reps: '8–12', compound: true, progressionType: 'lower_compound', equipment: 'barbell', tags: ['lower', 'legs'] },
  { id: 'bulgarian', name: 'Болгарские выпады', muscle: 'Ноги', baseSets: 3, reps: '8–12', compound: true, progressionType: 'lower_compound', equipment: 'dumbbell', tags: ['lower', 'legs'] },
  { id: 'leg_ext', name: 'Разгибание ног в тренажёре', muscle: 'Ноги', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', equipment: 'stack', tags: ['lower', 'legs'] },
  { id: 'leg_curl', name: 'Сгибание ног в тренажёре', muscle: 'Ноги', baseSets: 3, reps: '10–15', compound: false, progressionType: 'isolation', equipment: 'stack', tags: ['lower', 'legs'] },
  { id: 'calf_raise', name: 'Подъём на носки (икры)', muscle: 'Ноги', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', equipment: 'stack', tags: ['lower', 'legs', 'full_body'] },

  // Пресс
  { id: 'plank_abs', name: 'Скручивания / Пресс', muscle: 'Пресс', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', equipment: 'bodyweight', tags: ['lower', 'legs', 'full_body'] },
];

const byId = (id) => EXERCISE_CATALOG.find((e) => e.id === id);

const normName = (s) => String(s || '').trim().toLowerCase();

/** Найти упражнение каталога по id, имени или старому имени (alias). */
export function findCatalogExercise(ex) {
  if (!ex) return null;
  const direct = ex.id ? byId(ex.id) : null;
  if (direct) return direct;
  const n = normName(ex.name);
  if (!n) return null;
  return (
    EXERCISE_CATALOG.find(
      (c) =>
        normName(c.name) === n ||
        (c.aliases || []).some((a) => normName(a) === n) ||
        translationsOf(c.name).some((a) => normName(a) === n)
    ) || null
  );
}

/** Название упражнения на языке интерфейса (каталог переводится, своё — как записано). */
export function exerciseLabel(ex) {
  if (!ex) return '';
  const cat = findCatalogExercise(ex);
  return t(cat ? cat.name : ex.name || 'Упражнение');
}

/** Каноническое имя для сравнения истории (учитывает переименования). */
export function canonicalExerciseName(ex) {
  const cat = findCatalogExercise(ex);
  return normName(cat ? cat.name : ex?.name);
}

/**
 * Полные параметры упражнения: каталог + пользовательские правки программы
 * (подходы, диапазон повторов). Сохранённые старые копии без equipment
 * подтягивают его из каталога.
 */
export function resolveExerciseMeta(ex) {
  const cat = findCatalogExercise(ex);
  return {
    ...(cat || {}),
    ...(ex || {}),
    name: ex?.name || cat?.name || 'Упражнение',
    equipment: ex?.equipment || cat?.equipment || 'generic',
    progressionType: cat?.progressionType || ex?.progressionType || 'generic',
    compound: cat ? Boolean(cat.compound) : Boolean(ex?.compound),
    reps: ex?.reps || cat?.reps || '8–12',
    baseSets: Number(ex?.baseSets) || cat?.baseSets || 3,
  };
}

export const WORKOUT_PRESETS = [
  {
    id: 'upper_lower',
    name: 'Upper / Lower (4 дня)',
    subtitle: 'Оптимально 2× в неделю на каждую группу мышц',
    days: [
      {
        key: 'upper_a',
        title: 'Пн · Верх A (Сила)',
        weekday: 0,
        tag: 'upper',
        exercises: ['bench_press', 'barbell_row', 'ohp', 'lat_pulldown', 'lateral_raise'].map(byId),
      },
      {
        key: 'lower_a',
        title: 'Вт · Низ A (Квадрицепс)',
        weekday: 1,
        tag: 'lower',
        exercises: ['squat', 'rdl', 'leg_press', 'calf_raise'].map(byId),
      },
      {
        key: 'upper_b',
        title: 'Чт · Верх B (Гипертрофия)',
        weekday: 3,
        tag: 'upper',
        exercises: ['incline_db', 'pullups', 'cable_row', 'bicep_curl', 'tricep_push'].map(byId),
      },
      {
        key: 'lower_b',
        title: 'Пт · Низ B (Задняя цепь)',
        weekday: 4,
        tag: 'lower',
        exercises: ['hip_thrust', 'bulgarian', 'leg_curl', 'plank_abs'].map(byId),
      },
    ],
  },
  {
    id: 'ppl',
    name: 'Push / Pull / Legs (3–6 дней)',
    subtitle: 'Классический сплит по биомеханическим паттернам',
    days: [
      {
        key: 'push',
        title: 'Пн · Push (Жимовые)',
        weekday: 0,
        tag: 'push',
        exercises: ['bench_press', 'incline_db', 'ohp', 'lateral_raise', 'tricep_push'].map(byId),
      },
      {
        key: 'pull',
        title: 'Ср · Pull (Тяговые)',
        weekday: 2,
        tag: 'pull',
        exercises: ['pullups', 'barbell_row', 'face_pull', 'bicep_curl'].map(byId),
      },
      {
        key: 'legs',
        title: 'Пт · Legs (Ноги)',
        weekday: 4,
        tag: 'legs',
        exercises: ['squat', 'rdl', 'leg_press', 'leg_curl', 'calf_raise'].map(byId),
      },
    ],
  },
  {
    id: 'full_body',
    name: 'Full Body (3 дня)',
    subtitle: 'Высокая частота стимула (3× в неделю) при коротких сессиях',
    days: [
      {
        key: 'fb_a',
        title: 'Пн · Full Body A',
        weekday: 0,
        tag: 'full_body',
        exercises: ['squat', 'bench_press', 'cable_row', 'lateral_raise'].map(byId),
      },
      {
        key: 'fb_b',
        title: 'Ср · Full Body B',
        weekday: 2,
        tag: 'full_body',
        exercises: ['rdl', 'ohp', 'pullups', 'bicep_curl'].map(byId),
      },
      {
        key: 'fb_c',
        title: 'Пт · Full Body C',
        weekday: 4,
        tag: 'full_body',
        exercises: ['leg_press', 'incline_db', 'db_row', 'calf_raise'].map(byId),
      },
    ],
  },
];

/* =========================================================================
   Прогрессия
   ========================================================================= */

const DELOAD_WEEK = 4;

/**
 * Подходы по неделе мезоцикла. База — подходы из программы (baseSets),
 * а НЕ прошлой тренировки: иначе после разгрузки объём «залипает» на 2 подходах.
 *   неделя 1–2: база · неделя 3: +1 в базовых · неделя 4: ~55% (разгрузка)
 */
export function getTargetSets(exercise, weekNumber) {
  const meta = resolveExerciseMeta(exercise);
  const base = Math.max(1, Number(meta.baseSets) || 3);
  if (weekNumber === DELOAD_WEEK) return Math.max(1, Math.round(base * 0.55));
  if (weekNumber === 3 && meta.compound) return base + 1;
  return base;
}

/** «6–8» → [6, 8]; «10» → [10, 10]; пусто → [8, 12] */
export function parseRepRange(reps) {
  const nums = (String(reps ?? '').match(/\d+/g) || []).map(Number).filter((n) => n > 0);
  if (nums.length >= 2) return [Math.min(nums[0], nums[1]), Math.max(nums[0], nums[1])];
  if (nums.length === 1) return [nums[0], nums[0]];
  return [8, 12];
}

const round2 = (v) => Math.round(v * 100) / 100;
const roundTo = (v, step) => round2(Math.round(v / step) * step);
export const fmtKg = (v) => String(round2(Number(v) || 0)).replace('.', ',');

/** Минимальный шаг веса для снаряда */
export function weightStep(equipment, weightKg = 0) {
  switch (equipment) {
    case 'dumbbell':
      return weightKg < 10 ? 1 : 2;
    case 'plate':
    case 'assisted':
      return 5;
    default:
      return 2.5; // barbell, stack, bodyweight (отягощение), generic
  }
}

/** Прибавка веса при выполнении верха диапазона (ACSM 2009: 2–10%). */
function weightIncrement(meta, w, step) {
  const pct =
    meta.progressionType === 'lower_compound'
      ? 0.05
      : meta.progressionType === 'upper_compound'
      ? 0.025
      : 0;
  return Math.max(step, roundTo(w * pct, step));
}

/**
 * Сводка одной тренировки упражнения: рабочий (максимальный) вес и минимальные
 * повторы среди подходов с этим весом — «все рабочие подходы сделаны на N».
 * Для гравитрона «рабочий» — подход с наименьшей помощью.
 *
 * countSets — сколько подходов учитывать (план без бонусных). Берутся лучшие
 * countSets подходов с рабочим весом: дополнительный 4-й подход пиковой недели,
 * сделанный «на усталости», не отменяет прибавку, если план выполнен.
 */
export function summarizeSession(sets, equipment, countSets = Infinity) {
  const valid = (sets || [])
    .map((s) => ({ weightKg: Number(s.weightKg) || 0, reps: Number(s.reps) || 0 }))
    .filter((s) => s.reps > 0);
  if (!valid.length) return null;
  const weights = valid.map((s) => s.weightKg);
  const top = equipment === 'assisted' ? Math.min(...weights) : Math.max(...weights);
  const counted = valid
    .filter((s) => s.weightKg === top)
    .map((s) => s.reps)
    .sort((a, b) => b - a)
    .slice(0, Math.max(1, countSets));
  return {
    weightKg: top,
    reps: Math.min(...counted),
    setsCount: valid.length,
  };
}

/**
 * Рекомендация на следующую тренировку (двойная прогрессия по результату).
 *
 * sessions — прошлые тренировки этого упражнения, от новых к старым:
 *   [{ date, weekNumber, sets: [{ weightKg, reps }] }]
 *
 * Правила:
 * - Ориентир — последняя тренировка НЕ разгрузочной недели. Поэтому новый цикл
 *   продолжает с уровня до разгрузки, а не с облегчённого веса.
 * - Все рабочие подходы на верхе диапазона повторов → +вес (шаг снаряда / % для базы),
 *   повторы с низа диапазона.
 * - В диапазоне → тот же вес, +1 повтор.
 * - Ниже диапазона → тот же вес (добрать); сильно ниже (на 3+) → −1 шаг.
 * - Разгрузка → −10% веса (минимум 1 шаг), подходы ~вдвое меньше.
 * - Гравитрон (assisted) — всё наоборот: прогресс = меньше помощи.
 */
/** a лучше b: больше вес (у гравитрона — меньше помощь), при равном весе — больше повторов */
function isBetterSummary(a, b, assisted) {
  if (!b) return true;
  if (a.weightKg !== b.weightKg) return assisted ? a.weightKg < b.weightKg : a.weightKg > b.weightKg;
  return a.reps > b.reps;
}

/**
 * Ориентир для рекомендации. Обычно — последняя тренировка не на разгрузке.
 * В первую неделю нового цикла — лучшая неделя прошлого цикла: если план
 * выполнен на 2-й неделе, а пик дался тяжелее, прибавка не теряется.
 */
function pickReference(sessions, meta, weekNumber) {
  const assisted = meta.equipment === 'assisted';
  const planSets = Math.max(1, Number(meta.baseSets) || 3);
  const summarize = (sess) => summarizeSession(sess.sets, meta.equipment, planSets);

  let i = sessions.findIndex((x) => x.weekNumber !== DELOAD_WEEK);
  if (i < 0) {
    const last = sessions[0];
    return last ? { ref: last, sum: summarize(last) } : { ref: null, sum: null };
  }
  let ref = sessions[i];
  let sum = summarize(ref);
  if (weekNumber !== 1 || !Number.isFinite(ref.weekNumber)) return { ref, sum };

  // Идём назад по неделям прошлого цикла (3 → 2 → 1), до разгрузки или начала цикла
  let prevWeek = ref.weekNumber;
  for (i += 1; i < sessions.length; i += 1) {
    const x = sessions[i];
    if (x.weekNumber === DELOAD_WEEK || !(x.weekNumber <= prevWeek)) break;
    prevWeek = x.weekNumber;
    const xs = summarize(x);
    if (xs && isBetterSummary(xs, sum, assisted)) {
      ref = x;
      sum = xs;
    }
  }
  return { ref, sum };
}

export function getRecommendation({ exercise, sessions = [], weekNumber }) {
  const meta = resolveExerciseMeta(exercise);
  const [lo, hi] = parseRepRange(meta.reps);
  const sets = getTargetSets(meta, weekNumber);
  const assisted = meta.equipment === 'assisted';
  const isDeload = weekNumber === DELOAD_WEEK;

  const { ref, sum } = pickReference(sessions, meta, weekNumber);

  if (!sum) {
    return {
      weightKg: null,
      reps: lo,
      sets,
      repRange: [lo, hi],
      trend: 'new',
      hint: t('Подберите вес на {lo}–{hi} повт. с запасом 2–3 повтора', { lo, hi }),
    };
  }

  const w = sum.weightKg;
  const r = sum.reps;
  const step = weightStep(meta.equipment, w);
  const base = { sets, repRange: [lo, hi], reference: { ...sum, date: ref.date } };

  if (isDeload) {
    if (assisted) {
      return { ...base, weightKg: round2(w + step), reps: Math.min(r, hi), trend: 'deload', hint: t('Разгрузка: помощь +{kg} кг, подходов меньше', { kg: fmtKg(step) }) };
    }
    if (w <= 0) {
      return { ...base, weightKg: 0, reps: Math.max(lo, Math.min(r, hi) - 2), trend: 'deload', hint: t('Разгрузка: меньше подходов и повторов, без отказа') };
    }
    const drop = Math.max(step, roundTo(w * 0.1, step));
    const next = w - drop > 0 ? round2(w - drop) : w;
    return { ...base, weightKg: next, reps: Math.max(lo, Math.min(r, hi)), trend: 'deload', hint: t('Разгрузка: −{kg} кг и меньше подходов', { kg: fmtKg(w - next) }) };
  }

  // Верх диапазона взят на всех рабочих подходах → усложняем
  if (r >= hi) {
    if (assisted) {
      const next = Math.max(0, round2(w - step));
      return {
        ...base,
        weightKg: next,
        reps: lo,
        trend: 'up',
        hint: next === 0 ? t('{hi} повт. взято — пробуйте без помощи', { hi }) : t('{hi} повт. взято → помощь −{kg} кг', { hi, kg: fmtKg(step) }),
      };
    }
    const inc = weightIncrement(meta, w, step);
    return {
      ...base,
      weightKg: round2(w + inc),
      reps: lo,
      trend: 'up',
      hint: w <= 0 ? t('{hi} повт. взято → добавьте отягощение {kg} кг', { hi, kg: fmtKg(inc) }) : t('{hi} повт. взято → +{kg} кг, начните с {lo} повт.', { hi, lo, kg: fmtKg(inc) }),
    };
  }

  // В диапазоне → тот же вес, +1 повтор
  if (r >= lo) {
    const target = Math.min(hi, r + 1);
    return { ...base, weightKg: w, reps: target, trend: 'reps', hint: t('Тот же вес, цель {target} повт. · на {hi} — прибавка веса', { target, hi }) };
  }

  // Сильно ниже диапазона → облегчаем на шаг
  if (r <= lo - 3) {
    if (assisted) {
      return { ...base, weightKg: round2(w + step), reps: lo, trend: 'down', hint: t('Было {r} из {lo} повт. → помощь +{kg} кг', { r, lo, kg: fmtKg(step) }) };
    }
    if (w > step) {
      return { ...base, weightKg: round2(w - step), reps: lo, trend: 'down', hint: t('Было {r} из {lo} повт. → вес −{kg} кг', { r, lo, kg: fmtKg(step) }) };
    }
  }

  return { ...base, weightKg: w, reps: lo, trend: 'hold', hint: t('Тот же вес, добейте {lo} повт. во всех подходах', { lo }) };
}

/** Номер недели мезоцикла (1–4) для произвольной даты тренировки */
export function getWeekNumberForDate(cycleStartDate, dateStr) {
  return getMesocycleForWeek(cycleStartDate, getMondayStr(`${dateStr}T12:00:00`)).weekNumber;
}

export const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function getMondayStr(dateInput = new Date()) {
  const d = new Date(dateInput);
  d.setHours(12, 0, 0, 0);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return localDateStr(d);
}

export function getWeekDays(weekOffset = 0) {
  const mondayStr = getMondayStr(new Date());
  const monday = new Date(`${mondayStr}T12:00:00`);
  monday.setDate(monday.getDate() + weekOffset * 7);

  return WEEKDAY_SHORT.map((label, idx) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + idx);
    return {
      weekday: idx,
      label: t(label),
      dayNum: cur.getDate(),
      dateStr: localDateStr(cur),
    };
  });
}

export function getMesocycleForWeek(cycleStartDate, targetMondayStr) {
  const startMon = getMondayStr(cycleStartDate ? `${cycleStartDate}T12:00:00` : new Date());
  const d1 = new Date(`${startMon}T12:00:00`);
  const d2 = new Date(`${targetMondayStr}T12:00:00`);
  const diffWeeks = Math.round((d2 - d1) / (7 * 24 * 60 * 60 * 1000));
  if (diffWeeks < 0) {
    return { cycleNumber: 1, weekNumber: 1 };
  }
  const cycleNumber = Math.floor(diffWeeks / 4) + 1;
  const weekNumber = (diffWeeks % 4) + 1;
  return { cycleNumber, weekNumber };
}

const MONTHS_SHORT = ['ЯНВ.', 'ФЕВ.', 'МАРТ', 'АПР.', 'МАЙ', 'ИЮНЬ', 'ИЮЛЬ', 'АВГ.', 'СЕНТ.', 'ОКТ.', 'НОЯБ.', 'ДЕК.'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS_FULL = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

export function formatWeekRange(weekDays) {
  if (!weekDays?.length) return '';
  const first = new Date(`${weekDays[0].dateStr}T12:00:00`);
  const last = new Date(`${weekDays[weekDays.length - 1].dateStr}T12:00:00`);
  if (getLang() !== 'ru') {
    const f = (d) => d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
    return `${f(first)} – ${f(last)}`;
  }
  return `${first.getDate()} ${MONTHS_SHORT[first.getMonth()]} – ${last.getDate()} ${MONTHS_SHORT[last.getMonth()]}`;
}

export function formatFullDateRu(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  if (getLang() !== 'ru') {
    const s = d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  return `${WEEKDAYS_FULL[d.getDay()]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}
