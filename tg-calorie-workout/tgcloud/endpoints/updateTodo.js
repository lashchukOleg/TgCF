import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { todos } from '../schema.js';
import { cleanDueDate, cleanPriority, cleanTitle, toClient } from '../lib/todos.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const id = Number(input?.id);
  if (!Number.isInteger(id)) throw new EndpointError('Invalid todo id');

  const set = {};
  if ('title' in input) {
    const title = cleanTitle(input.title);
    if (!title) throw new EndpointError('Текст задачи не может быть пустым');
    set.title = title;
  }
  if ('dueDate' in input) set.dueDate = cleanDueDate(input.dueDate);
  if ('priority' in input) set.priority = cleanPriority(input.priority);
  if ('done' in input) {
    set.done = input.done ? 1 : 0;
    set.doneAt = input.done ? new Date().toISOString() : null;
  }
  if (!Object.keys(set).length) throw new EndpointError('Нечего обновлять');

  const own = and(eq(todos.id, id), eq(todos.chatId, user.id));
  await db.update(todos).set(set).where(own).run();
  const row = await db.select().from(todos).where(own).get();
  if (!row) throw new EndpointError('Задача не найдена');

  return { todo: toClient(row) };
}
