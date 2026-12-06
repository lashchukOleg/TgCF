import { describe, expect, it } from 'vitest';
import { dueLabel, dueStatus, filterTodos, normalizeDate, sanitizeTodo, sortTodos, todoStats } from './todos';

const T = '2026-12-06';
const todo = (id, extra = {}) => ({ id, title: `Задача ${id}`, dueDate: '', priority: 'normal', done: false, ...extra });

describe('sanitizeTodo', () => {
  it('чистит пробелы, обрезает длину, отбрасывает пустые', () => {
    expect(sanitizeTodo({ title: '  купить   молоко ' }).title).toBe('купить молоко');
    expect(sanitizeTodo({ title: 'x'.repeat(500) }).title).toHaveLength(200);
    expect(sanitizeTodo({ title: '   ' })).toBeNull();
    expect(sanitizeTodo(null)).toBeNull();
  });

  it('неизвестный приоритет → normal, мусорная дата → без срока, 0/1 → boolean', () => {
    const t = sanitizeTodo({ title: 'a', priority: 'urgent', dueDate: '2026-02-30', done: 1 });
    expect(t).toMatchObject({ priority: 'normal', dueDate: '', done: true });
    expect(sanitizeTodo({ title: 'a', done: 0 }).done).toBe(false);
    expect(sanitizeTodo({ title: 'a', done: '0' }).done).toBe(false);
  });
});

describe('normalizeDate', () => {
  it('принимает только реальные даты YYYY-MM-DD', () => {
    expect(normalizeDate('2026-12-31')).toBe('2026-12-31');
    expect(normalizeDate('2026-13-01')).toBe('');
    expect(normalizeDate('31.12.2026')).toBe('');
    expect(normalizeDate(undefined)).toBe('');
  });
});

describe('сроки', () => {
  it('статус относительно сегодня', () => {
    expect(dueStatus('2026-12-05', T)).toBe('overdue');
    expect(dueStatus(T, T)).toBe('today');
    expect(dueStatus('2026-12-08', T)).toBe('soon');
    expect(dueStatus('2026-12-20', T)).toBe('later');
    expect(dueStatus('', T)).toBe('none');
  });

  it('подписи «Завтра» и «Послезавтра»', () => {
    expect(dueLabel('2026-12-07', T)).toBe('Завтра');
    expect(dueLabel('2026-12-08', T)).toBe('Послезавтра');
  });
});

describe('sortTodos', () => {
  it('просроченные и ближайшие сверху, без срока ниже, выполненные в конце', () => {
    const list = [
      todo(1),
      todo(2, { dueDate: '2026-12-10' }),
      todo(3, { done: true, doneAt: '2026-12-06T10:00:00Z' }),
      todo(4, { dueDate: '2026-12-01' }),
      todo(5, { priority: 'high' }),
    ];
    expect(sortTodos(list).map((t) => t.id)).toEqual([4, 2, 5, 1, 3]);
  });

  it('при одинаковом сроке важные выше', () => {
    const list = [todo(1, { dueDate: T, priority: 'low' }), todo(2, { dueDate: T, priority: 'high' }), todo(3, { dueDate: T })];
    expect(sortTodos(list).map((t) => t.id)).toEqual([2, 3, 1]);
  });
});

describe('фильтры и счётчики', () => {
  const list = [
    todo(1, { dueDate: '2026-12-01' }),
    todo(2, { dueDate: T }),
    todo(3, { dueDate: '2026-12-09' }),
    todo(4),
    todo(5, { done: true, dueDate: '2026-12-01' }),
  ];

  it('«Сегодня» включает просроченные, но не выполненные', () => {
    expect(filterTodos(list, 'today', T).map((t) => t.id)).toEqual([1, 2]);
    expect(filterTodos(list, 'done', T).map((t) => t.id)).toEqual([5]);
    expect(filterTodos(list, 'open', T)).toHaveLength(4);
  });

  it('счётчики', () => {
    expect(todoStats(list, T)).toEqual({ total: 5, open: 4, done: 1, overdue: 1, today: 1 });
  });
});
