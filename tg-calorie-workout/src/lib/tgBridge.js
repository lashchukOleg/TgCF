import { localDateStr } from './date';
import { MODEL_CACHE_KEY, generateJson } from './gemini';
import { buildAiRequest, sanitizeAiResult } from './aiPrompts';
import { sanitizeFoodItem, sanitizeGoals } from './limits';
import { TODO_LIMITS, sanitizeTodo } from './todos';

const LOCAL_KEY = 'fitmini_local_state_v1';
const LOCAL_API_KEY = 'fitmini_gemini_key';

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
  localStorage.removeItem(MODEL_CACHE_KEY);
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
        todos: Array.isArray(parsed.todos) ? parsed.todos : [],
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
    todos: [],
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

/** Дневник питания на этом устройстве (все дни) — для ИИ-разбора тренировок */
export function getLocalFoods() {
  return loadLocalState().foods || [];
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

const TODOS_CLOUD_KEY = 'fitmini_todos';

function saveTodos(state) {
  saveLocalState(state);
  // CloudStorage принимает до 4 КБ на ключ: если список больше, он остаётся только на устройстве
  cloudSet(TODOS_CLOUD_KEY, state.todos);
}

function nextTodoId(todos) {
  const maxId = todos.reduce((m, t) => Math.max(m, Number(t.id) || 0), 0);
  return Math.max(Date.now(), maxId + 1);
}

function callDirectGemini(task, payload) {
  return generateJson({
    apiKey: getLocalGeminiKey(),
    ...buildAiRequest(task, payload),
  }).then((res) => sanitizeAiResult(task, res));
}

// Эндпоинты, которым важен «сегодняшний» день: передаём локальную дату клиента,
// иначе сервер/фолбэк берут UTC и после полуночи по Москве показывают вчерашний дневник.
const DATE_AWARE_ENDPOINTS = new Set([
  'getState',
  'addFoodLogs',
  'updateFoodLog',
  'deleteFoodLog',
  'parseVoiceTodos', // «завтра» и «в пятницу» считаются от местной даты
]);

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
        profile: sanitizeGoals(state.profile),
        foods: state.foods.filter((f) => f.date === today).map(sanitizeFoodItem),
        workouts: state.workouts,
      };
    }
    case 'updateProfile':
      // Последний рубеж: даже если интерфейс пропустил мусор, в хранилище он не попадёт
      state.profile = sanitizeGoals({ ...state.profile, ...payload });
      saveLocalState(state);
      cloudSet('fitmini_profile', state.profile);
      return state.profile;
    case 'addFoodLogs': {
      const items = Array.isArray(payload.items) ? payload.items : [payload];
      // Монотонные id: Date.now() + idx давал совпадения при добавлениях в ту же миллисекунду
      const maxId = state.foods.reduce((m, f) => Math.max(m, Number(f.id) || 0), 0);
      const firstId = Math.max(Date.now(), maxId + 1);
      const inserted = items.map((item, idx) => ({
        ...sanitizeFoodItem(item),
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
        state.foods[idx] = sanitizeFoodItem({
          ...state.foods[idx],
          grams: payload.grams,
          calories: payload.calories,
          protein: payload.protein,
          fat: payload.fat,
          carbs: payload.carbs,
        });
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
    case 'getTodos': {
      if (isTelegramCloudStorage()) {
        const cTodos = await cloudGet(TODOS_CLOUD_KEY);
        // Список больше 4 КБ в облако не попадает — тогда там устаревшая копия, а верна локальная
        const localSynced = JSON.stringify(state.todos).length <= 4096;
        if (Array.isArray(cTodos) && localSynced) {
          state.todos = cTodos;
          saveLocalState(state);
        }
      }
      return { todos: state.todos.map(sanitizeTodo).filter(Boolean) };
    }
    case 'addTodos': {
      const items = (Array.isArray(payload.items) ? payload.items : [payload])
        .map(sanitizeTodo)
        .filter(Boolean);
      if (state.todos.length + items.length > TODO_LIMITS.maxItems) {
        throw new Error(`Не больше ${TODO_LIMITS.maxItems} задач — удалите выполненные`);
      }
      const firstId = nextTodoId(state.todos);
      const now = new Date().toISOString();
      const inserted = items.map(({ title, dueDate, priority }, idx) => ({
        id: firstId + idx,
        title,
        dueDate,
        priority,
        done: false,
        doneAt: null,
        createdAt: now,
      }));
      state.todos.push(...inserted);
      saveTodos(state);
      return { inserted };
    }
    case 'updateTodo': {
      const idx = state.todos.findIndex((t) => t.id === payload.id);
      if (idx < 0) throw new Error('Задача не найдена');
      const prev = state.todos[idx];
      const patch = {};
      for (const key of ['title', 'dueDate', 'priority', 'done']) {
        if (key in payload) patch[key] = payload[key];
      }
      const next = sanitizeTodo({ ...prev, ...patch });
      if (!next) throw new Error('Текст задачи не может быть пустым');
      if ('done' in patch && next.done !== prev.done) {
        next.doneAt = next.done ? new Date().toISOString() : null;
      }
      state.todos[idx] = next;
      saveTodos(state);
      return { todo: next };
    }
    case 'deleteTodo': {
      state.todos = state.todos.filter((t) => t.id !== payload.id);
      saveTodos(state);
      return { deletedId: payload.id };
    }
    case 'clearDoneTodos': {
      const before = state.todos.length;
      state.todos = state.todos.filter((t) => !t.done);
      saveTodos(state);
      return { deleted: before - state.todos.length };
    }
    case 'analyzeFoodPhoto':
    case 'parseVoiceFood':
    case 'parseVoiceWorkout':
      return callDirectGemini(endpoint, payload);
    case 'parseVoiceTodos':
      return callDirectGemini(endpoint, { ...payload, today: payload.date || today });
    default:
      throw new Error(`Unknown endpoint: ${endpoint}`);
  }
}
