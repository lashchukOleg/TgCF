import { describe, expect, it } from 'vitest';
import { normalizeProduct } from './openFoodFacts';

describe('Open Food Facts → КБЖУ на 100 г', () => {
  it('берёт ккал на 100 г и русское название', () => {
    const p = normalizeProduct({
      code: '4601234567890',
      product_name: 'Cottage cheese',
      product_name_ru: 'Творог 5%',
      brands: 'Простоквашино',
      nutriments: { 'energy-kcal_100g': 121, proteins_100g: 17, fat_100g: 5, carbohydrates_100g: 1.8 },
    });
    expect(p).toEqual({
      code: '4601234567890',
      name: 'Творог 5%',
      brand: 'Простоквашино',
      per100g: { calories: 121, protein: 17, fat: 5, carbs: 1.8 },
    });
  });

  it('нет ккал → считает из энергии в кДж', () => {
    const p = normalizeProduct({ product_name: 'X', nutriments: { energy_100g: 1046 } });
    expect(p.per100g.calories).toBe(250);
  });

  it('нет энергии вообще → считает из БЖУ (4/9/4)', () => {
    const p = normalizeProduct({ product_name: 'X', nutriments: { proteins_100g: 10, fat_100g: 10, carbohydrates_100g: 10 } });
    expect(p.per100g.calories).toBe(170);
  });

  it('не берёт energy-kcal без _100g (может быть на порцию)', () => {
    const p = normalizeProduct({
      product_name: 'Батончик',
      nutriments: { 'energy-kcal': 95, energy_100g: 1674, proteins_100g: 5, fat_100g: 20, carbohydrates_100g: 60 },
    });
    expect(p.per100g.calories).toBe(400);
  });

  it('строки и запятые в числах, отрицательные и мусор → 0', () => {
    const p = normalizeProduct({
      product_name: 'X',
      nutriments: { 'energy-kcal_100g': '52', proteins_100g: '0,3', fat_100g: -1, carbohydrates_100g: 'n/a' },
    });
    expect(p.per100g).toEqual({ calories: 52, protein: 0.3, fat: 0, carbs: 0 });
  });

  it('бренды массивом, пустое название, пустой ответ', () => {
    expect(normalizeProduct({ brands: ['A', 'B'], nutriments: {} }).brand).toBe('A, B');
    expect(normalizeProduct({ product_name: '   ', nutriments: {} }).name).toBe('Без названия');
    expect(normalizeProduct(null)).toBeNull();
    expect(normalizeProduct({}).per100g).toEqual({ calories: 0, protein: 0, fat: 0, carbs: 0 });
  });
});
