import { EndpointError } from 'sdk';
import { callGeminiJson, getGeminiApiKey } from '../lib/gemini.js';

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user) throw new EndpointError('Unauthorized');

  const { transcript = '', audioBase64 = '', mimeType = 'audio/webm' } = input || {};
  if (!transcript && !audioBase64) {
    throw new EndpointError('Нет голосового сообщения или текста для разбора');
  }

  const apiKey = (await getGeminiApiKey()) || input?.clientApiKey;
  if (!apiKey) {
    throw new EndpointError(
      'Не настроен Gemini API ключ. Отправьте боту команду /setkey ВАШ_КЛЮЧ или укажите его в настройках.'
    );
  }

  const parts = [];
  if (audioBase64) {
    parts.push({
      inlineData: {
        mimeType,
        data: audioBase64,
      },
    });
  }

  parts.push({
    text:
      (transcript
        ? `Пользователь продиктовал: "${transcript}". `
        : 'Распознай речь пользователя из аудио и ') +
      'Разбери все упомянутые продукты или ингредиенты блюда, оцени их вес в граммах и КБЖУ. ' +
      'Верни JSON: { "transcript": "распознанный текст", "items": [ { "name": "Продукт", "grams": 100, "calories": 150, "protein": 10, "fat": 5, "carbs": 15 } ] }.',
  });

  return await callGeminiJson({
    apiKey,
    systemInstruction:
      'Ты точный нутрициолог. Отвечай строго валидным JSON. Все названия продуктов на русском языке.',
    parts,
  });
}
