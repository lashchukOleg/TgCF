import { t } from '../i18n';

export const COMMON_FOODS_RU = [
  { name: 'Куриная грудка (сырая)', per100g: { calories: 113, protein: 23.6, fat: 1.9, carbs: 0.4 } },
  { name: 'Куриная грудка (варёная)', per100g: { calories: 137, protein: 29.8, fat: 1.8, carbs: 0 } },
  { name: 'Куриное бедро без кожи', per100g: { calories: 121, protein: 19.7, fat: 4.1, carbs: 0 } },
  { name: 'Индейка филе', per100g: { calories: 104, protein: 21.6, fat: 1.5, carbs: 0.2 } },
  { name: 'Говядина постная', per100g: { calories: 158, protein: 22.2, fat: 7.1, carbs: 0 } },
  { name: 'Свинина нежирная', per100g: { calories: 164, protein: 19.4, fat: 9.2, carbs: 0 } },
  { name: 'Лосось / Сёмга', per100g: { calories: 208, protein: 20.4, fat: 13.4, carbs: 0 } },
  { name: 'Тунец консервированный в собств. соку', per100g: { calories: 96, protein: 21.0, fat: 0.8, carbs: 0 } },
  { name: 'Треска филе', per100g: { calories: 78, protein: 17.7, fat: 0.7, carbs: 0 } },
  { name: 'Креветки отварные', per100g: { calories: 95, protein: 20.5, fat: 1.1, carbs: 0.3 } },
  { name: 'Яйцо куриное (1 шт ~55г)', per100g: { calories: 155, protein: 12.6, fat: 11.5, carbs: 0.7 } },
  { name: 'Яичный белок', per100g: { calories: 48, protein: 11.1, fat: 0.2, carbs: 0.7 } },
  { name: 'Творог 5%', per100g: { calories: 121, protein: 17.2, fat: 5.0, carbs: 1.8 } },
  { name: 'Творог 0% обезжиренный', per100g: { calories: 71, protein: 16.5, fat: 0.2, carbs: 1.3 } },
  { name: 'Творог 9%', per100g: { calories: 159, protein: 16.7, fat: 9.0, carbs: 2.0 } },
  { name: 'Молоко 2.5%', per100g: { calories: 52, protein: 2.9, fat: 2.5, carbs: 4.7 } },
  { name: 'Молоко 3.2%', per100g: { calories: 60, protein: 2.9, fat: 3.2, carbs: 4.7 } },
  { name: 'Кефир 1%', per100g: { calories: 40, protein: 3.0, fat: 1.0, carbs: 4.0 } },
  { name: 'Греческий йогурт 2%', per100g: { calories: 66, protein: 8.0, fat: 2.0, carbs: 3.8 } },
  { name: 'Сыр твёрдый (Российский / Гауда)', per100g: { calories: 356, protein: 23.2, fat: 28.5, carbs: 0 } },
  { name: 'Сыр Моцарелла', per100g: { calories: 280, protein: 22.0, fat: 20.0, carbs: 2.2 } },
  { name: 'Сметана 15%', per100g: { calories: 158, protein: 2.6, fat: 15.0, carbs: 3.0 } },
  { name: 'Масло сливочное 82.5%', per100g: { calories: 748, protein: 0.5, fat: 82.5, carbs: 0.8 } },
  { name: 'Масло оливковое', per100g: { calories: 884, protein: 0, fat: 100, carbs: 0 } },
  { name: 'Масло подсолнечное', per100g: { calories: 884, protein: 0, fat: 100, carbs: 0 } },
  { name: 'Гречка (сухая крупа)', per100g: { calories: 330, protein: 12.6, fat: 3.3, carbs: 62.1 } },
  { name: 'Гречка (варёная на воде)', per100g: { calories: 110, protein: 4.2, fat: 1.1, carbs: 21.3 } },
  { name: 'Овсянка / Геркулес (сухая)', per100g: { calories: 352, protein: 12.3, fat: 6.2, carbs: 61.8 } },
  { name: 'Овсяная каша на воде', per100g: { calories: 88, protein: 3.0, fat: 1.7, carbs: 15.0 } },
  { name: 'Рис белый (сухой)', per100g: { calories: 344, protein: 6.7, fat: 0.7, carbs: 78.9 } },
  { name: 'Рис (варёный)', per100g: { calories: 116, protein: 2.2, fat: 0.3, carbs: 25.0 } },
  { name: 'Макароны твёрдых сортов (сухие)', per100g: { calories: 350, protein: 12.5, fat: 1.5, carbs: 71.0 } },
  { name: 'Макароны (варёные)', per100g: { calories: 131, protein: 5.0, fat: 0.6, carbs: 26.0 } },
  { name: 'Картофель отварной', per100g: { calories: 82, protein: 2.0, fat: 0.4, carbs: 16.7 } },
  { name: 'Хлеб цельнозерновой', per100g: { calories: 228, protein: 8.5, fat: 2.2, carbs: 43.0 } },
  { name: 'Хлеб белый / Батон', per100g: { calories: 265, protein: 7.5, fat: 2.9, carbs: 50.9 } },
  { name: 'Лаваш армянский тонкий', per100g: { calories: 236, protein: 7.9, fat: 1.0, carbs: 47.6 } },
  { name: 'Банан', per100g: { calories: 89, protein: 1.1, fat: 0.3, carbs: 22.8 } },
  { name: 'Яблоко', per100g: { calories: 52, protein: 0.3, fat: 0.2, carbs: 13.8 } },
  { name: 'Апельсин', per100g: { calories: 47, protein: 0.9, fat: 0.1, carbs: 11.8 } },
  { name: 'Авокадо', per100g: { calories: 160, protein: 2.0, fat: 14.7, carbs: 8.5 } },
  { name: 'Огурец свежий', per100g: { calories: 15, protein: 0.7, fat: 0.1, carbs: 3.6 } },
  { name: 'Помидор свежий', per100g: { calories: 18, protein: 0.9, fat: 0.2, carbs: 3.9 } },
  { name: 'Капуста брокколи', per100g: { calories: 34, protein: 2.8, fat: 0.4, carbs: 6.6 } },
  { name: 'Морковь свежая', per100g: { calories: 41, protein: 0.9, fat: 0.2, carbs: 9.6 } },
  { name: 'Орехи грецкие', per100g: { calories: 654, protein: 15.2, fat: 65.2, carbs: 7.0 } },
  { name: 'Миндаль', per100g: { calories: 579, protein: 21.2, fat: 49.9, carbs: 9.5 } },
  { name: 'Арахисовая паста', per100g: { calories: 588, protein: 25.0, fat: 50.0, carbs: 14.0 } },
  { name: 'Протеин сывороточный (порошок)', per100g: { calories: 390, protein: 78.0, fat: 5.0, carbs: 7.0 } },
  { name: 'Мёд', per100g: { calories: 304, protein: 0.3, fat: 0, carbs: 82.4 } },
  { name: 'Шоколад тёмный 70%', per100g: { calories: 540, protein: 7.8, fat: 35.0, carbs: 45.0 } },
];

export function matchCommonFoods(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const starts = [];
  const contains = [];
  for (const item of COMMON_FOODS_RU) {
    // Ищем и по русскому названию, и по переводу; показываем на языке интерфейса
    const names = [item.name.toLowerCase(), t(item.name).toLowerCase()];
    const hit = { ...item, name: t(item.name), code: '', brand: 'База продуктов' };
    if (names.some((n) => n.startsWith(q))) starts.push(hit);
    else if (names.some((n) => n.includes(q))) contains.push(hit);
  }
  return [...starts, ...contains].slice(0, 6);
}
