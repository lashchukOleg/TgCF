import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { foodLogs } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const id = Number(input?.id);
  if (!Number.isInteger(id)) throw new EndpointError('Invalid food log id');

  await db
    .delete(foodLogs)
    .where(and(eq(foodLogs.id, id), eq(foodLogs.chatId, user.id)))
    .run();

  return { deletedId: id };
}
