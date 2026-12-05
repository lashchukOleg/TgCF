import { localDateStr } from './date';

const LOCAL_KEY = 'fitmini_local_state_v1';
const LOCAL_API_KEY = 'fitmini_gemini_key';
const LOCAL_GEMINI_MODEL_KEY = 'fitmini_gemini_model';

function getTgWebApp() {
  return typeof window !== 'undefined' ? window.Telegram?.WebApp : null;
}

export function isTelegramServerless() {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname || '';
  const isTgCloudHost = host.endsWith('.tgcloud.ai') || host.endsWith('.tgcloud.app');
  return isTgCloudHost && Boolean(getTgWebApp()?.Serverless?.call);
}

export function isTelegramCloudStorage() {
  const tg = getTgWebApp();
  return Boolean(tg?.CloudStorage && (tg.isVersionAtLeast ? tg.isVersionAtLeast('6.9') : true));
}

export function initTelegramUi() {
  const tg = getTgWebApp();
  if (!tg) return;
  tg.ready();
  tg.expand?.();
  // Шапка и фон Telegram в цвет страницы приложения — без «шва» сверху.
  if (tg.isVersionAtLeast?.('6.1')) {
    try {
      tg.setHeaderColor?.('secondary_bg_color');
      tg.setBackgroundColor?.('secondary_bg_color');
    } catch {
      // старые клиенты могут не поддерживать — не критично
    }
  }
}

export function getLocalGeminiKey() {
  return localStorage.getItem(LOCAL_API_KEY) || '';
}

export function setLocalGeminiKey(key) {
  if (!key) localStorage.removeItem(LOCAL_API_KEY);
  else localStorage.setItem(LOCAL_API_KEY, key.trim());
  localStorage.removeItem(LOCAL_GEMINI_MODEL_KEY);
}

function cloudGet(key) {
  const cs = getTgWebApp()?.CloudStorage;
  if (!cs || !isTelegramCloudStorage()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 800);
    try {
      cs.getItem(key, (err, val) => {
        clearTimeout(timer);
        if (err || !val) resolve(null);
        else {
          try {
            resolve(JSON.parse(val));
          } catch {
            resolve(null);
          }
        }
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

function cloudSet(key, value) {
  const cs = getTgWebApp()?.CloudStorage;
  if (!cs || !isTelegramCloudStorage()) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(), 600);
    try {
      const str = JSON.stringify(value);
      if (str.length <= 4096) {
        cs.setItem(key, str, () => {
          clearTimeout(timer);
          resolve();
        });
      } else {
        clearTimeout(timer);
        resolve();
      }
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

function loadLocalState() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        profile: parsed.profile || {
          dailyCalorieGoal: 2200,
          proteinGoal: 150,
          fatGoal: 70,
          carbsGoal: 230,
          goalMode: 'maintain',
          activePresetId: 'upper_lower',
          currentWeek: 1,
        },
        foods: Array.isArray(parsed.foods) ? parsed.foods : [],
        workouts: Array.isArray(parsed.workouts) ? parsed.workouts : [],
        customFoods: Array.isArray(parsed.customFoods) ? parsed.customFoods : [],
        customPrograms: parsed.customPrograms || {},
        calendarWorkouts: Array.isArray(parsed.calendarWorkouts) ? parsed.calendarWorkouts : [],
      };
    }
  } catch {
    // ignore corrupted localStorage
  }
  return {
    profile: {
      dailyCalorieGoal: 2200,
      proteinGoal: 150,
      fatGoal: 70,
      carbsGoal: 230,
      goalMode: 'maintain',
      activePresetId: 'upper_lower',
      currentWeek: 1,
    },
    foods: [],
    workouts: [],
    customFoods: [],
    customPrograms: {},
    calendarWorkouts: [],
  };
}

function saveLocalState(state) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
}

export function getCalendarWorkouts() {
  return loadLocalState().calendarWorkouts || [];
}

export async function addCalendarWorkout(entry) {
  const state = loadLocalState();
  const item = { ...entry, id: entry.id || Date.now() + Math.floor(Math.random() * 1000) };
  state.calendarWorkouts = [...(state.calendarWorkouts || []), item];
  saveLocalState(state);
  cloudSet('fitmini_calendar_workouts', state.calendarWorkouts);
  return item;
}

export async function deleteCalendarWorkout(id) {
  const state = loadLocalState();
  state.calendarWorkouts = (state.calendarWorkouts || []).filter((w) => w.id !== id);
  saveLocalState(state);
  cloudSet('fitmini_calendar_workouts', state.calendarWorkouts);
}

export function getCustomPrograms() {
  return loadLocalState().customPrograms || {};
}

export async function saveCustomProgramDays(presetId, days) {
  const state = loadLocalState();
  state.customPrograms = { ...(state.customPrograms || {}), [presetId]: days };
  saveLocalState(state);
  cloudSet('fitmini_custom_programs', state.customPrograms);
}

export async function resetCustomProgramDays(presetId) {
  const state = loadLocalState();
  if (state.customPrograms) {
    delete state.customPrograms[presetId];
    saveLocalState(state);
    cloudSet('fitmini_custom_programs', state.customPrograms);
  }
}

export function getCustomFoods() {
  return loadLocalState().customFoods || [];
}

export async function saveCustomFood(food) {
  const state = loadLocalState();
  const cleanName = String(food?.name || '').trim();
  if (!cleanName) return;
  const entry = {
    code: '',
    name: cleanName,
    brand: 'Моё',
    per100g: {
      calories: Math.round(Number(food.calories) || 0),
      protein: Number((Number(food.protein) || 0).toFixed(1)),
      fat: Number((Number(food.fat) || 0).toFixed(1)),
      carbs: Number((Number(food.carbs) || 0).toFixed(1)),
    },
  };
  const filtered = state.customFoods.filter(
    (f) => f.name.toLowerCase() !== cleanName.toLowerCase()
  );
  state.customFoods = [entry, ...filtered].slice(0, 60);
  saveLocalState(state);
  cloudSet('fitmini_custom_foods', state.customFoods);
}

async function discoverFlashModels(apiKey) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
  );
  if (!res.ok) return [];
  const data = await res.json();
  const models = (data.models || []).filter(
    (m) =>
      Array.isArray(m.supportedGenerationMethods) &&
      m.supportedGenerationMethods.includes('generateContent') &&
      m.name?.includes('gemini') &&
      m.name?.includes('flash') &&
      !m.name?.includes('tts')
  );
  const nonLite = models.filter((m) => !m.name.includes('lite'));
  const lite = models.filter((m) => m.name.includes('lite'));
  return [...nonLite, ...lite].map((m) => m.name.replace(/^models\//, ''));
}

async function postGeminiGenerate(apiKey, modelName, parts, systemInstruction) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
  });
}

async function callDirectGemini(parts, systemInstruction) {
  const apiKey = getLocalGeminiKey();
  if (!apiKey) {
    throw new Error(
      'Укажите Gemini API ключ в настройках (иконка шестерёнки) — он сохранится локально.'
    );
  }

  const cached = localStorage.getItem(LOCAL_GEMINI_MODEL_KEY);
  let candidates = cached ? [cached] : ['gemini-2.5-flash'];
  let res = await postGeminiGenerate(apiKey, candidates[0], parts, systemInstruction);

  if (res.status === 404 || res.status === 503 || res.status === 429) {
    const discovered = await discoverFlashModels(apiKey);
    const fallbacks = discovered.filter((m) => m !== candidates[0]);
    for (const nextModel of fallbacks.slice(0, 3)) {
      res = await postGeminiGenerate(apiKey, nextModel, parts, systemInstruction);
      if (res.ok) {
        localStorage.setItem(LOCAL_GEMINI_MODEL_KEY, nextModel);
        break;
      }
    }
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Gemini API (${res.status}): ${errBody.slice(0, 120)}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Пустой ответ от Gemini');
  return JSON.parse(text);
}

// Эндпоинты, которым важен «сегодняшний» день: передаём локальную дату клиента,
// иначе сервер/фолбэк берут UTC и после полуночи по Москве показывают вчерашний дневник.
const DATE_AWARE_ENDPOINTS = new Set(['getState', 'addFoodLogs', 'updateFoodLog', 'deleteFoodLog']);

export function callServerless(endpoint, rawPayload = {}) {
  const payload = DATE_AWARE_ENDPOINTS.has(endpoint)
    ? { date: localDateStr(), ...rawPayload }
    : rawPayload;
  const tg = getTgWebApp();
  if (isTelegramServerless() && tg?.Serverless?.call) {
    return new Promise((resolve, reject) => {
      tg.Serverless.call(endpoint, { ...payload, clientApiKey: getLocalGeminiKey() }, (err, res) => {
        if (err) reject(new Error(err.message || 'Serverless error'));
        else resolve(res);
      });
    });
  }

  return handleClientFallback(endpoint, payload);
}

async function handleClientFallback(endpoint, payload) {
  const state = loadLocalState();
  const today = payload?.date || localDateStr();

  switch (endpoint) {
    case 'getState': {
      if (isTelegramCloudStorage()) {
        const [cProfile, cFoods, cWorkouts, cCustom, cPrograms, cCal] = await Promise.all([
          cloudGet('fitmini_profile'),
          cloudGet(`fitmini_foods_${today}`),
          cloudGet('fitmini_workouts'),
          cloudGet('fitmini_custom_foods'),
          cloudGet('fitmini_custom_programs'),
          cloudGet('fitmini_calendar_workouts'),
        ]);
        if (cProfile) state.profile = cProfile;
        if (Array.isArray(cFoods)) {
          state.foods = [...state.foods.filter((f) => f.date !== today), ...cFoods];
        }
        if (Array.isArray(cWorkouts)) state.workouts = cWorkouts;
        if (Array.isArray(cCustom)) state.customFoods = cCustom;
        if (cPrograms && typeof cPrograms === 'object') state.customPrograms = cPrograms;
        if (Array.isArray(cCal)) state.calendarWorkouts = cCal;
        saveLocalState(state);
      }
      return {
        profile: state.profile,
        foods: state.foods.filter((f) => f.date === today),
        workouts: state.workouts,
      };
    }
    case 'updateProfile':
      state.profile = { ...state.profile, ...payload };
      saveLocalState(state);
      cloudSet('fitmini_profile', state.profile);
      return state.profile;
    case 'addFoodLogs': {
      const items = Array.isArray(payload.items) ? payload.items : [payload];
      // Монотонные id: Date.now() + idx давал совпадения при добавлениях в ту же миллисекунду
      const maxId = state.foods.reduce((m, f) => Math.max(m, Number(f.id) || 0), 0);
      const firstId = Math.max(Date.now(), maxId + 1);
      const inserted = items.map((item, idx) => ({
        ...item,
        id: firstId + idx,
        date: item.date || today,
      }));
      state.foods.push(...inserted);
      saveLocalState(state);
      cloudSet(
        `fitmini_foods_${today}`,
        state.foods.filter((f) => f.date === today)
      );
      return { inserted };
    }
    case 'updateFoodLog': {
      const idx = state.foods.findIndex((f) => f.id === payload.id);
      if (idx >= 0) {
        state.foods[idx] = {
          ...state.foods[idx],
          grams: payload.grams,
          calories: payload.calories,
          protein: payload.protein,
          fat: payload.fat,
          carbs: payload.carbs,
        };
        saveLocalState(state);
        cloudSet(
          `fitmini_foods_${today}`,
          state.foods.filter((f) => f.date === today)
        );
      }
      return { updatedId: payload.id };
    }
    case 'deleteFoodLog': {
      state.foods = state.foods.filter((f) => f.id !== payload.id);
      saveLocalState(state);
      cloudSet(
        `fitmini_foods_${today}`,
        state.foods.filter((f) => f.date === today)
      );
      return { deletedId: payload.id };
    }
    case 'saveWorkoutLog': {
      const idx = state.workouts.findIndex(
        (w) =>
          w.presetId === payload.presetId &&
          w.weekNumber === payload.weekNumber &&
          w.dayKey === payload.dayKey &&
          w.exerciseId === payload.exerciseId
      );
      if (idx >= 0) state.workouts[idx] = { ...state.workouts[idx], ...payload };
      else state.workouts.push({ ...payload, id: Date.now() });
      saveLocalState(state);
      cloudSet('fitmini_workouts', state.workouts);
      return payload;
    }
    case 'analyzeFoodPhoto':
      return callDirectGemini(
        [
          { inlineData: { mimeType: payload.mimeType || 'image/jpeg', data: payload.imageBase64 } },
          {
            text:
              'Проанализируй блюдо на фото для трекера калорий. ' +
              'Верни JSON: { "items": [ { "name": "Название", "grams": 150, "calories": 250, "protein": 15, "fat": 8, "carbs": 25 } ], "note": "пояснение" }',
          },
        ],
        'Ты нутрициолог. Отвечай строго валидным JSON на русском языке.'
      );
    case 'parseVoiceFood': {
      const parts = [];
      if (payload.audioBase64) {
        parts.push({
          inlineData: { mimeType: payload.mimeType || 'audio/webm', data: payload.audioBase64 },
        });
      }
      parts.push({
        text:
          (payload.transcript ? `Текст: "${payload.transcript}". ` : 'Распознай речь из аудио. ') +
          'Разбери продукты/ингредиенты блюда в JSON: { "transcript": "текст", "items": [ { "name": "Продукт", "grams": 100, "calories": 150, "protein": 10, "fat": 5, "carbs": 15 } ] }',
      });
      return callDirectGemini(
        parts,
        'Ты нутрициолог. Отвечай строго валидным JSON на русском языке.'
      );
    }
    case 'parseVoiceWorkout': {
      const parts = [];
      if (payload.audioBase64) {
        parts.push({
          inlineData: { mimeType: payload.mimeType || 'audio/webm', data: payload.audioBase64 },
        });
      }
      parts.push({
        text:
          (payload.transcript ? `Текст: "${payload.transcript}". ` : 'Распознай речь из аудио. ') +
          'Разбери тренировку пользователя: упражнения, подходы, вес в кг и повторения. ' +
          'Верни JSON: { "exercises": [ { "name": "Жим гантелей лёжа", "sets": [ { "weightKg": 20, "reps": 10 } ] } ], "notes": "" }.',
      });
      return callDirectGemini(
        parts,
        'Ты фитнес-тренер. Отвечай строго валидным JSON на русском языке.'
      );
    }
    default:
      throw new Error(`Unknown endpoint: ${endpoint}`);
  }
}
