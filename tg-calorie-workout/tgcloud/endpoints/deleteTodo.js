import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { todos } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const id = Number(input?.id);
  if (!Number.isInteger(id)) throw new EndpointError('Invalid todo id');

  await db
    .delete(todos)
    .where(and(eq(todos.id, id), eq(todos.chatId, user.id)))
    .run();

  return { deletedId: id };
}
