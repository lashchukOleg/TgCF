import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { userProfiles } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  // Лимиты совпадают с src/lib/limits.js: интерфейс проверяет, сервер подрезает
  const updates = {
    updatedAt: new Date().toISOString(),
  };

  if (Number.isFinite(Number(input?.dailyCalorieGoal))) {
    updates.dailyCalorieGoal = Math.min(6000, Math.max(800, Math.round(Number(input.dailyCalorieGoal))));
  }
  if (Number.isFinite(Number(input?.proteinGoal))) {
    updates.proteinGoal = Math.min(400, Math.max(20, Math.round(Number(input.proteinGoal))));
  }
  if (Number.isFinite(Number(input?.fatGoal))) {
    updates.fatGoal = Math.min(300, Math.max(15, Math.round(Number(input.fatGoal))));
  }
  if (Number.isFinite(Number(input?.carbsGoal))) {
    updates.carbsGoal = Math.min(1000, Math.max(20, Math.round(Number(input.carbsGoal))));
  }
  if (typeof input?.activePresetId === 'string') {
    updates.activePresetId = input.activePresetId;
  }
  if (Number.isInteger(Number(input?.currentWeek))) {
    updates.currentWeek = Math.min(4, Math.max(1, Number(input.currentWeek)));
  }

  await db
    .update(userProfiles)
    .set(updates)
    .where(eq(userProfiles.chatId, user.id))
    .run();

  return await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.chatId, user.id))
    .get();
}
