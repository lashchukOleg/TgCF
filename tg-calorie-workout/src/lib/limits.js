import { t } from '../i18n';
/**
 * Допустимые диапазоны для всего, что пользователь вводит руками.
 * Границы — физиологические / физические, с запасом:
 *  - цель по калориям: 800 (ниже — небезопасно) … 6000 (профессиональные спортсмены);
 *  - на 100 г продукта не может быть больше 900 ккал (чистый жир) и 100 г БЖУ в сумме;
 *  - порция до 5 кг, штанга до 500 кг, до 100 повторений в подходе.
 */
export const LIMITS = {
  dailyCalorieGoal: { label: 'Калории', min: 800, max: 6000, unit: 'ккал' },
  proteinGoal: { label: 'Белки', min: 20, max: 400, unit: 'г' },
  fatGoal: { label: 'Жиры', min: 15, max: 300, unit: 'г' },
  carbsGoal: { label: 'Углеводы', min: 20, max: 1000, unit: 'г' },

  grams: { label: 'Граммовка', min: 1, max: 5000, unit: 'г' },
  kcalPer100: { label: 'Ккал на 100 г', min: 0, max: 900, unit: 'ккал' },
  macroPer100: { label: 'БЖУ на 100 г', min: 0, max: 100, unit: 'г' },

  weightKg: { label: 'Вес', min: 0, max: 500, unit: 'кг' },
  reps: { label: 'Повторения', min: 0, max: 100, unit: '' },
  baseSets: { label: 'Подходы', min: 1, max: 10, unit: '' },
};

/** Порция в дневнике: не больше 5 кг продукта с 900 ккал / 100 г */
const ITEM_MAX = { calories: 45000, macro: 5000 };

export const GOAL_FIELDS = ['dailyCalorieGoal', 'proteinGoal', 'fatGoal', 'carbsGoal'];

/** '12,5' → 12.5; пусто/мусор → NaN */
export function parseNum(value) {
  if (typeof value === 'number') return value;
  const s = String(value ?? '').trim().replace(',', '.');
  return s === '' ? NaN : Number(s);
}

const fmt = (n) => String(n).replace('.', ',');

export function rangeText(limit) {
  return t('от {v0} до {v1}{v2}', { v0: fmt(limit.min), v1: fmt(limit.max), v2: limit.unit ? ` ${t(limit.unit)}` : '' });
}

/**
 * Проверка одного значения. Возвращает текст ошибки или null.
 * Ловит и «1e22», и «Infinity», и отрицательные числа.
 */
export function checkRange(value, limit, { label = t(limit.label), required = true } = {}) {
  const n = parseNum(value);
  if (Number.isNaN(n)) return required ? t('{label}: введите число', { label }) : null;
  if (!Number.isFinite(n) || n < limit.min || n > limit.max) {
    return `${label}: ${rangeText(limit)}`;
  }
  return null;
}

/** Приводит число к диапазону; не-число → fallback */
export function clampNum(value, limit, fallback = limit.min) {
  const n = parseNum(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(limit.max, Math.max(limit.min, n));
}

/** Ошибки целей КБЖУ по полям: { dailyCalorieGoal: '…' } */
export function validateGoals(draft) {
  const errors = {};
  for (const key of GOAL_FIELDS) {
    const err = checkRange(draft?.[key], LIMITS[key]);
    if (err) errors[key] = err;
  }
  return errors;
}

/** Ручной продукт на 100 г: ккал ≤ 900, каждый из БЖУ ≤ 100 и в сумме ≤ 100 г */
export function validatePer100(values) {
  const errors = {};
  const kcalErr = checkRange(values.calories, LIMITS.kcalPer100);
  if (kcalErr) errors.calories = kcalErr;
  const names = { protein: t('Белки'), fat: t('Жиры'), carbs: t('Углеводы') };
  let sum = 0;
  for (const key of ['protein', 'fat', 'carbs']) {
    const err = checkRange(values[key], LIMITS.macroPer100, { label: t('{v0} на 100 г', { v0: names[key] }), required: false });
    if (err) errors[key] = err;
    else sum += parseNum(values[key]) || 0;
  }
  if (!errors.protein && !errors.fat && !errors.carbs && sum > 100) {
    errors.carbs = t('Белки + жиры + углеводы не могут быть больше 100 г на 100 г продукта (сейчас {v0} г)', { v0: Math.round(sum) });
  }
  return errors;
}

/** Подходы тренировки: первая найденная ошибка или null */
export function validateSets(exercises) {
  for (const ex of exercises || []) {
    for (let i = 0; i < (ex.sets || []).length; i += 1) {
      const s = ex.sets[i];
      const where = t('{v0}, подход {v1}', { v0: ex.name || t('Упражнение'), v1: i + 1 });
      const wErr = checkRange(s.weightKg, LIMITS.weightKg, { label: t('{where}: вес', { where }), required: false });
      if (wErr) return wErr;
      const rErr = checkRange(s.reps, LIMITS.reps, { label: t('{where}: повторения', { where }), required: false });
      if (rErr) return rErr;
    }
  }
  return null;
}

/** Защита хранилища: цели вне диапазона (в т.ч. уже сохранённые раньше) подрезаются */
export function sanitizeGoals(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  const out = { ...profile };
  for (const key of GOAL_FIELDS) {
    if (key in out) out[key] = Math.round(clampNum(out[key], LIMITS[key], LIMITS[key].min));
  }
  return out;
}

const cap = (v, max, digits = 1) => {
  const n = parseNum(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const k = 10 ** digits;
  return Math.round(Math.min(max, n) * k) / k;
};

/** Защита хранилища: запись дневника с «бесконечными» числами подрезается */
export function sanitizeFoodItem(item) {
  if (!item || typeof item !== 'object') return item;
  return {
    ...item,
    grams: Math.round(clampNum(item.grams, LIMITS.grams, 100)),
    calories: cap(item.calories, ITEM_MAX.calories, 0),
    protein: cap(item.protein, ITEM_MAX.macro),
    fat: cap(item.fat, ITEM_MAX.macro),
    carbs: cap(item.carbs, ITEM_MAX.macro),
  };
}
