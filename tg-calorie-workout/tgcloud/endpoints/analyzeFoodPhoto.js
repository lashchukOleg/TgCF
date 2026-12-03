import { EndpointError } from 'sdk';
import { callGeminiJson, getGeminiApiKey } from '../lib/gemini.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const { imageBase64, mimeType = 'image/jpeg', detailsText = '' } = input || {};
  if (!imageBase64) throw new EndpointError('Фото не передано');

  const apiKey = (await getGeminiApiKey()) || input?.clientApiKey;
  if (!apiKey) {
    throw new EndpointError(
      'Не настроен Gemini API ключ. Отправьте боту команду /setkey ВАШ_КЛЮЧ или укажите его в настройках.'
    );
  }

  const prompt = [
    'Проанализируй блюдо на фото для трекера калорий.',
    detailsText
      ? `Пользователь добавил важные детали к фото: "${detailsText}". Обязательно учти их при оценке веса, способа приготовления (масло, соус, начинка) и КБЖУ.`
      : 'Оцени состав блюда и примерный вес порции в граммах.',
    'Верни JSON формата: { "items": [ { "name": "Название на русском", "grams": 150, "calories": 250, "protein": 18, "fat": 9, "carbs": 22 } ], "note": "краткое пояснение оценки" }.',
  ].join('\n');

  const result = await callGeminiJson({
    apiKey,
    systemInstruction:
      'Ты точный нутрициолог. Отвечай строго валидным JSON без markdown-обёрток. Все названия продуктов на русском языке.',
    parts: [
      {
        inlineData: {
          mimeType,
          data: imageBase64,
        },
      },
      { text: prompt },
    ],
  });

  return result;
}
