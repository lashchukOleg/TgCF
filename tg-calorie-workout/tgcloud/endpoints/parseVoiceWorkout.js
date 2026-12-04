import { EndpointError } from 'sdk';
import { callGeminiJson, getGeminiApiKey } from '../lib/gemini.js';

// Разбор тренировки из голоса или текста в упражнения/подходы.
// Формат ответа совпадает с клиентским fallback в src/lib/tgBridge.js.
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
        ? `Пользователь описал тренировку: "${transcript}". `
        : 'Распознай речь пользователя из аудио. ') +
      'Разбери тренировку: упражнения, подходы, рабочий вес в кг и количество повторений. ' +
      'Если подходы одинаковые («3 по 10»), разверни их в отдельные элементы sets. ' +
      'Верни JSON: { "exercises": [ { "name": "Жим гантелей лёжа", "sets": [ { "weightKg": 20, "reps": 10 } ] } ], "notes": "" }.',
  });

  return await callGeminiJson({
    apiKey,
    systemInstruction:
      'Ты фитнес-тренер. Отвечай строго валидным JSON. Названия упражнений на русском языке.',
    parts,
  });
}
