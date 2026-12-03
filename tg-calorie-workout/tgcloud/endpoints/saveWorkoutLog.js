import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { workoutLogs } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const { presetId, weekNumber, dayKey, exerciseId, weightKg, reps, setsDone, completed } =
    input || {};

  if (!presetId || !dayKey || !exerciseId || !Number.isInteger(Number(weekNumber))) {
    throw new EndpointError('Invalid workout log payload');
  }

  const now = new Date().toISOString();
  const existing = await db
    .select()
    .from(workoutLogs)
    .where(
      and(
        eq(workoutLogs.chatId, user.id),
        eq(workoutLogs.presetId, presetId),
        eq(workoutLogs.weekNumber, Number(weekNumber)),
        eq(workoutLogs.dayKey, dayKey),
        eq(workoutLogs.exerciseId, exerciseId)
      )
    )
    .get();

  if (existing) {
    await db
      .update(workoutLogs)
      .set({
        weightKg: Number(weightKg) || 0,
        reps: Number(reps) || 0,
        setsDone: Number(setsDone) || 0,
        completed: completed ? 1 : 0,
        updatedAt: now,
      })
      .where(eq(workoutLogs.id, existing.id))
      .run();

    return await db.select().from(workoutLogs).where(eq(workoutLogs.id, existing.id)).get();
  }

  return await db
    .insert(workoutLogs)
    .values({
      chatId: user.id,
      presetId,
      weekNumber: Number(weekNumber),
      dayKey,
      exerciseId,
      weightKg: Number(weightKg) || 0,
      reps: Number(reps) || 0,
      setsDone: Number(setsDone) || 0,
      completed: completed ? 1 : 0,
      updatedAt: now,
    })
    .returning()
    .get();
}
