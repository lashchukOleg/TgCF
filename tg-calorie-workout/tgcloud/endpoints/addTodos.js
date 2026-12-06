import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { todos } from '../schema.js';
import { MAX_TODOS, cleanDueDate, cleanPriority, cleanTitle, toClient } from '../lib/todos.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const items = (Array.isArray(input?.items) ? input.items : [input])
    .map((it) => ({ ...it, title: cleanTitle(it?.title) }))
    .filter((it) => it.title);
  if (!items.length) throw new EndpointError('Пустая задача');

  const existing = await db.select().from(todos).where(eq(todos.chatId, user.id)).all();
  if (existing.length + items.length > MAX_TODOS) {
    throw new EndpointError(`Не больше ${MAX_TODOS} задач — удалите выполненные`);
  }

  const now = new Date().toISOString();
  const inserted = [];
  for (const item of items) {
    const row = await db
      .insert(todos)
      .values({
        chatId: user.id,
        title: item.title,
        dueDate: cleanDueDate(item.dueDate),
        priority: cleanPriority(item.priority),
        done: 0,
        createdAt: now,
      })
      .returning()
      .get();
    inserted.push(toClient(row));
  }

  return { inserted };
}
