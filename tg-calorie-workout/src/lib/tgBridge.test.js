import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Минимальный localStorage для node-окружения (window нет → работает локальный фолбэк)
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const { callServerless } = await import('./tgBridge');

const item = (name, extra = {}) => ({ mealType: 'lunch', name, grams: 100, calories: 100, protein: 1, fat: 1, carbs: 1, ...extra });

describe('локальное хранилище дневника по дням', () => {
  beforeEach(() => {
    store.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T21:30:00Z')); // 5 дек 00:30 МСК
  });
  afterEach(() => vi.useRealTimers());

  it('без даты запись попадает в местное «сегодня», а не в UTC-вчера', async () => {
    await callServerless('addFoodLogs', { items: [item('Овсянка')] });
    expect((await callServerless('getState', {})).foods.map((f) => f.date)).toEqual(['2026-12-05']);
    expect((await callServerless('getState', { date: '2026-12-04' })).foods).toEqual([]);
  });

  it('запись в прошлый день видна только в этом дне', async () => {
    await callServerless('addFoodLogs', { date: '2026-12-03', items: [item('Плов')] });
    await callServerless('addFoodLogs', { date: '2026-12-05', items: [item('Сырники')] });
    expect((await callServerless('getState', { date: '2026-12-03' })).foods.map((f) => f.name)).toEqual(['Плов']);
    expect((await callServerless('getState', { date: '2026-12-05' })).foods.map((f) => f.name)).toEqual(['Сырники']);
  });

  it('id уникальны даже при добавлениях в одну миллисекунду', async () => {
    await callServerless('addFoodLogs', { items: [item('A'), item('B'), item('C')] });
    await callServerless('addFoodLogs', { items: [item('D')] });
    await callServerless('addFoodLogs', { items: [item('E')] });
    const ids = (await callServerless('getState', {})).foods.map((f) => f.id);
    expect(new Set(ids).size).toBe(5);
  });

  it('правка и удаление затрагивают только свою запись', async () => {
    await callServerless('addFoodLogs', { date: '2026-12-04', items: [item('Вчера')] });
    await callServerless('addFoodLogs', { items: [item('Банан'), item('Яблоко')] });
    const [banana, apple] = (await callServerless('getState', {})).foods;

    await callServerless('updateFoodLog', { id: banana.id, grams: 150, calories: 150, protein: 1.5, fat: 1.5, carbs: 1.5 });
    await callServerless('deleteFoodLog', { id: apple.id });

    const today = (await callServerless('getState', {})).foods;
    expect(today).toHaveLength(1);
    expect(today[0]).toMatchObject({ name: 'Банан', grams: 150, calories: 150 });
    expect((await callServerless('getState', { date: '2026-12-04' })).foods.map((f) => f.name)).toEqual(['Вчера']);
  });

  it('профиль не получает служебное поле date', async () => {
    const p = await callServerless('updateProfile', { dailyCalorieGoal: 2000 });
    expect(p.dailyCalorieGoal).toBe(2000);
    expect(p).not.toHaveProperty('date');
  });
});
