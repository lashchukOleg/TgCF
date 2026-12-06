// Проверки задач на сервере. Лимиты совпадают с src/lib/todos.js.

export const TITLE_MAX = 200;
export const MAX_TODOS = 200;
const PRIORITIES = new Set(['high', 'normal', 'low']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function cleanTitle(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, TITLE_MAX);
}

export function cleanDueDate(value) {
  const s = String(value ?? '').trim();
  if (!DATE_RE.test(s)) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}

export function cleanPriority(value) {
  return PRIORITIES.has(value) ? value : 'normal';
}

/** Строка БД → объект для клиента (done 0/1 → boolean, null-срок → '') */
export function toClient(row) {
  return {
    id: row.id,
    title: row.title,
    dueDate: row.dueDate || '',
    priority: row.priority || 'normal',
    done: Number(row.done) === 1,
    doneAt: row.doneAt || null,
    createdAt: row.createdAt,
  };
}
