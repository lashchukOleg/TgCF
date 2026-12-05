import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GENERATE_TIMEOUT_MS,
  MODEL_CACHE_KEY,
  buildRequestBody,
  explainGeminiError,
  generateJson,
  rankFlashModels,
  testGeminiConnection,
} from './gemini';
import { buildAiRequest, normalizeMime, sanitizeAiResult } from './aiPrompts';
import { fitSize } from './media';

function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

const answer = (obj) => jsonResponse(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
const modelsList = (...names) =>
  jsonResponse(200, { models: names.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) });

const LOCATION_BODY = '{"error":{"code":400,"message":"User location is not supported for the API use.","status":"FAILED_PRECONDITION"}}';
const KEY_BODY = '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}';

const req = { apiKey: 'AIzaTEST', systemInstruction: 'sys', parts: [{ text: 'x' }] };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('понятные ошибки Gemini', () => {
  it('регион (Россия)', () => {
    const e = explainGeminiError(400, LOCATION_BODY);
    expect(e.kind).toBe('location');
    expect(e.message).toMatch(/VPN/);
  });
  it('неверный ключ', () => expect(explainGeminiError(400, KEY_BODY).kind).toBe('key'));
  it('лимит → можно попробовать другую модель', () => {
    const e = explainGeminiError(429, '{}');
    expect(e.kind).toBe('quota');
    expect(e.retryWithOtherModel).toBe(true);
  });
  it('модель не найдена → другая модель', () => expect(explainGeminiError(404, '{}').retryWithOtherModel).toBe(true));
});

describe('выбор модели', () => {
  it('flash раньше lite, стабильные раньше preview, новые раньше старых; спец-модели отброшены', () => {
    const models = [
      'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3.0-flash-preview', 'gemini-3.0-flash',
      'gemini-2.5-flash-preview-tts', 'gemini-2.5-flash-image', 'gemini-2.5-pro', 'gemini-2.0-flash',
    ].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] }));
    expect(rankFlashModels(models)).toEqual([
      'gemini-3.0-flash', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-3.0-flash-preview', 'gemini-2.5-flash-lite',
    ]);
  });
});

describe('тело запроса', () => {
  it('JSON-схема и выключенные «размышления» для 2.5 Flash', () => {
    const body = buildRequestBody({ model: 'gemini-2.5-flash', parts: [], systemInstruction: 's', schema: { type: 'OBJECT' } });
    expect(body.generationConfig).toMatchObject({
      responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT' },
      thinkingConfig: { thinkingBudget: 0 },
    });
  });
});

describe('generateJson', () => {
  it('успех: результат разобран, модель запомнена', async () => {
    const fetch = vi.fn().mockResolvedValue(answer({ items: [] }));
    vi.stubGlobal('fetch', fetch);
    const storage = memoryStorage();
    expect(await generateJson({ ...req, storage })).toEqual({ items: [] });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(storage.getItem(MODEL_CACHE_KEY)).toBe('gemini-2.5-flash');
  });

  it('модель устарела (404) → берёт следующую из списка и запоминает её', async () => {
    const fetch = vi.fn(async (url) => {
      if (url.includes('/models?')) return modelsList('gemini-2.5-flash', 'gemini-3.0-flash');
      if (url.includes('gemini-2.5-flash:')) return jsonResponse(404, '{"error":{"message":"models/gemini-2.5-flash is not found"}}');
      return answer({ ok: 1 });
    });
    vi.stubGlobal('fetch', fetch);
    const storage = memoryStorage();
    expect(await generateJson({ ...req, storage })).toEqual({ ok: 1 });
    expect(storage.getItem(MODEL_CACHE_KEY)).toBe('gemini-3.0-flash');
  });

  it('регион не поддерживается → сразу понятная ошибка, фото не пересылается повторно', async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse(400, LOCATION_BODY));
    vi.stubGlobal('fetch', fetch);
    await expect(generateJson({ ...req, storage: memoryStorage() })).rejects.toMatchObject({ kind: 'location' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('модель не знает параметр размышлений → один повтор без него', async () => {
    const bodies = [];
    const fetch = vi.fn(async (url, opts) => {
      bodies.push(JSON.parse(opts.body));
      return bodies.length === 1
        ? jsonResponse(400, '{"error":{"message":"Unknown name \\"thinkingConfig\\""}}')
        : answer({ ok: 1 });
    });
    vi.stubGlobal('fetch', fetch);
    await generateJson({ ...req, storage: memoryStorage({ [MODEL_CACHE_KEY]: 'gemini-2.5-flash-x' }) });
    expect(bodies[0].generationConfig.thinkingConfig).toBeDefined();
    expect(bodies[1].generationConfig.thinkingConfig).toBeUndefined();
  });

  it('нет ответа 45 с → таймаут с понятным текстом, без повторов', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(
      (url, { signal }) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
        )
    );
    vi.stubGlobal('fetch', fetch);
    const p = generateJson({ ...req, storage: memoryStorage() });
    const check = expect(p).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(GENERATE_TIMEOUT_MS + 10);
    await check;
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('сеть недоступна → ошибка про интернет/VPN', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(generateJson({ ...req, storage: memoryStorage() })).rejects.toMatchObject({ kind: 'network' });
  });

  it('без ключа — запрос не отправляется', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(generateJson({ ...req, apiKey: '', storage: memoryStorage() })).rejects.toMatchObject({ kind: 'key' });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('проверка подключения в настройках', () => {
  it('рабочий ключ: два зелёных шага с моделью и временем', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (url.includes('/models?') ? modelsList('gemini-2.5-flash') : answer({ kcal: 110 }))));
    const r = await testGeminiConnection('AIzaTEST', memoryStorage());
    expect(r.ok).toBe(true);
    expect(r.steps).toHaveLength(2);
    expect(r.steps[1].text).toMatch(/gemini-2\.5-flash.*110 ккал/);
  });
  it('неверный ключ: красный шаг с объяснением', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(400, KEY_BODY)));
    const r = await testGeminiConnection('bad', memoryStorage());
    expect(r.ok).toBe(false);
    expect(r.steps.at(-1).text).toMatch(/Ключ Gemini недействителен/);
  });
});

describe('промпты и разбор ответа', () => {
  it('фото: инструкция оценивать вес порции, схема ответа, JPEG', () => {
    const r = buildAiRequest('analyzeFoodPhoto', { imageBase64: 'AAA', mimeType: 'image/jpeg' });
    expect(r.systemInstruction).toMatch(/для указанной порции, а не на 100 г/);
    expect(r.parts[1].text).toMatch(/Оцени вес каждой порции/);
    expect(r.schema.properties.items.items.required).toEqual(['name', 'grams', 'calories', 'protein', 'fat', 'carbs']);
  });

  it('голос: аудио без параметров кодека, правила порций', () => {
    const r = buildAiRequest('parseVoiceFood', { audioBase64: 'AAA', mimeType: 'audio/webm;codecs=opus' });
    expect(r.parts[0].inlineData.mimeType).toBe('audio/webm');
    expect(r.parts[1].text).toMatch(/переведи в граммы/);
    expect(normalizeMime('', 'audio/webm')).toBe('audio/webm');
  });

  it('текстовый ввод тренировки: без аудио, «3 по 10» объяснено', () => {
    const r = buildAiRequest('parseVoiceWorkout', { transcript: 'жим 60 3 по 10' });
    expect(r.parts).toHaveLength(1);
    expect(r.parts[0].text).toMatch(/жим 60 3 по 10/);
    expect(r.parts[0].text).toMatch(/три отдельных подхода/);
  });

  it('ответ чистится: строки → числа, мусор отброшен, без отрицательных', () => {
    expect(
      sanitizeAiResult('parseVoiceFood', {
        transcript: 'гречка и котлета',
        items: [
          { name: 'Гречка', grams: '200', calories: 220.4, protein: '8,04', fat: 2, carbs: 42 },
          { name: '', grams: 100, calories: 10 },
          { name: 'Котлета', grams: -5, calories: -1, protein: null, fat: 'x', carbs: 3 },
        ],
      })
    ).toEqual({
      transcript: 'гречка и котлета',
      items: [
        { name: 'Гречка', grams: 200, calories: 220, protein: 8, fat: 2, carbs: 42 },
        { name: 'Котлета', grams: 100, calories: 0, protein: 0, fat: 0, carbs: 3 },
      ],
    });
    expect(
      sanitizeAiResult('parseVoiceWorkout', { exercises: [{ name: 'Жим', sets: [{ weightKg: '60', reps: 10 }, { weightKg: 60, reps: 0 }] }, { name: 'Пусто', sets: [] }] })
    ).toEqual({ notes: '', exercises: [{ name: 'Жим', sets: [{ weightKg: 60, reps: 10 }] }] });
  });
});

describe('уменьшение фото', () => {
  it('длинная сторона ≤ 1024, пропорции сохраняются, маленькие не растягиваются', () => {
    expect(fitSize(4032, 3024, 1024)).toEqual({ width: 1024, height: 768 });
    expect(fitSize(3024, 4032, 1024)).toEqual({ width: 768, height: 1024 });
    expect(fitSize(800, 600, 1024)).toEqual({ width: 800, height: 600 });
  });
});
