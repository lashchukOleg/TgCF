// Дата YYYY-MM-DD в локальном часовом поясе пользователя.
// toISOString() даёт UTC — в России до 03:00 это ещё «вчера».
export function localDateStr(d = new Date()) {
  const date = d instanceof Date ? d : new Date(d);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
