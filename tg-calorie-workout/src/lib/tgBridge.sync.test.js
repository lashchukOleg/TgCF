import { beforeEach, describe, expect, it } from 'vitest';

// Окружение Telegram: localStorage + CloudStorage, который можно «сломать»
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
const cloud = new Map();
let cloudWrites = true; // false — запись «не доходит» (как при медленной сети / лимите)
globalThis.window = {
  location: { hostname: 'example.github.io' },
  Telegram: {
    WebApp: {
      isVersionAtLeast: () => true,
      CloudStorage: {
        getItem: (k, cb) => setTimeout(() => cb(null, cloud.get(k) ?? ''), 1),
        setItem: (k, v, cb) => {
          if (!cloudWrites) return; // колбэк не приходит — cloudSet отпустит по таймауту
          cloud.set(k, v);
          setTimeout(() => cb(null, true), 1);
        },
      },
    },
  },
};

const { callServerless } = await import('./tgBridge');
const food = (name) => ({ mealType: 'lunch', name, grams: 100, calories: 100, protein: 1, fat: 1, carbs: 1 });
const DAY = '2026-12-16';

describe('синхронизация с Telegram CloudStorage', () => {
  beforeEach(() => {
    store.clear();
    cloud.clear();
    cloudWrites = true;
  });

  it('добавленная еда сразу видна при обновлении дня', async () => {
    await callServerless('addFoodLogs', { date: DAY, items: [food('Овсянка')] });
    await callServerless('addFoodLogs', { date: DAY, items: [food('Яблоко')] });
    const { foods } = await callServerless('getState', { date: DAY });
    expect(foods.map((f) => f.name)).toEqual(['Овсянка', 'Яблоко']);
  });

  it('облако не успело обновиться — старая копия не затирает новую еду', async () => {
    // В облаке уже лежит день в старом формате (до этого обновления)
    cloud.set(`fitmini_foods_${DAY}`, JSON.stringify([{ ...food('Каша'), id: 1, date: DAY }]));
    await callServerless('getState', { date: DAY }); // первая загрузка берёт облако
    cloudWrites = false;
    await callServerless('addFoodLogs', { date: DAY, items: [food('Суп')] });
    const { foods } = await callServerless('getState', { date: DAY });
    expect(foods.map((f) => f.name)).toEqual(['Каша', 'Суп']);
  }, 5000);

  it('день больше 4 КБ остаётся на устройстве и не теряется', async () => {
    const many = Array.from({ length: 40 }, (_, i) => food(`Продукт с длинным названием номер ${i}`));
    await callServerless('addFoodLogs', { date: DAY, items: many });
    const { foods } = await callServerless('getState', { date: DAY });
    expect(foods).toHaveLength(40);
  });

  it('свежая запись с другого устройства подтягивается', async () => {
    await callServerless('addFoodLogs', { date: DAY, items: [food('Каша')] });
    const newer = { __v: 2, t: Date.now() + 60000, d: [{ ...food('С телефона'), id: 5, date: DAY }] };
    cloud.set(`fitmini_foods_${DAY}`, JSON.stringify(newer));
    const { foods } = await callServerless('getState', { date: DAY });
    expect(foods.map((f) => f.name)).toEqual(['С телефона']);
  });
});
