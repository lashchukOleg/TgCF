import { api, db } from 'sdk';
import { appConfig } from '../schema.js';

export default async function (event) {
  const message = event.message;
  if (!message || !message.text) return;

  const chatId = message.chat.id;
  const text = message.text.trim();

  if (text === '/start') {
    await api.sendMessage({
      chat_id: chatId,
      text:
        'Привет! Это твой минималистичный трекер калорий и научный планировщик тренировок.\n\n' +
        '• Поиск продуктов (Open Food Facts) + сканер штрихкода\n' +
        '• Голосовой ввод блюд и сканирование по фото с деталями (Gemini AI)\n' +
        '• Планировщик тренировок с прогрессией нагрузок и разгрузочными неделями (deload)\n' +
        '• Список задач с голосовым вводом — «завтра купить молоко» сам станет задачей со сроком\n\n' +
        'Нажми кнопку ниже, чтобы открыть приложение:',
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: 'Открыть трекер',
              web_app: { url: event.appUrl || 'https://app.tgcloud.ai/' },
            },
          ],
        ],
      },
    });
    return;
  }

  if (text.startsWith('/setkey ')) {
    const key = text.slice('/setkey '.length).trim();
    if (!key) {
      await api.sendMessage({
        chat_id: chatId,
        text: 'Использование: /setkey ВАШ_GEMINI_API_KEY',
      });
      return;
    }

    await db
      .insert(appConfig)
      .values({ key: 'gemini_api_key', value: key })
      .onConflictDoUpdate({
        target: appConfig.key,
        set: { value: key },
      })
      .run();

    await api.sendMessage({
      chat_id: chatId,
      text: 'Gemini API ключ сохранён в облачной базе SQLite. Фото и голос готовы к работе!',
    });
  }
}
