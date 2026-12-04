import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { foodLogs } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const id = Number(input?.id);
  if (!Number.isInteger(id)) throw new EndpointError('Invalid food log id');

  await db
    .update(foodLogs)
    .set({
      grams: Math.max(1, Number(input.grams) || 100),
      calories: Math.max(0, Number(input.calories) || 0),
      protein: Math.max(0, Number(input.protein) || 0),
      fat: Math.max(0, Number(input.fat) || 0),
      carbs: Math.max(0, Number(input.carbs) || 0),
    })
    .where(and(eq(foodLogs.id, id), eq(foodLogs.chatId, user.id)))
    .run();

  return { updatedId: id };
}
