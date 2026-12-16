// Промпты и JSON-схемы для распознавания еды и тренировок через Gemini.
// Схема (responseSchema) заставляет модель вернуть ровно нужные поля — без разбора «свободного» текста.

import { LIMITS, sanitizeFoodItem } from './limits';
import { sanitizeTodo } from './todos';
import { aiLanguageInstruction, getLang } from '../i18n';
import { EXERCISE_CATALOG } from '../data/workoutPresets';

const FOOD_ITEM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING', description: 'Название продукта или блюда на русском' },
    grams: { type: 'NUMBER', description: 'Вес порции в граммах' },
    calories: { type: 'NUMBER', description: 'Ккал для этой порции (не на 100 г)' },
    protein: { type: 'NUMBER', description: 'Белки, г, для этой порции' },
    fat: { type: 'NUMBER', description: 'Жиры, г, для этой порции' },
    carbs: { type: 'NUMBER', description: 'Углеводы, г, для этой порции' },
  },
  required: ['name', 'grams', 'calories', 'protein', 'fat', 'carbs'],
};

export const FOOD_PHOTO_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: { type: 'ARRAY', items: FOOD_ITEM_SCHEMA },
    note: { type: 'STRING', description: 'Одно короткое предложение: что сильнее всего влияет на точность оценки' },
  },
  required: ['items'],
};

export const FOOD_VOICE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING', description: 'Распознанная речь дословно' },
    items: { type: 'ARRAY', items: FOOD_ITEM_SCHEMA },
  },
  required: ['items'],
};

export const WORKOUT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    exercises: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          sets: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { weightKg: { type: 'NUMBER' }, reps: { type: 'NUMBER' } },
              required: ['weightKg', 'reps'],
            },
          },
        },
        required: ['name', 'sets'],
      },
    },
    notes: { type: 'STRING' },
  },
  required: ['exercises'],
};

export const TODO_VOICE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING', description: 'Распознанная речь дословно' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING', description: 'Задача коротко, с глагола: «Купить молоко»' },
          dueDate: { type: 'STRING', description: 'Срок YYYY-MM-DD или пустая строка, если срок не назван' },
          priority: { type: 'STRING', enum: ['high', 'normal', 'low'] },
        },
        required: ['title', 'dueDate', 'priority'],
      },
    },
  },
  required: ['items'],
};

/** Контекст дат для ИИ: «завтра», «в пятницу» считаются от сегодняшнего дня пользователя */
export function todoDateContext(today) {
  const d = new Date(`${today}T12:00:00`);
  const weekday = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ru-RU', { weekday: 'long' }) /* контекст для ИИ — всегда по-русски, как и промпт */;
  return `Сегодня ${today}${weekday ? ` (${weekday})` : ''}. `;
}

export const TODO_ASSISTANT =
  'Ты помощник, который ведёт список дел. Разбиваешь речь на отдельные задачи. ' +
  'Каждая задача — коротко, по-русски, с заглавной буквы и с глагола («Позвонить маме», «Оплатить интернет»), без слов «надо», «нужно», «не забыть». ' +
  'Относительные сроки («завтра», «в пятницу», «через неделю», «к 15-му») переводи в дату YYYY-MM-DD; ' +
  '«в пятницу» — ближайшая пятница после сегодняшнего дня, если сегодня не пятница. Если срок не назван — dueDate пустая строка. ' +
  'priority: high — если сказано «срочно», «важно», «обязательно»; low — «когда-нибудь», «не срочно», «потом»; иначе normal. ' +
  'Отвечай строго по JSON-схеме.';

/** Текст задания для разбора голосовых задач (общий для клиента и сервера) */
export function todoVoiceInstruction(transcript, today) {
  return (
    todoDateContext(today) +
    (transcript
      ? `Пользователь написал: «${String(transcript).slice(0, 1000)}». `
      : 'В аудио пользователь диктует дела. Распознай речь и запиши её в transcript. ') +
    'Выдели каждую задачу отдельным элементом items. Если в речи нет ни одной задачи — верни пустой items.'
  );
}

const NUTRITIONIST =
  'Ты опытный нутрициолог и помогаешь вести дневник калорий. ' +
  'Названия продуктов пиши по-русски, коротко и понятно («Гречка отварная», «Куриная грудка жареная»). ' +
  'КБЖУ всегда считай для указанной порции, а не на 100 г. ' +
  'Проверяй себя: калории ≈ белки×4 + жиры×9 + углеводы×4. ' +
  'Отвечай строго по JSON-схеме.';

const PORTION_RULES =
  'Если вес назван — используй его. Если названо количество (2 яйца, 3 ложки, тарелка, стакан, кусок) — переведи в граммы по типичным размерам. ' +
  'Если количество не названо — бери обычную порцию взрослого. ' +
  'Учитывай способ приготовления: жарка добавляет масло, салаты с майонезом и сметаной калорийнее.';

/** Собирает запрос к Gemini для задачи распознавания */
export function buildAiRequest(task, payload = {}) {
  const req = buildAiRequestBase(task, payload);
  // Тексты ответа (названия блюд, задачи, заметки) — на языке интерфейса
  if (getLang() !== 'ru') req.systemInstruction = `${req.systemInstruction} ${aiLanguageInstruction()}`;
  return req;
}

/** Названия упражнений: из каталога — точное русское имя (по нему ищется история), остальные — на языке интерфейса */
function workoutNamingRule() {
  if (getLang() === 'ru') {
    return 'Названия упражнений — по-русски, стандартные («Жим штанги лёжа», «Приседания со штангой», «Тяга верхнего блока»).';
  }
  return (
    'Названия упражнений: если упражнение есть в этом списке, пиши в name точно так, как в списке (по-русски): ' +
    EXERCISE_CATALOG.map((e) => `«${e.name}»`).join(', ') +
    '. Остальные упражнения называй стандартно на языке пользователя.'
  );
}

function buildAiRequestBase(task, payload = {}) {
  const transcript = String(payload.transcript || '').trim();
  const media = (fallbackMime) =>
    payload.audioBase64
      ? [{ inlineData: { mimeType: normalizeMime(payload.mimeType, fallbackMime), data: payload.audioBase64 } }]
      : [];

  if (task === 'analyzeFoodPhoto') {
    return {
      systemInstruction: NUTRITIONIST,
      schema: FOOD_PHOTO_SCHEMA,
      parts: [
        { inlineData: { mimeType: normalizeMime(payload.mimeType, 'image/jpeg'), data: payload.imageBase64 } },
        {
          text:
            'На фото еда для дневника калорий. Выдели каждое отдельное блюдо или продукт. ' +
            'Оцени вес каждой порции в граммах по видимому размеру — ориентируйся на тарелку, приборы, руку, упаковку. ' +
            'Учитывай способ приготовления и видимые соусы, масло, заправки. ' +
            (payload.hint ? `Уточнение пользователя: «${String(payload.hint).slice(0, 300)}». ` : '') +
            'Если на фото нет еды — верни пустой items и объясни в note.',
        },
      ],
    };
  }

  if (task === 'parseVoiceFood') {
    return {
      systemInstruction: NUTRITIONIST,
      schema: FOOD_VOICE_SCHEMA,
      parts: [
        ...media('audio/webm'),
        {
          text:
            (transcript
              ? `Пользователь написал, что съел: «${transcript.slice(0, 1000)}». `
              : 'В аудио пользователь перечисляет, что съел. Распознай речь и запиши её в transcript. ') +
            'Выдели каждый продукт или блюдо отдельной строкой. ' +
            PORTION_RULES +
            ' Если речь не о еде — верни пустой items.',
        },
      ],
    };
  }

  if (task === 'parseVoiceWorkout') {
    return {
      systemInstruction:
        'Ты фитнес-тренер и помогаешь вести дневник тренировок. ' + workoutNamingRule() + ' Отвечай строго по JSON-схеме.',
      schema: WORKOUT_SCHEMA,
      parts: [
        ...media('audio/webm'),
        {
          text:
            (transcript
              ? `Пользователь описал тренировку: «${transcript.slice(0, 1000)}». `
              : 'В аудио пользователь описывает тренировку. ') +
            'Разбери упражнения и подходы: вес в кг и повторения. ' +
            '«3 по 10 с 60» — это три отдельных подхода по 10 повторений с 60 кг. ' +
            'Без веса (свой вес) — weightKg = 0. Самочувствие и прочее — в notes.',
        },
      ],
    };
  }

  if (task === 'parseVoiceTodos') {
    return {
      systemInstruction: TODO_ASSISTANT,
      schema: TODO_VOICE_SCHEMA,
      parts: [...media('audio/webm'), { text: todoVoiceInstruction(transcript, payload.today) }],
    };
  }

  throw new Error(`Неизвестная задача ИИ: ${task}`);
}

/** «audio/webm;codecs=opus» → «audio/webm»: параметры кодека Gemini не принимает */
export function normalizeMime(mime, fallback) {
  const base = String(mime || '').split(';')[0].trim().toLowerCase();
  return base || fallback;
}

const num = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const r1 = (v) => Math.round(num(v) * 10) / 10;

/** Чистим ответ: числа ≥ 0 и округлены, пустые строки отброшены */
export function sanitizeAiResult(task, res) {
  const data = res && typeof res === 'object' ? res : {};
  if (task === 'parseVoiceWorkout') {
    return {
      notes: String(data.notes || ''),
      exercises: (Array.isArray(data.exercises) ? data.exercises : [])
        .filter((e) => String(e?.name || '').trim())
        .map((e) => ({
          name: String(e.name).trim(),
          sets: (Array.isArray(e.sets) ? e.sets : [])
            .map((s) => ({
              weightKg: Math.min(LIMITS.weightKg.max, r1(s?.weightKg)),
              reps: Math.min(LIMITS.reps.max, Math.round(num(s?.reps))),
            }))
            .filter((s) => s.reps > 0),
        }))
        .filter((e) => e.sets.length > 0),
    };
  }
  if (task === 'parseVoiceTodos') {
    return {
      ...(data.transcript ? { transcript: String(data.transcript) } : {}),
      items: (Array.isArray(data.items) ? data.items : [])
        .map((it) =>
          sanitizeTodo({ title: it?.title, dueDate: it?.dueDate, priority: it?.priority })
        )
        .filter(Boolean)
        .map(({ title, dueDate, priority }) => ({ title, dueDate, priority })),
    };
  }
  const items = (Array.isArray(data.items) ? data.items : [])
    .filter((it) => String(it?.name || '').trim())
    .map((it) =>
      // Подрезаем «галлюцинации» модели теми же лимитами, что и ручной ввод
      sanitizeFoodItem({
        name: String(it.name).trim(),
        grams: Math.max(1, Math.round(num(it.grams)) || 100),
        calories: Math.round(num(it.calories)),
        protein: r1(it.protein),
        fat: r1(it.fat),
        carbs: r1(it.carbs),
      })
    );
  return {
    ...(data.transcript ? { transcript: String(data.transcript) } : {}),
    ...(data.note ? { note: String(data.note) } : {}),
    items,
  };
}
