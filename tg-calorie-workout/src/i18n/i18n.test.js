// Полнота переводов: каждый ключ t('…') из кода и каждое название из каталогов
// должно быть во всех словарях (uk, pl, en).
import { describe, expect, it, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DICTS, plural, setLang, t } from './index.js';
import { EXERCISE_CATALOG, MESOCYCLE_WEEKS, WORKOUT_PRESETS, WEEKDAY_SHORT, getRecommendation } from '../data/workoutPresets';
import { SCHEDULE_MODES, stripWeekdayPrefix } from '../data/workoutQueue';
import { COMMON_FOODS_RU, matchCommonFoods } from '../data/commonFoodsRu';
import { GOAL_MODES } from '../lib/nutrition';
import { PRIORITIES, TODO_FILTERS } from '../lib/todos';
import { LIMITS } from '../lib/limits';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'i18n' ? [] : walk(p);
    return /\.(jsx?|tsx?)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
}

function unescape(s) {
  return s.replace(/\\n/g, '\n').replace(/\\(['\\])/g, '$1');
}

export function collectKeys() {
  const keys = new Set();
  for (const file of walk(SRC)) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) keys.add(unescape(m[1]));
  }
  const add = (s) => s && keys.add(s);
  EXERCISE_CATALOG.forEach((e) => add(e.name));
  ['Грудь', 'Спина', 'Ноги', 'Плечи', 'Руки', 'Пресс', 'Другое', 'Все'].forEach(add);
  MESOCYCLE_WEEKS.forEach((w) => [w.title, w.badge, w.description].forEach(add));
  WORKOUT_PRESETS.forEach((p) => {
    add(p.name);
    add(p.subtitle);
    p.days.forEach((d) => {
      add(d.title);
      add(stripWeekdayPrefix(d.title));
    });
  });
  WEEKDAY_SHORT.forEach(add);
  [SCHEDULE_MODES, GOAL_MODES, PRIORITIES, TODO_FILTERS].forEach((list) => list.forEach((x) => add(x.label)));
  Object.values(LIMITS).forEach((l) => {
    add(l.label);
    add(l.unit);
  });
  ['Завтрак', 'Обед', 'Ужин', 'Перекус', 'База продуктов', 'Моё', 'Питание', 'Калории', 'Тренировки', 'Задачи'].forEach(add);
  ['Лучше прошлого', 'На уровне', 'Хуже прошлого', 'Разгрузка', 'Прогресс', 'Стабильно', 'Спад'].forEach(add);
  COMMON_FOODS_RU.forEach((f) => add(f.name));
  return [...keys].filter((k) => /[А-Яа-яЁё]/.test(k));
}

afterEach(() => setLang('ru'));

describe('i18n', () => {
  const keys = collectKeys();

  if (process.env.DUMP_I18N) {
    fs.writeFileSync(process.env.DUMP_I18N, JSON.stringify(keys, null, 1));
  }

  it.each(['uk', 'pl', 'en'])('словарь %s содержит все ключи', (lang) => {
    const missing = keys.filter((k) => !(k in DICTS[lang]));
    expect(missing).toEqual([]);
  });

  it.each(['uk', 'pl', 'en'])('в словаре %s те же параметры {…}, что и в ключе', (lang) => {
    const params = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    const bad = Object.entries(DICTS[lang])
      .filter(([k, v]) => typeof v === 'string' && params(k) !== params(v))
      .map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it('русский — без словаря, параметры подставляются', () => {
    expect(t('Цикл {cycleNumber} · Нед. {currentWeek}', { cycleNumber: 2, currentWeek: 3 })).toBe('Цикл 2 · Нед. 3');
  });

  it('переключение языка меняет тексты, каталог и подсказки', () => {
    setLang('en');
    expect(t('Сохранить')).toBe(DICTS.en['Сохранить']);
    const rec = getRecommendation({ exercise: EXERCISE_CATALOG[0], sessions: [], weekNumber: 1 });
    expect(rec.hint).not.toMatch(/[А-Яа-я]/);
    setLang('uk');
    expect(t('Жим штанги лёжа')).toBe(DICTS.uk['Жим штанги лёжа']);
  });

  it('частые продукты ищутся на языке интерфейса и по-русски', () => {
    setLang('pl');
    const plName = DICTS.pl['Творог 5%'];
    expect(matchCommonFoods(plName.slice(0, 5)).some((f) => f.name === plName)).toBe(true);
    expect(matchCommonFoods('творог').some((f) => f.name === plName)).toBe(true);
  });

  it('plural выбирает форму по правилам языка', () => {
    expect(plural(1, ['подход', 'подхода', 'подходов'])).toBe('подход');
    expect(plural(5, ['подход', 'подхода', 'подходов'])).toBe('подходов');
  });
});
