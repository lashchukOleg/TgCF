// Промпты и JSON-схемы для распознавания еды и тренировок через Gemini.
// Схема (responseSchema) заставляет модель вернуть ровно нужные поля — без разбора «свободного» текста.

import { LIMITS, sanitizeFoodItem } from './limits';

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
              : 'В аудио пользователь по-русски перечисляет, что съел. Распознай речь и запиши её в transcript. ') +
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
        'Ты фитнес-тренер и помогаешь вести дневник тренировок. Названия упражнений — по-русски, стандартные ' +
        '(«Жим штанги лёжа», «Приседания со штангой», «Тяга верхнего блока»). Отвечай строго по JSON-схеме.',
      schema: WORKOUT_SCHEMA,
      parts: [
        ...media('audio/webm'),
        {
          text:
            (transcript
              ? `Пользователь описал тренировку: «${transcript.slice(0, 1000)}». `
              : 'В аудио пользователь по-русски описывает тренировку. ') +
            'Разбери упражнения и подходы: вес в кг и повторения. ' +
            '«3 по 10 с 60» — это три отдельных подхода по 10 повторений с 60 кг. ' +
            'Без веса (свой вес) — weightKg = 0. Самочувствие и прочее — в notes.',
        },
      ],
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
