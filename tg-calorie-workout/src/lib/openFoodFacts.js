import { t } from '../i18n';
const OFF_BASE = 'https://world.openfoodfacts.org';
const OFF_SEARCH = 'https://search.openfoodfacts.org';

// Число из поля OFF: бывает строкой, иногда с запятой («12,5»)
function num(v) {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Ответ Open Food Facts → { code, name, brand, per100g }.
 * Калории: energy-kcal_100g → energy_100g (кДж / 4.184) → из БЖУ (4/9/4).
 * Поле energy-kcal без _100g НЕ используем: это значение «как указано на упаковке»,
 * оно может быть на порцию.
 */
export function normalizeProduct(p) {
  if (!p) return null;
  const n = p.nutriments || {};
  const protein = num(n.proteins_100g);
  const fat = num(n.fat_100g);
  const carbs = num(n.carbohydrates_100g);
  const kcal =
    num(n['energy-kcal_100g']) ||
    (num(n.energy_100g) ? num(n.energy_100g) / 4.184 : 0) ||
    protein * 4 + fat * 9 + carbs * 4;

  const name = String(p.product_name_ru || p.product_name || p.generic_name || '').trim();
  return {
    code: p.code || '',
    name: name || 'Без названия',
    brand: Array.isArray(p.brands) ? p.brands.join(', ') : String(p.brands || '').trim(),
    per100g: {
      calories: Math.round(kcal),
      protein: Math.round(protein * 10) / 10,
      fat: Math.round(fat * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
    },
  };
}

export async function lookupBarcode(barcode) {
  const clean = String(barcode || '').trim().replace(/\s+/g, '');
  if (!clean) throw new Error(t('Введите штрихкод'));

  const url = `${OFF_BASE}/api/v2/product/${encodeURIComponent(clean)}?fields=code,product_name,product_name_ru,generic_name,brands,nutriments`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open Food Facts error: ${res.status}`);

  const data = await res.json();
  if (data.status !== 1 || !data.product) {
    throw new Error(t('Продукт со штрихкодом {clean} не найден в Open Food Facts', { clean }));
  }
  return normalizeProduct(data.product);
}

export async function searchOpenFoodFacts(query, { signal } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];

  // 1. Try fast Search-a-licious API first
  try {
    const fastUrl = `${OFF_SEARCH}/search?q=${encodeURIComponent(q)}&page_size=12&fields=code,product_name,product_name_ru,generic_name,brands,nutriments`;
    const fastRes = await fetch(fastUrl, { signal });
    if (fastRes.ok) {
      const fastData = await fastRes.json();
      const hits = (fastData.hits || [])
        .map(normalizeProduct)
        .filter((p) => p && p.name && p.name !== 'Без названия');
      if (hits.length > 0) return hits;
    }
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    // fall through to cgi/search.pl
  }

  // 2. Fallback to classic Open Food Facts search endpoint
  const url = `${OFF_BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,product_name_ru,generic_name,brands,nutriments`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(t('Ошибка поиска Open Food Facts ({status})', { status: res.status }));

  const data = await res.json();
  return (data.products || [])
    .map(normalizeProduct)
    .filter((p) => p && p.name && p.name !== 'Без названия');
}
