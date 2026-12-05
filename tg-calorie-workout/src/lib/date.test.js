import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, fullDayLabel, localDateStr, parseDateStr, relativeDayLabel } from './date';
import {
  getMesocycleForWeek,
  getMondayStr,
  getWeekDays,
  getWeekNumberForDate,
} from '../data/workoutPresets';

// TZ=Europe/Moscow задан в vite.config.js (test.env)

describe('часовой пояс тестов', () => {
  it('тесты действительно идут в UTC+3', () => {
    expect(new Date('2026-12-05T00:00:00Z').getTimezoneOffset()).toBe(-180);
  });
});

describe('местная дата вместо UTC', () => {
  afterEach(() => vi.useRealTimers());

  it('00:30 по Москве — уже новый день (в UTC ещё вчера)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T21:30:00Z')); // 5 дек 00:30 МСК
    expect(new Date().toISOString().slice(0, 10)).toBe('2026-12-04'); // так было раньше — ошибка
    expect(localDateStr()).toBe('2026-12-05');
  });

  it('23:59 по Москве — ещё сегодня', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T20:59:00Z'));
    expect(localDateStr()).toBe('2026-12-05');
  });
});

describe('арифметика дат', () => {
  it('переходы через месяц, год и 29 февраля', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('365 шагов по дню назад дают ровно год (нет сдвигов)', () => {
    let d = '2026-12-05';
    for (let i = 0; i < 365; i++) d = addDays(d, -1);
    expect(d).toBe('2025-12-05');
  });

  it('parseDateStr — полдень, без сдвига дня', () => {
    expect(localDateStr(parseDateStr('2026-03-29'))).toBe('2026-03-29');
  });
});

describe('подписи дней', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T09:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('Сегодня / Вчера / Позавчера / дата', () => {
    expect(relativeDayLabel('2026-12-05')).toBe('Сегодня');
    expect(relativeDayLabel('2026-12-04')).toBe('Вчера');
    expect(relativeDayLabel('2026-12-03')).toBe('Позавчера');
    expect(relativeDayLabel('2026-12-01')).toMatch(/^Вт, 1 дек/);
  });

  it('год показывается только для прошлых лет', () => {
    expect(fullDayLabel('2026-12-04')).toBe('4 декабря');
    expect(fullDayLabel('2025-12-31')).toMatch(/31 декабря 2025/);
  });
});

describe('неделя и мезоцикл', () => {
  afterEach(() => vi.useRealTimers());

  it('понедельник для любого дня недели, включая воскресенье', () => {
    expect(getMondayStr('2026-12-05T12:00:00')).toBe('2026-11-30'); // суббота
    expect(getMondayStr('2026-12-06T12:00:00')).toBe('2026-11-30'); // воскресенье
    expect(getMondayStr('2026-11-30T12:00:00')).toBe('2026-11-30'); // понедельник
    expect(getMondayStr('2027-01-01T12:00:00')).toBe('2026-12-28'); // через Новый год
  });

  it('неделя: Пн…Вс подряд, в 00:30 МСК — уже текущая неделя', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T21:30:00Z')); // Пн 30 ноя 00:30 МСК
    const days = getWeekDays(0);
    expect(days.map((d) => d.dateStr)).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
    ]);
    expect(getWeekDays(-1)[0].dateStr).toBe('2026-11-23');
  });

  it('номер недели и цикла: 1-2-3-4, затем новый цикл', () => {
    const start = '2026-11-02'; // понедельник
    const weeks = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'].map((m) =>
      getMesocycleForWeek(start, m)
    );
    expect(weeks).toEqual([
      { cycleNumber: 1, weekNumber: 1 },
      { cycleNumber: 1, weekNumber: 2 },
      { cycleNumber: 1, weekNumber: 3 },
      { cycleNumber: 1, weekNumber: 4 },
      { cycleNumber: 2, weekNumber: 1 },
    ]);
  });

  it('старт цикла в середине недели считается с её понедельника', () => {
    expect(getWeekNumberForDate('2026-11-04', '2026-11-08')).toBe(1); // ср → вс той же недели
    expect(getWeekNumberForDate('2026-11-04', '2026-11-09')).toBe(2);
  });

  it('даты до старта цикла не ломают расчёт', () => {
    expect(getMesocycleForWeek('2026-11-30', '2026-11-02')).toEqual({ cycleNumber: 1, weekNumber: 1 });
  });
});
