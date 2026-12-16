// Чистая логика списка задач: нормализация, сортировка, подписи сроков.
// Без React и хранилища — чтобы покрывать тестами (src/lib/todos.test.js).

import { addDays, localDateStr, relativeDayLabel } from './date';

import { t } from '../i18n';
export const TODO_LIMITS = {
  titleMax: 200,
  /** CloudStorage Telegram хранит до 4096 символов на ключ — держим список компактным */
  maxItems: 200,
};

export const PRIORITIES = [
  { id: 'high', label: 'Важно' },
  { id: 'normal', label: 'Обычно' },
  { id: 'low', label: 'Потом' },
];

const PRIORITY_IDS = new Set(PRIORITIES.map((p) => p.id));
const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** «2026-02-30» и прочий мусор → '' (без срока) */
export function normalizeDate(value) {
  const s = String(value ?? '').trim();
  if (!DATE_RE.test(s)) return '';
  const d = new Date(`${s}T12:00:00`);
  if (Number.isNaN(d.getTime()) || localDateStr(d) !== s) return '';
  return s;
}

/** Схлопывает пробелы и обрезает по лимиту */
export function cleanTitle(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, TODO_LIMITS.titleMax);
}

/**
 * Приводит задачу к безопасному виду. Возвращает null, если текста нет.
 * Используется и для ручного ввода, и для ответа ИИ, и при чтении из хранилища.
 */
export function sanitizeTodo(todo) {
  if (!todo || typeof todo !== 'object') return null;
  const title = cleanTitle(todo.title);
  if (!title) return null;
  return {
    ...todo,
    title,
    dueDate: normalizeDate(todo.dueDate),
    priority: PRIORITY_IDS.has(todo.priority) ? todo.priority : 'normal',
    // В SQLite булево хранится как 0/1
    done: todo.done === true || Number(todo.done) === 1,
  };
}

/**
 * Порядок: невыполненные выше; среди них — просроченные и ближайшие сроки,
 * задачи без срока — после задач со сроком; затем приоритет; затем более новые.
 * Выполненные — внизу, недавно закрытые выше.
 */
export function sortTodos(list) {
  return [...(list || [])].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.done) return String(b.doneAt || '').localeCompare(String(a.doneAt || ''));
    const da = a.dueDate || '9999-99-99';
    const dbb = b.dueDate || '9999-99-99';
    if (da !== dbb) return da < dbb ? -1 : 1;
    const pr = (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1);
    if (pr) return pr;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

/** Статус срока относительно «сегодня»: overdue | today | soon | later | none */
export function dueStatus(dueDate, today = localDateStr()) {
  if (!dueDate) return 'none';
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  if (dueDate <= addDays(today, 2)) return 'soon';
  return 'later';
}

/** Подпись срока: «Сегодня», «Завтра», «Вчера», «Пт, 11 дек.» */
export function dueLabel(dueDate, today = localDateStr()) {
  if (!dueDate) return '';
  if (dueDate === addDays(today, 1)) return t('Завтра');
  if (dueDate === addDays(today, 2)) return t('Послезавтра');
  return relativeDayLabel(dueDate);
}

/** Счётчики для шапки вкладки */
export function todoStats(list, today = localDateStr()) {
  const items = list || [];
  const open = items.filter((t) => !t.done);
  return {
    total: items.length,
    open: open.length,
    done: items.length - open.length,
    overdue: open.filter((t) => dueStatus(t.dueDate, today) === 'overdue').length,
    today: open.filter((t) => dueStatus(t.dueDate, today) === 'today').length,
  };
}

/** Фильтры списка */
export const TODO_FILTERS = [
  { id: 'open', label: 'Активные' },
  { id: 'today', label: 'Сегодня' },
  { id: 'done', label: 'Готово' },
];

export function filterTodos(list, filter, today = localDateStr()) {
  const items = list || [];
  if (filter === 'done') return items.filter((t) => t.done);
  if (filter === 'today') {
    // «Сегодня» = срок сегодня или уже просрочено
    return items.filter((t) => !t.done && t.dueDate && t.dueDate <= today);
  }
  return items.filter((t) => !t.done);
}
