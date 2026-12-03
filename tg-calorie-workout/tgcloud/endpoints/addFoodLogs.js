import { db, EndpointError } from 'sdk';
import { foodLogs } from '../schema.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const items = Array.isArray(input?.items) ? input.items : [input];
  const date = input?.date || new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  const inserted = [];
  for (const item of items) {
    if (!item?.name) continue;
    const row = await db
      .insert(foodLogs)
      .values({
        chatId: user.id,
        date: item.date || date,
        mealType: item.mealType || 'lunch',
        name: String(item.name).slice(0, 160),
        grams: Number(item.grams) || 100,
        calories: Math.max(0, Number(item.calories) || 0),
        protein: Math.max(0, Number(item.protein) || 0),
        fat: Math.max(0, Number(item.fat) || 0),
        carbs: Math.max(0, Number(item.carbs) || 0),
        source: item.source || 'manual',
        barcode: item.barcode || null,
        createdAt: now,
      })
      .returning()
      .get();
    inserted.push(row);
  }

  return { inserted };
}
