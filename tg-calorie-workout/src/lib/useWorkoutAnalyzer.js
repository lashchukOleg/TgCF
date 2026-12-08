// Хранение и автозапуск ИИ-разборов тренировок и итогов недели.
// Разборы лежат в localStorage этого устройства (в CloudStorage Telegram им не хватит 4 КБ).
// Сервера нет, поэтому проверка «пора ли» идёт, пока приложение открыто: при запуске и раз в минуту.

import { useEffect, useRef, useState } from 'react';
import { WORKOUT_PRESETS } from '../data/workoutPresets';
import { generateJson } from './gemini';
import { getCalendarWorkouts, getCustomPrograms, getLocalFoods, getLocalGeminiKey } from './tgBridge';
import {
  buildWeeklySummaryInput,
  buildWeeklySummaryRequest,
  buildWorkoutAnalysisInput,
  buildWorkoutAnalysisRequest,
  pickWeekToSummarize,
  pickWorkoutsToAnalyze,
  sanitizeWeeklySummary,
  sanitizeWorkoutAnalysis,
  weekSignature,
} from './workoutAnalysis';

const KEYS = { workout: 'fitmini_workout_analyses', week: 'fitmini_weekly_summaries' };
const EVENT = 'fitmini:analyses';
const TICK_MS = 60 * 1000;

function read(kind) {
  try {
    const v = JSON.parse(localStorage.getItem(KEYS[kind]) || '{}');
    return { items: v.items || {}, errors: v.errors || {} };
  } catch {
    return { items: {}, errors: {} };
  }
}

function write(kind, data) {
  localStorage.setItem(KEYS[kind], JSON.stringify(data));
  window.dispatchEvent(new Event(EVENT));
}

function update(kind, fn) {
  const data = read(kind);
  fn(data);
  write(kind, data);
}

export function getProgramDays(profile) {
  const preset = WORKOUT_PRESETS.find((p) => p.id === profile?.activePresetId) || WORKOUT_PRESETS[0];
  return getCustomPrograms()[preset.id] || preset.days;
}

// Один запрос за раз на тренировку/неделю — автозапуск и кнопка не дублируют друг друга
const inFlight = new Set();
const busyListeners = new Set();
function setBusy(key, on) {
  if (on) inFlight.add(key);
  else inFlight.delete(key);
  busyListeners.forEach((fn) => fn(new Set(inFlight)));
}

/** Разобрать тренировку сейчас (автоматически через час или по кнопке) */
export async function analyzeWorkout(workout, profile) {
  const key = `w:${workout.date}`;
  if (inFlight.has(key)) return;
  setBusy(key, true);
  try {
    const input = buildWorkoutAnalysisInput({
      workout,
      workouts: getCalendarWorkouts(),
      profile,
      programDays: getProgramDays(profile),
      foods: getLocalFoods(),
    });
    const res = await generateJson({ apiKey: getLocalGeminiKey(), ...buildWorkoutAnalysisRequest(input) });
    const analysis = sanitizeWorkoutAnalysis(res);
    update('workout', (d) => {
      d.items[workout.date] = { ...analysis, basedOn: workout.updatedAt || null, createdAt: new Date().toISOString() };
      delete d.errors[workout.date];
    });
  } catch (err) {
    update('workout', (d) => {
      d.errors[workout.date] = { at: Date.now(), basedOn: workout.updatedAt || null, message: err.message || String(err) };
    });
    throw err;
  } finally {
    setBusy(key, false);
  }
}

/** Собрать итог недели (воскресенье вечером автоматически или по кнопке) */
export async function summarizeWeek(weekStart, profile) {
  const key = `k:${weekStart}`;
  if (inFlight.has(key)) return;
  setBusy(key, true);
  const workouts = getCalendarWorkouts();
  const signature = weekSignature(workouts, weekStart);
  try {
    const input = buildWeeklySummaryInput({
      weekStart,
      workouts,
      profile,
      programDays: getProgramDays(profile),
      foods: getLocalFoods(),
    });
    const res = await generateJson({ apiKey: getLocalGeminiKey(), ...buildWeeklySummaryRequest(input) });
    const summary = sanitizeWeeklySummary(res);
    update('week', (d) => {
      d.items[weekStart] = { ...summary, signature, createdAt: new Date().toISOString() };
      delete d.errors[weekStart];
    });
  } catch (err) {
    update('week', (d) => {
      d.errors[weekStart] = { at: Date.now(), signature, message: err.message || String(err) };
    });
    throw err;
  } finally {
    setBusy(key, false);
  }
}

/** Фоновый планировщик: монтируется один раз в App */
export function useWorkoutAnalyzer(profile) {
  const profileRef = useRef(profile);
  profileRef.current = profile;

  useEffect(() => {
    let running = false;
    const tick = async () => {
      // Без ключа Gemini молча ждём: ошибку покажем, только если пользователь нажмёт кнопку сам
      if (running || !getLocalGeminiKey()) return;
      running = true;
      try {
        const workouts = getCalendarWorkouts();
        const w = read('workout');
        const due = pickWorkoutsToAnalyze(workouts, w.items, w.errors)[0];
        if (due) {
          await analyzeWorkout(due, profileRef.current).catch(() => {});
          return;
        }
        const k = read('week');
        const week = pickWeekToSummarize(workouts, k.items, k.errors);
        if (week) await summarizeWeek(week.weekStart, profileRef.current).catch(() => {});
      } finally {
        running = false;
      }
    };
    const first = setTimeout(tick, 3000); // не мешаем первой загрузке экрана
    const id = setInterval(tick, TICK_MS);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}

/** Разборы и итоги для интерфейса; обновляются сами, когда появляется новый */
export function useAnalyses() {
  const [state, setState] = useState(() => ({ workout: read('workout'), week: read('week'), busy: new Set(inFlight) }));
  useEffect(() => {
    const refresh = () => setState((s) => ({ ...s, workout: read('workout'), week: read('week') }));
    const onBusy = (busy) => setState((s) => ({ ...s, busy }));
    window.addEventListener(EVENT, refresh);
    busyListeners.add(onBusy);
    return () => {
      window.removeEventListener(EVENT, refresh);
      busyListeners.delete(onBusy);
    };
  }, []);
  return state;
}
