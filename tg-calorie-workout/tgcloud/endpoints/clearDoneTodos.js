import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { todos } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const doneOwn = and(eq(todos.chatId, user.id), eq(todos.done, 1));
  const rows = await db.select().from(todos).where(doneOwn).all();
  await db.delete(todos).where(doneOwn).run();

  return { deleted: rows.length };
}
