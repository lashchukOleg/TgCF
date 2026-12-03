import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { userProfiles, foodLogs, workoutLogs } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const today = input?.date || new Date().toISOString().slice(0, 10);

  let profile = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.chatId, user.id))
    .get();

  if (!profile) {
    const now = new Date().toISOString();
    await db
      .insert(userProfiles)
      .values({
        chatId: user.id,
        dailyCalorieGoal: 2200,
        proteinGoal: 150,
        fatGoal: 70,
        carbsGoal: 230,
        activePresetId: 'upper_lower',
        currentWeek: 1,
        updatedAt: now,
      })
      .run();

    profile = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.chatId, user.id))
      .get();
  }

  const foods = await db
    .select()
    .from(foodLogs)
    .where(and(eq(foodLogs.chatId, user.id), eq(foodLogs.date, today)))
    .all();

  const workouts = await db
    .select()
    .from(workoutLogs)
    .where(eq(workoutLogs.chatId, user.id))
    .all();

  return { profile, foods, workouts };
}
