const OFF_BASE = 'https://world.openfoodfacts.org';

function normalizeProduct(p) {
  if (!p) return null;
  const n = p.nutriments || {};
  const kcal =
    Number(n['energy-kcal_100g']) ||
    Number(n['energy-kcal']) ||
    (Number(n['energy_100g']) ? Math.round(Number(n['energy_100g']) / 4.184) : 0);

  return {
    code: p.code || '',
    name: p.product_name_ru || p.product_name || p.generic_name || 'Без названия',
    brand: p.brands || '',
    per100g: {
      calories: Math.round(kcal) || 0,
      protein: Number((n.proteins_100g || 0).toFixed(1)),
      fat: Number((n.fat_100g || 0).toFixed(1)),
      carbs: Number((n.carbohydrates_100g || 0).toFixed(1)),
    },
  };
}

export async function lookupBarcode(barcode) {
  const clean = String(barcode || '').trim();
  if (!clean) throw new Error('Введите штрихкод');

  const url = `${OFF_BASE}/api/v2/product/${encodeURIComponent(clean)}?fields=code,product_name,product_name_ru,generic_name,brands,nutriments`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open Food Facts error: ${res.status}`);

  const data = await res.json();
  if (data.status !== 1 || !data.product) {
    throw new Error('Продукт с таким штрихкодом не найден в базе Open Food Facts');
  }
  return normalizeProduct(data.product);
}

export async function searchOpenFoodFacts(query) {
  const q = String(query || '').trim();
  if (!q) return [];

  const url = `${OFF_BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,product_name_ru,generic_name,brands,nutriments`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Ошибка поиска Open Food Facts (${res.status})`);

  const data = await res.json();
  return (data.products || []).map(normalizeProduct).filter((p) => p && p.name);
}
