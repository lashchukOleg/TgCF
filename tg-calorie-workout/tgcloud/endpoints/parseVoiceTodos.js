import { EndpointError } from 'sdk';
import { callGeminiJson, getGeminiApiKey } from '../lib/gemini.js';
import { cleanDueDate, cleanPriority, cleanTitle } from '../lib/todos.js';

// Промпт повторяет src/lib/aiPrompts.js (TODO_ASSISTANT / todoVoiceInstruction)
const SYSTEM =
  'Ты помощник, который ведёт список дел. Разбиваешь речь на отдельные задачи. ' +
  'Каждая задача — коротко, по-русски, с заглавной буквы и с глагола («Позвонить маме», «Оплатить интернет»), без слов «надо», «нужно», «не забыть». ' +
  'Относительные сроки («завтра», «в пятницу», «через неделю», «к 15-му») переводи в дату YYYY-MM-DD; ' +
  '«в пятницу» — ближайшая пятница после сегодняшнего дня, если сегодня не пятница. Если срок не назван — dueDate пустая строка. ' +
  'priority: high — если сказано «срочно», «важно», «обязательно»; low — «когда-нибудь», «не срочно», «потом»; иначе normal. ' +
  'Отвечай строго валидным JSON.';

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

  // Дата клиента: «завтра» после полуночи по Москве не должно считаться от UTC-вчера
  const today = cleanDueDate(input?.date) || new Date().toISOString().slice(0, 10);
  const weekday = new Date(`${today}T12:00:00Z`).toLocaleDateString('ru-RU', { weekday: 'long', timeZone: 'UTC' });

  const parts = [];
  if (audioBase64) {
    parts.push({ inlineData: { mimeType: String(mimeType).split(';')[0], data: audioBase64 } });
  }
  parts.push({
    text:
      `Сегодня ${today} (${weekday}). ` +
      (transcript
        ? `Пользователь написал: «${String(transcript).slice(0, 1000)}». `
        : 'В аудио пользователь по-русски диктует дела. Распознай речь. ') +
      'Выдели каждую задачу отдельно. Верни JSON: ' +
      '{ "transcript": "распознанный текст", "items": [ { "title": "Купить молоко", "dueDate": "YYYY-MM-DD или пусто", "priority": "high|normal|low" } ] }. ' +
      'Если задач нет — пустой items.',
  });

  const res = await callGeminiJson({ apiKey, systemInstruction: SYSTEM, parts });

  const items = (Array.isArray(res?.items) ? res.items : [])
    .map((it) => ({
      title: cleanTitle(it?.title),
      dueDate: cleanDueDate(it?.dueDate) || '',
      priority: cleanPriority(it?.priority),
    }))
    .filter((it) => it.title);

  return { ...(res?.transcript ? { transcript: String(res.transcript) } : {}), items };
}
