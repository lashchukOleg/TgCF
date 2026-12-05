import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  checkRange,
  clampNum,
  sanitizeFoodItem,
  sanitizeGoals,
  validateGoals,
  validatePer100,
  validateSets,
} from './limits';
import { applyCaloriesInput, calcMacros, rescaleFoodLog, switchGoalMode } from './nutrition';
import { sanitizeAiResult } from './aiPrompts';

describe('проверка диапазона', () => {
  it('огромные числа, экспонента, бесконечность и отрицательные отклоняются', () => {
    for (const v of ['1e22', 1e23, '99999999', 'Infinity', '-5', 6001]) {
      expect(checkRange(v, LIMITS.dailyCalorieGoal)).toMatch(/от 800 до 6000 ккал/);
    }
  });
  it('границы включительно, запятая как разделитель', () => {
    expect(checkRange('800', LIMITS.dailyCalorieGoal)).toBeNull();
    expect(checkRange(6000, LIMITS.dailyCalorieGoal)).toBeNull();
    expect(checkRange('12,5', LIMITS.macroPer100)).toBeNull();
  });
  it('пустое поле: ошибка, если обязательное', () => {
    expect(checkRange('', LIMITS.grams)).toMatch(/введите число/);
    expect(checkRange('', LIMITS.weightKg, { required: false })).toBeNull();
  });
  it('clampNum подрезает и даёт запасное значение для мусора', () => {
    expect(clampNum(1e22, LIMITS.grams)).toBe(5000);
    expect(clampNum('abc', LIMITS.grams, 100)).toBe(100);
    expect(clampNum(-3, LIMITS.grams)).toBe(1);
  });
});

describe('цели КБЖУ (кейс тестировщика: 1e+23 ккал)', () => {
  const ok = { dailyCalorieGoal: 2200, proteinGoal: 140, fatGoal: 70, carbsGoal: 250 };
  it('нормальные цели проходят', () => expect(validateGoals(ok)).toEqual({}));
  it('ошибка указывает поле', () => {
    const e = validateGoals({ ...ok, dailyCalorieGoal: 1e23, carbsGoal: 1.125e22 });
    expect(Object.keys(e)).toEqual(['dailyCalorieGoal', 'carbsGoal']);
  });
  it('ввод 1e22 не пересчитывает БЖУ в астрономические числа', () => {
    const base = { ...ok, goalMode: 'maintain' };
    const d = applyCaloriesInput(base, '1e22');
    expect(d.proteinGoal).toBe(140);
    expect(applyCaloriesInput(base, '3000')).toMatchObject(calcMacros(3000, 'maintain'));
  });
  it('смена режима из мусорной цели остаётся в диапазоне', () => {
    const d = switchGoalMode({ ...ok, dailyCalorieGoal: 1e23, goalMode: 'maintain' }, 'surplus');
    expect(d.dailyCalorieGoal).toBeLessThanOrEqual(6000);
  });
  it('уже сохранённые мусорные цели подрезаются при загрузке', () => {
    expect(sanitizeGoals({ ...ok, dailyCalorieGoal: 1e23, fatGoal: -4, chatId: 1 })).toEqual({
      ...ok,
      dailyCalorieGoal: 6000,
      fatGoal: 15,
      chatId: 1,
    });
  });
});

describe('ручной продукт на 100 г', () => {
  it('реальный продукт проходит', () =>
    expect(validatePer100({ calories: '165', protein: '31', fat: '3,6', carbs: '' })).toEqual({}));
  it('больше 900 ккал на 100 г невозможно', () =>
    expect(validatePer100({ calories: '1e22' }).calories).toMatch(/900/));
  it('БЖУ в сумме не больше 100 г', () =>
    expect(validatePer100({ calories: '500', protein: '60', fat: '30', carbs: '30' }).carbs).toMatch(/120 г/));
});

describe('граммовка и запись дневника', () => {
  it('правка граммов подрезается до 5 кг', () => {
    expect(rescaleFoodLog({ id: 1, grams: 100, calories: 100 }, 1e9).grams).toBe(5000);
  });
  it('мусорная запись в хранилище подрезается', () => {
    const f = sanitizeFoodItem({ id: 7, name: 'x', grams: 1e22, calories: 1e22, protein: 'NaN', fat: -1, carbs: 1e20 });
    expect(f).toMatchObject({ id: 7, name: 'x', grams: 5000, calories: 45000, protein: 0, fat: 0, carbs: 5000 });
  });
  it('ответ ИИ тоже подрезается', () => {
    const r = sanitizeAiResult('parseVoiceFood', { items: [{ name: 'Торт', grams: 1e9, calories: 1e12, protein: 1, fat: 1, carbs: 1 }] });
    expect(r.items[0]).toMatchObject({ grams: 5000, calories: 45000 });
  });
});

describe('тренировка', () => {
  it('нормальные подходы проходят, пустые поля допустимы', () =>
    expect(validateSets([{ name: 'Жим', sets: [{ weightKg: '60', reps: '10' }, { weightKg: '', reps: '' }] }])).toBeNull());
  it('вес 1e22 — ошибка с названием упражнения и номером подхода', () =>
    expect(validateSets([{ name: 'Жим', sets: [{ weightKg: 60, reps: 10 }, { weightKg: '1e22', reps: 8 }] }])).toMatch(
      /Жим, подход 2: вес: от 0 до 500 кг/
    ));
  it('больше 100 повторений — ошибка', () =>
    expect(validateSets([{ name: 'Присед', sets: [{ weightKg: 100, reps: 1000 }] }])).toMatch(/повторения/));
});
