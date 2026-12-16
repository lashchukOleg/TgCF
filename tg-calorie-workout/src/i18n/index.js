// Локализация. Ключ перевода — исходная русская строка: русский интерфейс
// работает без словаря, а в uk/pl/en лежат переводы этих же строк.
// Параметры подставляются в фигурные скобки: t('Цикл {n}', { n: 2 }).
import { useEffect, useState } from 'react';
import uk from './uk.js';
import pl from './pl.js';
import en from './en.js';

export const LANGS = [
  { code: 'uk', label: 'Українська' },
  { code: 'ru', label: 'Русский' },
  { code: 'pl', label: 'Polski' },
  { code: 'en', label: 'English' },
];

export const DICTS = { uk, pl, en };
const LOCALES = { uk: 'uk-UA', ru: 'ru-RU', pl: 'pl-PL', en: 'en-GB' };
const AI_NAMES = { uk: 'Ukrainian', ru: 'Russian', pl: 'Polish', en: 'English' };
const STORAGE_KEY = 'fitmini_lang';

function normalize(code) {
  const c = String(code || '').toLowerCase().slice(0, 2);
  return LOCALES[c] ? c : null;
}

function readStored() {
  try {
    return typeof localStorage === 'undefined' ? null : normalize(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Сохранённый выбор → язык Telegram → русский. */
export function detectLang() {
  const stored = readStored();
  if (stored) return stored;
  if (typeof window === 'undefined') return 'ru';
  return normalize(window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code) || 'ru';
}

let current = detectLang();
const listeners = new Set();

export function getLang() {
  return current;
}

export function setLang(code) {
  const next = normalize(code) || 'ru';
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  if (next === current) return;
  current = next;
  listeners.forEach((fn) => fn(next));
}

export function useLang() {
  const [lang, set] = useState(current);
  useEffect(() => {
    listeners.add(set);
    set(current);
    return () => listeners.delete(set);
  }, []);
  return lang;
}

/** Локаль для toLocaleDateString / toLocaleString. */
export function locale() {
  return LOCALES[current];
}

/** Название языка для подсказки Gemini, на каком языке писать ответ. */
export function aiLanguageName() {
  return AI_NAMES[current];
}

/** Строка-инструкция для промптов: на каком языке писать текстовые поля. */
export function aiLanguageInstruction() {
  return (
    `IMPORTANT: the user's language is ${AI_NAMES[current]}. Write every human-readable text field of the answer ` +
    `(names, titles, notes, comments, summaries) in ${AI_NAMES[current]}, even where the instructions above say Russian — ` +
    'Russian examples above are only illustrations. Keep exercise names from the given Russian list exactly as listed.'
  );
}

function interpolate(s, params) {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (params[k] === undefined ? m : String(params[k])));
}

export function t(key, params) {
  if (key == null) return '';
  const dict = DICTS[current];
  const s = dict && Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  return interpolate(s, params);
}

/**
 * Склонение по числу. forms — русские формы [один, несколько, много];
 * в словарях переводы лежат под ключом "one|few|many" как массив форм языка
 * (для en/uk/pl — по правилам Intl.PluralRules: one/few/many/other).
 */
export function plural(n, forms) {
  const key = forms.join('|');
  const dict = DICTS[current];
  const tr = dict && dict[key];
  const rules = new Intl.PluralRules(LOCALES[current]);
  const cat = rules.select(Math.abs(Number(n)) || 0);
  if (Array.isArray(tr)) {
    // en: [one, other]; uk/pl: [one, few, many]
    if (tr.length === 2) return cat === 'one' ? tr[0] : tr[1];
    return cat === 'one' ? tr[0] : cat === 'few' ? tr[1] : tr[2];
  }
  return cat === 'one' ? forms[0] : cat === 'few' ? forms[1] : forms[2];
}

/** Перевод на конкретный язык (для поиска по названиям на всех языках). */
export function translationsOf(key) {
  const out = [key];
  for (const d of Object.values(DICTS)) if (typeof d[key] === 'string') out.push(d[key]);
  return out;
}
