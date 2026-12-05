// Чистые функции расчёта питания: нормы КБЖУ, пересчёт по граммовке, итоги дня.
// Вынесены из компонентов, чтобы их можно было покрыть тестами.

import { LIMITS, clampNum } from './limits';

export const GOAL_MODES = [
  { id: 'deficit', label: 'Дефицит', factor: 0.85, p: 0.3, f: 0.25, c: 0.45 },
  { id: 'maintain', label: 'Поддержание', factor: 1.0, p: 0.25, f: 0.3, c: 0.45 },
  { id: 'surplus', label: 'Набор', factor: 1.15, p: 0.25, f: 0.25, c: 0.5 },
];

export const KCAL_PER_GRAM = { protein: 4, fat: 9, carbs: 4 };

export const MIN_CALORIES = LIMITS.dailyCalorieGoal.min;
export const MAX_CALORIES = LIMITS.dailyCalorieGoal.max;
export const DEFAULT_CALORIES = 2200;

function goalMode(id) {
  return GOAL_MODES.find((g) => g.id === id) || GOAL_MODES[1];
}

const round1 = (v) => Math.round((Number(v) || 0) * 10) / 10;

/** Граммы БЖУ из калорийности и долей режима цели. */
export function calcMacros(calories, mode) {
  const kcal = Math.max(MIN_CALORIES, Number(calories) || DEFAULT_CALORIES);
  const cfg = goalMode(mode);
  return {
    proteinGoal: Math.round((kcal * cfg.p) / KCAL_PER_GRAM.protein),
    fatGoal: Math.round((kcal * cfg.f) / KCAL_PER_GRAM.fat),
    carbsGoal: Math.round((kcal * cfg.c) / KCAL_PER_GRAM.carbs),
  };
}

/**
 * Смена режима цели: калории пересчитываются от «поддержания»
 * (текущие / коэффициент старого режима × коэффициент нового), с шагом 10 ккал.
 */
export function switchGoalMode(draft, nextMode) {
  const prev = goalMode(draft.goalMode);
  const next = goalMode(nextMode);
  const current = clampNum(draft.dailyCalorieGoal, LIMITS.dailyCalorieGoal, DEFAULT_CALORIES);
  const maintenance = current / prev.factor;
  const dailyCalorieGoal = clampNum(Math.round((maintenance * next.factor) / 10) * 10, LIMITS.dailyCalorieGoal);
  return { ...draft, goalMode: next.id, dailyCalorieGoal, ...calcMacros(dailyCalorieGoal, next.id) };
}

/** Ввод калорий вручную: при валидном значении БЖУ пересчитываются. */
export function applyCaloriesInput(draft, value) {
  const kcal = Number(value) || 0;
  // БЖУ пересчитываем только для допустимой цели: промежуточный ввод («25») и мусор («1e22») их не трогают
  if (kcal >= MIN_CALORIES && kcal <= MAX_CALORIES) {
    return { ...draft, dailyCalorieGoal: kcal, ...calcMacros(kcal, draft.goalMode) };
  }
  return { ...draft, dailyCalorieGoal: kcal };
}

/** КБЖУ для порции: калории — целые, БЖУ — до 0.1 г. */
export function scalePer100g(per100g, grams) {
  const g = Math.max(1, Number(grams) || 100);
  const k = g / 100;
  return {
    grams: g,
    calories: Math.round((Number(per100g?.calories) || 0) * k),
    protein: round1((Number(per100g?.protein) || 0) * k),
    fat: round1((Number(per100g?.fat) || 0) * k),
    carbs: round1((Number(per100g?.carbs) || 0) * k),
  };
}

/** Название с брендом, кроме служебных «брендов» локальной базы. */
export function productTitle(p) {
  return p.brand && p.brand !== 'База продуктов' && p.brand !== 'Моё'
    ? `${p.name} (${p.brand})`
    : p.name;
}

/** Запись дневника из продукта (поиск / штрихкод). */
export function buildFoodLogItem(product, grams, mealType) {
  return {
    mealType,
    name: productTitle(product),
    ...scalePer100g(product.per100g, grams),
    source: product.code ? 'openfoodfacts' : 'manual',
    barcode: product.code || null,
  };
}

/** Новая граммовка для записи дневника — пропорцией от текущих значений. */
export function rescaleFoodLog(item, newGrams) {
  const g = clampNum(newGrams, LIMITS.grams, 1);
  const ratio = g / Math.max(1, Number(item.grams) || 100);
  return {
    id: item.id,
    grams: g,
    calories: Math.round((Number(item.calories) || 0) * ratio),
    protein: round1((Number(item.protein) || 0) * ratio),
    fat: round1((Number(item.fat) || 0) * ratio),
    carbs: round1((Number(item.carbs) || 0) * ratio),
  };
}

export function sumTotals(foods) {
  return (foods || []).reduce(
    (acc, f) => ({
      calories: acc.calories + (Number(f.calories) || 0),
      protein: acc.protein + (Number(f.protein) || 0),
      fat: acc.fat + (Number(f.fat) || 0),
      carbs: acc.carbs + (Number(f.carbs) || 0),
    }),
    { calories: 0, protein: 0, fat: 0, carbs: 0 }
  );
}

/** Группы по приёмам пищи в заданном порядке; неизвестные типы — в «Другое». Пустые не возвращаются. */
export function groupFoodsByMeal(foods, meals) {
  const known = new Set(meals.map((m) => m.id));
  const groups = [...meals, { id: '__other', label: 'Другое', other: true }];
  return groups
    .map((m) => {
      const items = (foods || []).filter((f) => (m.other ? !known.has(f.mealType) : f.mealType === m.id));
      const { other, ...meta } = m;
      return { ...meta, items, kcal: sumTotals(items).calories };
    })
    .filter((g) => g.items.length > 0);
}

/** Баланс дня: сколько осталось / перебор и заполнение прогресс-бара. */
export function dayBalance(eatenKcal, goalKcal) {
  const goal = Number(goalKcal) > 0 ? Number(goalKcal) : DEFAULT_CALORIES;
  const remaining = Math.round(goal - (Number(eatenKcal) || 0));
  return {
    goal,
    remaining,
    isOver: remaining < 0,
    percent: Math.max(0, Math.min(100, Math.round(((Number(eatenKcal) || 0) / goal) * 100))),
  };
}

function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}

/** Цвет макроса: серый (0) → зелёный (норма) → красный (+35% и больше). */
export function macroColor(current, goal) {
  const ratio = Math.max(0, (Number(current) || 0) / Math.max(1, Number(goal) || 1));
  let rgb;
  if (ratio <= 1) {
    const t = Math.pow(ratio, 0.85);
    rgb = [lerp(128, 34, t), lerp(134, 168, t), lerp(145, 97, t)];
  } else {
    const t = Math.min(1, (ratio - 1) / 0.35);
    rgb = [lerp(34, 229, t), lerp(168, 72, t), lerp(97, 77, t)];
  }
  return { ratio, rgb, active: ratio > 0.1 };
}
