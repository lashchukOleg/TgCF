import { t, locale } from '../i18n';

// Дата YYYY-MM-DD в локальном часовом поясе пользователя.
// toISOString() даёт UTC — в России до 03:00 это ещё «вчера».
export function localDateStr(d = new Date()) {
  const date = d instanceof Date ? d : new Date(d);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** YYYY-MM-DD → Date в полдень (без сдвигов из-за часовых поясов) */
export function parseDateStr(dateStr) {
  return new Date(`${dateStr}T12:00:00`);
}

export function addDays(dateStr, n) {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + n);
  return localDateStr(d);
}

/** «Сегодня» / «Вчера» / «Позавчера» / «Чт, 3 дек.» */
export function relativeDayLabel(dateStr) {
  const today = localDateStr();
  if (dateStr === today) return t('Сегодня');
  if (dateStr === addDays(today, -1)) return t('Вчера');
  if (dateStr === addDays(today, -2)) return t('Позавчера');
  const s = parseDateStr(dateStr).toLocaleDateString(locale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** «3 декабря» или «3 декабря 2025», если год не текущий */
export function fullDayLabel(dateStr) {
  const d = parseDateStr(dateStr);
  const opts = { day: 'numeric', month: 'long' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(locale(), opts);
}
