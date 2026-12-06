import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { todos } from '../schema.js';
import { toClient } from '../lib/todos.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const rows = await db.select().from(todos).where(eq(todos.chatId, user.id)).all();
  return { todos: rows.map(toClient) };
}
