import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { foodLogs } from '../schema.js';

// Лимиты совпадают с src/lib/limits.js: порция до 5 кг, до 900 ккал на 100 г
const cap = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const id = Number(input?.id);
  if (!Number.isInteger(id)) throw new EndpointError('Invalid food log id');

  await db
    .update(foodLogs)
    .set({
      grams: Math.min(5000, Math.max(1, Number(input.grams) || 100)),
      calories: cap(input.calories, 45000),
      protein: cap(input.protein, 5000),
      fat: cap(input.fat, 5000),
      carbs: cap(input.carbs, 5000),
    })
    .where(and(eq(foodLogs.id, id), eq(foodLogs.chatId, user.id)))
    .run();

  return { updatedId: id };
}
