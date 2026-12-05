import { describe, expect, it } from 'vitest';
import {
  GOAL_MODES,
  applyCaloriesInput,
  buildFoodLogItem,
  calcMacros,
  dayBalance,
  groupFoodsByMeal,
  macroColor,
  productTitle,
  rescaleFoodLog,
  scalePer100g,
  sumTotals,
  switchGoalMode,
} from './nutrition';

const MEALS = [
  { id: 'breakfast', label: 'Завтрак' },
  { id: 'lunch', label: 'Обед' },
  { id: 'dinner', label: 'Ужин' },
  { id: 'snack', label: 'Перекус' },
];

const kcalFromMacros = (m) => m.proteinGoal * 4 + m.fatGoal * 9 + m.carbsGoal * 4;

describe('нормы КБЖУ', () => {
  it('доли БЖУ каждого режима в сумме дают 100%', () => {
    for (const g of GOAL_MODES) expect(g.p + g.f + g.c).toBeCloseTo(1, 10);
  });

  it.each(GOAL_MODES.map((g) => g.id))('режим %s: калории из БЖУ ≈ норме (±1%)', (mode) => {
    for (const kcal of [1500, 2200, 3100]) {
      const m = calcMacros(kcal, mode);
      expect(Math.abs(kcalFromMacros(m) - kcal) / kcal).toBeLessThan(0.01);
    }
  });

  it('поддержание 2200 ккал → 138 / 73 / 248 г', () => {
    expect(calcMacros(2200, 'maintain')).toEqual({ proteinGoal: 138, fatGoal: 73, carbsGoal: 248 });
  });

  it('калории ниже 800 или пустые не дают абсурдных норм', () => {
    expect(calcMacros(300, 'maintain')).toEqual(calcMacros(800, 'maintain'));
    expect(calcMacros('', 'maintain')).toEqual(calcMacros(2200, 'maintain'));
  });

  it('неизвестный режим считается как поддержание', () => {
    expect(calcMacros(2000, 'xxx')).toEqual(calcMacros(2000, 'maintain'));
  });
});

describe('смена режима цели', () => {
  const base = { dailyCalorieGoal: 2200, goalMode: 'maintain', ...calcMacros(2200, 'maintain') };

  it('поддержание 2200 → дефицит 1870 → набор 2530', () => {
    const d = switchGoalMode(base, 'deficit');
    expect(d.dailyCalorieGoal).toBe(1870);
    expect(d.goalMode).toBe('deficit');
    expect(switchGoalMode(d, 'surplus').dailyCalorieGoal).toBe(2530);
  });

  it('туда-обратно возвращает исходные калории', () => {
    for (const a of GOAL_MODES) {
      for (const b of GOAL_MODES) {
        const back = switchGoalMode(switchGoalMode({ ...base, goalMode: a.id }, b.id), a.id);
        expect(Math.abs(back.dailyCalorieGoal - base.dailyCalorieGoal)).toBeLessThanOrEqual(10);
      }
    }
  });

  it('БЖУ пересчитываются под новый режим', () => {
    const d = switchGoalMode(base, 'deficit');
    expect(d).toMatchObject(calcMacros(1870, 'deficit'));
  });
});

describe('ввод калорий вручную', () => {
  const base = { dailyCalorieGoal: 2200, goalMode: 'maintain', ...calcMacros(2200, 'maintain') };
  it('валидное значение пересчитывает БЖУ', () => {
    expect(applyCaloriesInput(base, '2500')).toMatchObject({ dailyCalorieGoal: 2500, ...calcMacros(2500, 'maintain') });
  });
  it('промежуточный ввод (<800) не трогает БЖУ', () => {
    const d = applyCaloriesInput(base, '25');
    expect(d.dailyCalorieGoal).toBe(25);
    expect(d.proteinGoal).toBe(base.proteinGoal);
  });
});

describe('КБЖУ по граммовке', () => {
  const chicken = { calories: 113, protein: 23.6, fat: 1.9, carbs: 0.4 };

  it('100 г = значения на 100 г', () => {
    expect(scalePer100g(chicken, 100)).toEqual({ grams: 100, calories: 113, protein: 23.6, fat: 1.9, carbs: 0.4 });
  });

  it('180 г пропорционально, калории целые, БЖУ до 0.1', () => {
    expect(scalePer100g(chicken, 180)).toEqual({ grams: 180, calories: 203, protein: 42.5, fat: 3.4, carbs: 0.7 });
  });

  it('пустая или нулевая граммовка → 100 г (как при сохранении)', () => {
    expect(scalePer100g(chicken, '').grams).toBe(100);
    expect(scalePer100g(chicken, 0).grams).toBe(100);
  });

  it('нет данных о продукте → нули, без NaN', () => {
    expect(scalePer100g(undefined, 150)).toEqual({ grams: 150, calories: 0, protein: 0, fat: 0, carbs: 0 });
  });

  it('запись дневника: бренд в названии, источник и штрихкод', () => {
    const off = { code: '460123', name: 'Творог 5%', brand: 'Простоквашино', per100g: { calories: 121, protein: 17, fat: 5, carbs: 1.8 } };
    expect(buildFoodLogItem(off, 200, 'breakfast')).toEqual({
      mealType: 'breakfast',
      name: 'Творог 5% (Простоквашино)',
      grams: 200,
      calories: 242,
      protein: 34,
      fat: 10,
      carbs: 3.6,
      source: 'openfoodfacts',
      barcode: '460123',
    });
  });

  it('служебные «бренды» локальной базы не попадают в название', () => {
    expect(productTitle({ name: 'Гречка', brand: 'База продуктов' })).toBe('Гречка');
    expect(productTitle({ name: 'Мой салат', brand: 'Моё' })).toBe('Мой салат');
    expect(buildFoodLogItem({ name: 'Гречка', brand: 'База продуктов', per100g: { calories: 110 } }, 100, 'lunch').source).toBe('manual');
  });
});

describe('правка граммовки в дневнике', () => {
  const oat = { id: 7, grams: 250, calories: 310, protein: 11, fat: 8, carbs: 48 };

  it('пересчёт пропорцией и сохранение id', () => {
    expect(rescaleFoodLog(oat, 200)).toEqual({ id: 7, grams: 200, calories: 248, protein: 8.8, fat: 6.4, carbs: 38.4 });
  });

  it('туда-обратно для обычных порций не уплывает (±1 ккал, ±0.1 г)', () => {
    const back = rescaleFoodLog({ ...oat, ...rescaleFoodLog(oat, 180) }, 250);
    expect(Math.abs(back.calories - oat.calories)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.protein - oat.protein)).toBeLessThanOrEqual(0.1);
  });
});

describe('итоги дня', () => {
  const foods = [
    { mealType: 'breakfast', calories: 310, protein: 11, fat: 8, carbs: 48 },
    { mealType: 'breakfast', calories: '107', protein: '1.3', fat: 0.4, carbs: 27 },
    { mealType: 'lunch', calories: 297, protein: 56, fat: 6.5, carbs: 0 },
    { mealType: 'brunch', calories: 100, protein: null, fat: undefined, carbs: 10 },
  ];

  it('суммы устойчивы к строкам и пустым полям', () => {
    const t = sumTotals(foods);
    expect(t.calories).toBe(814);
    expect(t.protein).toBeCloseTo(68.3, 5);
    expect(t.fat).toBeCloseTo(14.9, 5);
    expect(t.carbs).toBe(85);
    expect(sumTotals([])).toEqual({ calories: 0, protein: 0, fat: 0, carbs: 0 });
  });

  it('группировка по приёмам пищи в порядке дня; неизвестное → «Другое»; пустые скрыты', () => {
    const groups = groupFoodsByMeal(foods, MEALS);
    expect(groups.map((g) => g.label)).toEqual(['Завтрак', 'Обед', 'Другое']);
    expect(groups[0].kcal).toBe(417);
    expect(groups.reduce((a, g) => a + g.items.length, 0)).toBe(foods.length);
  });

  it('баланс: осталось / перебор / заполнение', () => {
    expect(dayBalance(934, 2200)).toEqual({ goal: 2200, remaining: 1266, isOver: false, percent: 42 });
    expect(dayBalance(2455, 2200)).toMatchObject({ remaining: -255, isOver: true, percent: 100 });
    expect(dayBalance(2200, 2200)).toMatchObject({ remaining: 0, isOver: false, percent: 100 });
    expect(dayBalance(500, 0).goal).toBe(2200);
  });
});

describe('цвет макроса (крайние точки)', () => {
  it('0 → серый и неактивный, норма → зелёный, +35% → красный', () => {
    expect(macroColor(0, 100)).toMatchObject({ active: false, rgb: [128, 134, 145] });
    expect(macroColor(100, 100).rgb).toEqual([34, 168, 97]);
    expect(macroColor(135, 100).rgb).toEqual([229, 72, 77]);
    expect(macroColor(500, 100).rgb).toEqual([229, 72, 77]);
  });
  it('нулевая норма не ломает расчёт', () => {
    expect(Number.isFinite(macroColor(50, 0).ratio)).toBe(true);
  });
});
