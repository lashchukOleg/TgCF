import { db, EndpointError } from 'sdk';
import { foodLogs } from '../schema.js';

// Лимиты совпадают с src/lib/limits.js: порция до 5 кг, до 900 ккал на 100 г
const cap = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));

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
        grams: Math.min(5000, Math.max(1, Number(item.grams) || 100)),
        calories: cap(item.calories, 45000),
        protein: cap(item.protein, 5000),
        fat: cap(item.fat, 5000),
        carbs: cap(item.carbs, 5000),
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
