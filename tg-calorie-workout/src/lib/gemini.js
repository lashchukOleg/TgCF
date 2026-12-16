import { t } from '../i18n';
// Клиент Gemini API (Google AI Studio) для прямых запросов из приложения.
// Главное: таймаут, понятные ошибки, выбор живой модели, без «размышлений» (быстрее),
// структурированный JSON-ответ по схеме.

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const MODEL_CACHE_KEY = 'fitmini_gemini_model';
const DEFAULT_MODEL = 'gemini-2.5-flash';
export const GENERATE_TIMEOUT_MS = 45000;
const LIST_TIMEOUT_MS = 10000;
const TEST_TIMEOUT_MS = 15000;

export class GeminiError extends Error {
  constructor(message, { status = 0, kind = 'unknown', retryWithOtherModel = false } = {}) {
    super(message);
    this.name = 'GeminiError';
    this.status = status;
    this.kind = kind;
    this.retryWithOtherModel = retryWithOtherModel;
  }
}

/** HTTP-ответ Gemini → понятная ошибка на русском */
export function explainGeminiError(status, bodyText = '') {
  const body = String(bodyText || '');
  const has = (re) => re.test(body);

  if (has(/location is not supported/i)) {
    return new GeminiError(
      t('Gemini недоступен из вашего региона — Google ограничивает доступ к API. Включите VPN на телефоне и повторите.'),
      { status, kind: 'location' }
    );
  }
  if (has(/API_KEY_INVALID|API key not valid/i)) {
    return new GeminiError(t('Ключ Gemini недействителен — проверьте, что скопировали его полностью (начинается с AIza…).'), {
      status,
      kind: 'key',
    });
  }
  if (status === 403) {
    return new GeminiError(t('У ключа нет доступа к Gemini API — создайте ключ заново в Google AI Studio.'), {
      status,
      kind: 'key',
    });
  }
  if (status === 429) {
    return new GeminiError(t('Лимит бесплатных запросов Gemini исчерпан — подождите минуту и повторите.'), {
      status,
      kind: 'quota',
      retryWithOtherModel: true,
    });
  }
  if (status === 404 || has(/is not found|not supported for generateContent/i)) {
    return new GeminiError(t('Модель Gemini недоступна — подбираем другую.'), {
      status,
      kind: 'model',
      retryWithOtherModel: true,
    });
  }
  if (status >= 500) {
    return new GeminiError(t('Gemini сейчас перегружен — попробуйте ещё раз через минуту.'), {
      status,
      kind: 'server',
      retryWithOtherModel: true,
    });
  }
  const short = (body.match(/"message":\s*"([^"]+)"/)?.[1] || body).slice(0, 160);
  return new GeminiError(`Gemini API (${status}): ${short}`, { status, kind: 'unknown' });
}

/** fetch с таймаутом; сеть/таймаут → понятная ошибка */
async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new GeminiError(
        t('Gemini не ответил за {v0} с. Проверьте интернет и повторите.', { v0: Math.round(timeoutMs / 1000) }),
        { kind: 'timeout' }
      );
    }
    throw new GeminiError(
      t('Нет соединения с серверами Google. Проверьте интернет и повторите.'),
      { kind: 'network' }
    );
  } finally {
    clearTimeout(timer);
  }
}

function modelVersion(name) {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}

/**
 * Список моделей для генерации: flash (не lite) → стабильные раньше preview/exp →
 * новее раньше старых; lite — в конце. Узкоспециальные (tts, image, live…) отбрасываем.
 */
export function rankFlashModels(models) {
  const skip = /tts|image|live|audio|embedding|thinking|computer|learnlm/i;
  return (models || [])
    .filter(
      (m) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        /gemini/i.test(m.name || '') &&
        /flash/i.test(m.name || '') &&
        !skip.test(m.name || '')
    )
    .map((m) => String(m.name).replace(/^models\//, ''))
    .sort((a, b) => {
      const lite = Number(/lite/.test(a)) - Number(/lite/.test(b));
      if (lite) return lite;
      const unstable = Number(/preview|exp/.test(a)) - Number(/preview|exp/.test(b));
      if (unstable) return unstable;
      return modelVersion(b) - modelVersion(a);
    });
}

export async function listFlashModels(apiKey) {
  const res = await fetchWithTimeout(
    `${API}/models?pageSize=200&key=${encodeURIComponent(apiKey)}`,
    {},
    LIST_TIMEOUT_MS
  );
  if (!res.ok) throw explainGeminiError(res.status, await res.text().catch(() => ''));
  const data = await res.json();
  return rankFlashModels(data.models);
}

// Модели, которые отвергли thinkingConfig — больше его им не шлём
const noThinkingConfig = new Set();

/** Выключаем «размышления»: для калорий они не нужны, а ответ ускоряют в разы. */
function thinkingConfigFor(model) {
  if (noThinkingConfig.has(model)) return null;
  if (/gemini-2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  if (modelVersion(model) >= 3) return { thinkingLevel: 'low' };
  return null;
}

export function buildRequestBody({ model, parts, systemInstruction, schema }) {
  const generationConfig = { temperature: 0.2, responseMimeType: 'application/json' };
  if (schema) generationConfig.responseSchema = schema;
  const thinking = thinkingConfigFor(model);
  if (thinking) generationConfig.thinkingConfig = thinking;
  return {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts }],
    generationConfig,
  };
}

async function generateOnce(apiKey, model, request, timeoutMs = GENERATE_TIMEOUT_MS) {
  const url = `${API}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const send = () =>
    fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildRequestBody({ model, ...request })),
      },
      timeoutMs
    );

  let res = await send();
  if (res.status === 400) {
    const body = await res.text().catch(() => '');
    // Модель не знает параметр «размышлений» → повторяем без него
    if (/thinking/i.test(body) && thinkingConfigFor(model)) {
      noThinkingConfig.add(model);
      res = await send();
    } else {
      throw explainGeminiError(400, body);
    }
  }
  if (!res.ok) throw explainGeminiError(res.status, await res.text().catch(() => ''));

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!text) {
    const reason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason;
    throw new GeminiError(
      reason === 'SAFETY' ? t('Gemini отказался обрабатывать этот запрос.') : t('Пустой ответ от Gemini — попробуйте ещё раз.'),
      { kind: 'empty' }
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiError(t('Gemini вернул некорректный ответ — попробуйте ещё раз.'), { kind: 'parse' });
  }
}

/** В запросе есть фото или аудио — такие данные при зависании повторно не пересылаем */
function hasMedia(parts) {
  return (parts || []).some((p) => p?.inlineData);
}

/** Зависшая модель: для лёгких текстовых запросов пробуем другую, тяжёлые фото/аудио не дублируем */
function canTryOtherModel(err, parts) {
  if (!(err instanceof GeminiError)) return false;
  if (err.retryWithOtherModel) return true;
  return err.kind === 'timeout' && !hasMedia(parts);
}

/**
 * Модель для первого запроса: запомненная рабочая, иначе лучшая из списка доступных ключу
 * (список приходит за доли секунды), и только если список не получен — DEFAULT_MODEL.
 */
async function pickFirstModel(apiKey, storage) {
  const cached = storage?.getItem(MODEL_CACHE_KEY);
  if (cached) return { first: cached, cached: true, models: null };
  try {
    const models = await listFlashModels(apiKey);
    return { first: models[0] || DEFAULT_MODEL, cached: false, models };
  } catch (err) {
    // Ошибки ключа и региона понятнее показать сразу; при прочих — пробуем модель по умолчанию
    if (err instanceof GeminiError && (err.kind === 'key' || err.kind === 'location')) throw err;
    return { first: DEFAULT_MODEL, cached: false, models: null };
  }
}

/**
 * Запрос к Gemini с автоподбором модели.
 * Тяжёлые данные (фото/аудио) не пересылаются повторно при таймауте, ошибке ключа или региона.
 */
export async function generateJson({
  apiKey,
  parts,
  systemInstruction,
  schema,
  storage = globalThis.localStorage,
  timeoutMs = GENERATE_TIMEOUT_MS,
  maxModels = 3,
}) {
  if (!apiKey) {
    throw new GeminiError(t('Укажите Gemini API ключ в настройках (шестерёнка) — он сохранится на этом устройстве.'), {
      kind: 'key',
    });
  }
  const request = { parts, systemInstruction, schema };
  const { first, cached, models } = await pickFirstModel(apiKey, storage);

  try {
    const result = await generateOnce(apiKey, first, request, timeoutMs);
    if (!cached) storage?.setItem(MODEL_CACHE_KEY, first);
    return result;
  } catch (err) {
    if (!canTryOtherModel(err, parts)) throw err;
    storage?.removeItem(MODEL_CACHE_KEY);

    let lastErr = err;
    const others = (models || (await listFlashModels(apiKey))).filter((m) => m !== first).slice(0, maxModels - 1);
    for (const model of others) {
      try {
        const result = await generateOnce(apiKey, model, request, timeoutMs);
        storage?.setItem(MODEL_CACHE_KEY, model);
        return result;
      } catch (e) {
        lastErr = e;
        if (!canTryOtherModel(e, parts)) throw e;
      }
    }
    throw lastErr;
  }
}

/**
 * Проверка подключения для экрана настроек: ключ → список моделей → короткий запрос.
 * Возвращает шаги с результатом и временем — запускается на самом телефоне.
 */
export async function testGeminiConnection(apiKey, storage = globalThis.localStorage) {
  const steps = [];
  const t0 = performance.now();
  try {
    if (!apiKey) throw new GeminiError(t('Ключ не указан.'), { kind: 'key' });
    const models = await listFlashModels(apiKey);
    steps.push({ ok: true, text: t('Ключ принят, связь с Google есть ({v0} мс)', { v0: Math.round(performance.now() - t0) }) });
    if (!models.length) throw new GeminiError(t('Для ключа не нашлось ни одной модели Flash.'), { kind: 'model' });

    const t1 = performance.now();
    storage?.removeItem(MODEL_CACHE_KEY);
    const res = await generateJson({
      apiKey,
      storage,
      // Короткий запрос: если модель молчит 15 с, она зависла — переходим к следующей
      timeoutMs: TEST_TIMEOUT_MS,
      maxModels: 4,
      systemInstruction: t('Отвечай строго JSON.'),
      parts: [{ text: t('Сколько ккал в 100 г варёной гречки? Ответь числом в поле kcal.') }],
      schema: { type: 'OBJECT', properties: { kcal: { type: 'NUMBER' } }, required: ['kcal'] },
    });
    const model = storage?.getItem(MODEL_CACHE_KEY) || models[0];
    steps.push({
      ok: true,
      text: t('Модель {model} ответила за {v1} с (гречка: {kcal} ккал)', { model, v1: ((performance.now() - t1) / 1000).toFixed(1), kcal: res.kcal }),
    });
    return { ok: true, steps };
  } catch (err) {
    steps.push({ ok: false, text: err.message || String(err) });
    return { ok: false, steps };
  }
}
