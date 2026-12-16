// ИИ-разбор тренировок: что отдаём Gemini, как спрашиваем, как чистим ответ и когда запускаем.
// Только чистые функции — без React и хранилища (тесты: workoutAnalysis.test.js).

import {
  MESOCYCLE_WEEKS,
  WORKOUT_PRESETS,
  canonicalExerciseName,
  getMondayStr,
  getRecommendation,
  getTargetSets,
  getWeekNumberForDate,
  parseRepRange,
  resolveExerciseMeta,
} from '../data/workoutPresets';
import { inferProgramDayKey, stripWeekdayPrefix } from '../data/workoutQueue';
import { GOAL_MODES } from './nutrition';
import { addDays } from './date';
import { aiLanguageInstruction, getLang } from '../i18n';

const coachInstruction = () => (getLang() === 'ru' ? COACH : `${COACH} ${aiLanguageInstruction()}`);

/** Тренировка считается законченной через час после последнего сохранения */
export const FINISH_AFTER_MS = 60 * 60 * 1000;
/** После ошибки Gemini повторяем не раньше чем через 30 мин */
export const RETRY_AFTER_MS = 30 * 60 * 1000;
/** Старые тренировки задним числом не разбираем — только свежие */
export const ANALYZE_WITHIN_DAYS = 14;
/** Итог недели — в воскресенье с 18:00 (или при первом открытии позже) */
export const WEEKLY_SUMMARY_HOUR = 18;

const OTHER_MUSCLE = 'Другое';
const round1 = (v) => Math.round(v * 10) / 10;

/* ------------------------------------------------------------------------ */
/* Расчёты по подходам                                                       */
/* ------------------------------------------------------------------------ */

function validSets(sets) {
  return (sets || [])
    .map((s) => ({ w: Number(s.weightKg) || 0, r: Number(s.reps) || 0 }))
    .filter((s) => s.r > 0);
}

/** Оценка разового максимума по Эпли — сравнивает «60×8» и «62,5×6» на одной шкале */
export function estimate1RM(weightKg, reps) {
  const w = Number(weightKg) || 0;
  const r = Number(reps) || 0;
  if (w <= 0 || r <= 0) return null;
  return round1(r === 1 ? w : w * (1 + r / 30));
}

function exerciseStats(ex) {
  const meta = resolveExerciseMeta(ex);
  const sets = validSets(ex.sets);
  const assisted = meta.equipment === 'assisted';
  const volumeKg = assisted ? 0 : Math.round(sets.reduce((a, s) => a + s.w * s.r, 0));
  const best1RM = assisted
    ? null
    : sets.reduce((m, s) => Math.max(m, estimate1RM(s.w, s.r) || 0), 0) || null;
  return {
    meta,
    name: meta.name,
    muscle: meta.muscle || OTHER_MUSCLE,
    sets,
    volumeKg,
    best1RM,
    totalReps: sets.reduce((a, s) => a + s.r, 0),
  };
}

const fmtSets = (sets) => sets.map((s) => `${s.w}×${s.r}`).join(', ');

function weekMeta(weekNumber) {
  const m = MESOCYCLE_WEEKS.find((w) => w.week === weekNumber) || MESOCYCLE_WEEKS[0];
  return { week: m.week, type: m.badge, rir: m.rir, rule: m.description };
}

function withExercises(workouts) {
  return (workouts || []).filter((w) => Array.isArray(w.exercises) && w.exercises.some((e) => validSets(e.sets).length));
}

/** Прошлые подходы упражнения до даты (как в WorkoutTab: от новых к старым) */
function exerciseSessions(ex, workouts, beforeDate, cycleStartDate) {
  const key = canonicalExerciseName(ex);
  return withExercises(workouts)
    .filter((w) => w.date < beforeDate)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((w) => {
      const found = w.exercises.find((e) => canonicalExerciseName(e) === key);
      return found?.sets?.length
        ? { date: w.date, weekNumber: getWeekNumberForDate(cycleStartDate, w.date), sets: found.sets }
        : null;
    })
    .filter(Boolean);
}

function daysBetween(a, b) {
  return Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
}

/* ------------------------------------------------------------------------ */
/* Профиль и питание                                                         */
/* ------------------------------------------------------------------------ */

export function getProgramPreset(profile) {
  return WORKOUT_PRESETS.find((p) => p.id === profile?.activePresetId) || WORKOUT_PRESETS[0];
}

function athleteContext(profile) {
  const goal = GOAL_MODES.find((g) => g.id === profile?.goalMode);
  return {
    nutritionGoal: goal?.label || 'Поддержание',
    dailyCalorieGoal: profile?.dailyCalorieGoal ?? null,
    proteinGoalG: profile?.proteinGoal ?? null,
    program: getProgramPreset(profile).name,
  };
}

/** Итог дня по дневнику; если ничего не записано — logged: false (ИИ не должен выдумывать) */
function nutritionDay(foods, date) {
  const items = (foods || []).filter((f) => f.date === date);
  if (!items.length) return { date, logged: false };
  const sum = (k) => Math.round(items.reduce((a, f) => a + (Number(f[k]) || 0), 0));
  return { date, logged: true, kcal: sum('calories'), proteinG: sum('protein'), fatG: sum('fat'), carbsG: sum('carbs') };
}

/* ------------------------------------------------------------------------ */
/* Данные для разбора одной тренировки                                       */
/* ------------------------------------------------------------------------ */

/**
 * Всё, что Gemini получает о тренировке: сделанные подходы, план и рекомендацию на этот день,
 * прошлую тренировку тех же мышц, историю упражнений, недельный объём по мышцам за 8 недель,
 * неделю мезоцикла, питание в день тренировки и накануне, заметки.
 */
export function buildWorkoutAnalysisInput({ workout, workouts = [], profile = {}, programDays = [], foods = [] }) {
  const cycleStartDate = profile.cycleStartDate;
  const date = workout.date;
  const weekNumber = getWeekNumberForDate(cycleStartDate, date);
  const dayKey = inferProgramDayKey(workout, programDays);
  const programDay = programDays.find((d) => d.key === dayKey);

  const current = withExercises([workout])[0]?.exercises.map(exerciseStats).filter((s) => s.sets.length) || [];
  const muscles = [...new Set(current.map((e) => e.muscle))];

  const exercises = current.map((s) => {
    const sessions = exerciseSessions(s.meta, workouts, date, cycleStartDate);
    const rec = getRecommendation({ exercise: s.meta, sessions, weekNumber });
    const prevBest = sessions.reduce((m, x) => {
      const best = exerciseStats({ ...s.meta, sets: x.sets }).best1RM || 0;
      return Math.max(m, best);
    }, 0);
    return {
      name: s.name,
      muscle: s.muscle,
      equipment: s.meta.equipment,
      compound: Boolean(s.meta.compound),
      repRange: parseRepRange(s.meta.reps).join('–'),
      plannedSets: getTargetSets(s.meta, weekNumber),
      recommended:
        rec.weightKg != null ? { weightKg: rec.weightKg, reps: rec.reps, sets: rec.sets, rule: rec.hint } : { rule: rec.hint },
      done: fmtSets(s.sets),
      volumeKg: s.volumeKg,
      est1RM: s.best1RM,
      personalRecord: Boolean(s.best1RM && prevBest && s.best1RM > prevBest),
      history: sessions.slice(0, 6).map((x) => {
        const st = exerciseStats({ ...s.meta, sets: x.sets });
        return { date: x.date, mesocycleWeek: x.weekNumber, done: fmtSets(st.sets), est1RM: st.best1RM };
      }),
    };
  });

  // Прошлая тренировка каждой из тех же мышечных групп
  const earlier = withExercises(workouts)
    .filter((w) => w.date < date)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const previousSameMuscles = muscles
    .map((muscle) => {
      const prev = earlier.find((w) => w.exercises.some((e) => exerciseStats(e).muscle === muscle));
      if (!prev) return null;
      const exs = prev.exercises.map(exerciseStats).filter((e) => e.muscle === muscle && e.sets.length);
      return {
        muscle,
        date: prev.date,
        daysAgo: daysBetween(prev.date, date),
        mesocycleWeek: getWeekNumberForDate(cycleStartDate, prev.date),
        hardSets: exs.reduce((a, e) => a + e.sets.length, 0),
        volumeKg: exs.reduce((a, e) => a + e.volumeKg, 0),
        exercises: exs.map((e) => ({ name: e.name, done: fmtSets(e.sets), est1RM: e.best1RM })),
      };
    })
    .filter(Boolean);

  return {
    athlete: athleteContext(profile),
    workout: {
      date,
      programDay: programDay ? stripWeekdayPrefix(programDay.title) : null,
      mesocycle: weekMeta(weekNumber),
      notes: String(workout.notes || '').slice(0, 500),
      exercises,
      byMuscle: muscles.map((muscle) => {
        const exs = current.filter((e) => e.muscle === muscle);
        return { muscle, hardSets: exs.reduce((a, e) => a + e.sets.length, 0), volumeKg: exs.reduce((a, e) => a + e.volumeKg, 0) };
      }),
    },
    previousSameMuscles,
    weeklyMuscleTrend: weeklyMuscleTrend(workouts, muscles, getMondayStr(`${date}T12:00:00`), 8, cycleStartDate),
    nutrition: [nutritionDay(foods, addDays(date, -1)), nutritionDay(foods, date)],
  };
}

/** Подходы и тоннаж по мышцам за последние N недель (включая неделю weekStart) */
function weeklyMuscleTrend(workouts, muscles, weekStart, weeks, cycleStartDate) {
  const list = withExercises(workouts);
  const out = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const start = addDays(weekStart, -7 * i);
    const end = addDays(start, 6);
    const inWeek = list.filter((w) => w.date >= start && w.date <= end);
    const byMuscle = {};
    for (const w of inWeek) {
      for (const e of w.exercises.map(exerciseStats)) {
        if (muscles && !muscles.includes(e.muscle)) continue;
        const m = (byMuscle[e.muscle] ||= { hardSets: 0, volumeKg: 0 });
        m.hardSets += e.sets.length;
        m.volumeKg += e.volumeKg;
      }
    }
    if (inWeek.length || i === 0) {
      out.push({
        weekStart: start,
        mesocycleWeek: getWeekNumberForDate(cycleStartDate, start),
        workouts: inWeek.length,
        byMuscle,
      });
    }
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Данные для итога недели                                                   */
/* ------------------------------------------------------------------------ */

export function buildWeeklySummaryInput({ weekStart, workouts = [], profile = {}, programDays = [], foods = [] }) {
  const cycleStartDate = profile.cycleStartDate;
  const end = addDays(weekStart, 6);
  const weekWorkouts = withExercises(workouts)
    .filter((w) => w.date >= weekStart && w.date <= end)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const weekNumber = getWeekNumberForDate(cycleStartDate, weekStart);

  // Прогресс упражнений: лучший 1ПМ на этой неделе против прошлых 3 недель
  const names = new Map();
  for (const w of weekWorkouts) for (const e of w.exercises) names.set(canonicalExerciseName(e), e);
  const exerciseProgress = [...names.values()].map((ex) => {
    const best = (from, to) =>
      withExercises(workouts)
        .filter((w) => w.date >= from && w.date <= to)
        .flatMap((w) => w.exercises.filter((e) => canonicalExerciseName(e) === canonicalExerciseName(ex)))
        .reduce((m, e) => Math.max(m, exerciseStats(e).best1RM || 0), 0) || null;
    const st = exerciseStats(ex);
    return {
      name: st.name,
      muscle: st.muscle,
      thisWeekBest1RM: best(weekStart, end),
      previous3WeeksBest1RM: best(addDays(weekStart, -21), addDays(weekStart, -1)),
    };
  });

  const days = Array.from({ length: 7 }, (_, i) => nutritionDay(foods, addDays(weekStart, i))).filter((d) => d.logged);
  const avg = (k) => (days.length ? Math.round(days.reduce((a, d) => a + d[k], 0) / days.length) : null);

  return {
    athlete: athleteContext(profile),
    week: {
      start: weekStart,
      end,
      mesocycle: weekMeta(weekNumber),
      nextWeekMesocycle: weekMeta((weekNumber % 4) + 1),
      plannedWorkouts: programDays.length,
      doneWorkouts: weekWorkouts.length,
    },
    workouts: weekWorkouts.map((w) => {
      const day = programDays.find((d) => d.key === inferProgramDayKey(w, programDays));
      return {
        date: w.date,
        programDay: day ? stripWeekdayPrefix(day.title) : null,
        notes: String(w.notes || '').slice(0, 300),
        exercises: w.exercises
          .map(exerciseStats)
          .filter((e) => e.sets.length)
          .map((e) => ({ name: e.name, muscle: e.muscle, done: fmtSets(e.sets), est1RM: e.best1RM })),
      };
    }),
    muscleTrend: weeklyMuscleTrend(workouts, null, weekStart, 4, cycleStartDate),
    exerciseProgress,
    nutritionWeek: { daysLogged: days.length, avgKcal: avg('kcal'), avgProteinG: avg('proteinG') },
  };
}

/* ------------------------------------------------------------------------ */
/* Промпты и схемы ответа                                                    */
/* ------------------------------------------------------------------------ */

export const WORKOUT_VERDICTS = ['better', 'same', 'worse', 'deload'];
export const WEEK_VERDICTS = ['progress', 'stable', 'regress', 'deload'];

const MUSCLE_ITEM = {
  type: 'OBJECT',
  properties: {
    muscle: { type: 'STRING' },
    verdict: { type: 'STRING', enum: WORKOUT_VERDICTS },
    comment: { type: 'STRING', description: '1–2 предложения с цифрами' },
  },
  required: ['muscle', 'verdict', 'comment'],
};

export const WORKOUT_ANALYSIS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdict: { type: 'STRING', enum: WORKOUT_VERDICTS },
    headline: { type: 'STRING', description: 'Вывод в одну строку, до 80 символов' },
    summary: { type: 'STRING', description: '2–3 предложения: главное по сравнению с прошлым разом' },
    muscles: { type: 'ARRAY', items: MUSCLE_ITEM },
    exercises: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: { type: 'STRING' }, comment: { type: 'STRING' } },
        required: ['name', 'comment'],
      },
    },
    nextTime: { type: 'ARRAY', items: { type: 'STRING' }, description: '2–4 конкретных совета на следующую тренировку этих мышц' },
  },
  required: ['verdict', 'headline', 'summary', 'muscles', 'nextTime'],
};

export const WEEKLY_SUMMARY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdict: { type: 'STRING', enum: WEEK_VERDICTS },
    headline: { type: 'STRING', description: 'Вывод в одну строку, до 80 символов' },
    summary: { type: 'STRING', description: '3–4 предложения об итоге недели' },
    muscles: {
      type: 'ARRAY',
      items: { ...MUSCLE_ITEM, properties: { ...MUSCLE_ITEM.properties, verdict: { type: 'STRING', enum: WEEK_VERDICTS } } },
    },
    lagging: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Что отстаёт или стоит на месте' },
    nextWeek: { type: 'ARRAY', items: { type: 'STRING' }, description: '2–4 конкретных шага на следующую неделю' },
  },
  required: ['verdict', 'headline', 'summary', 'muscles', 'nextWeek'],
};

const COACH =
  'Ты опытный тренер по силовым тренировкам и разбираешь дневник клиента. Пиши по-русски, коротко, на «ты», без воды и общих фраз. ' +
  'Опирайся только на переданные данные и называй цифры (вес×повторы, подходы, тоннаж, оценка 1ПМ — est1RM). ' +
  'Правила сравнения: ' +
  '1) Сравнивай одинаковое: упражнение — с его прошлой тренировкой, мышечную группу — с прошлой тренировкой этой группы. ' +
  '2) Прогресс — это больше вес при тех же повторах, больше повторов при том же весе, рост est1RM или больше рабочих подходов при сохранении веса. ' +
  '3) Учитывай неделю мезоцикла: на разгрузке (неделя 4) снижение веса и подходов — это план, а не регресс (verdict deload); на пиковой неделе 3 допустим +1 подход. ' +
  '4) Сверяй с recommended — это план на этот день; выполнил или перевыполнил план — хорошо. ' +
  '5) У гравитрона (equipment assisted) вес — это помощь: меньше помощь = прогресс. Для упражнений со своим весом смотри на повторы. ' +
  '6) Питание упоминай только если logged = true; если калорий или белка заметно меньше цели — скажи, как это могло повлиять. ' +
  '7) Учитывай заметки и паузу между тренировками одной группы (daysAgo). ' +
  'Не ставь диагнозов; при жалобах на боль в заметках советуй снизить нагрузку и обратиться к специалисту. ' +
  'Отвечай строго по JSON-схеме.';

export function buildWorkoutAnalysisRequest(input) {
  return {
    systemInstruction: coachInstruction(),
    schema: WORKOUT_ANALYSIS_SCHEMA,
    parts: [
      {
        text:
          'Разбери тренировку и оцени, насколько она получилась по сравнению с прошлыми тренировками тех же мышечных групп. ' +
          'verdict: better — заметный прогресс, same — на уровне, worse — хуже прошлого раза, deload — разгрузочная неделя. ' +
          'В muscles — по одной записи на каждую группу из workout.byMuscle. В exercises — только упражнения, где есть что сказать. ' +
          'Данные:\n' +
          JSON.stringify(input),
      },
    ],
  };
}

export function buildWeeklySummaryRequest(input) {
  return {
    systemInstruction: coachInstruction(),
    schema: WEEKLY_SUMMARY_SCHEMA,
    parts: [
      {
        text:
          'Подведи итог тренировочной недели: выполнение плана, динамика по каждой мышечной группе за 4 недели (muscleTrend), ' +
          'прогресс упражнений (exerciseProgress), питание за неделю. Учти, какая неделя мезоцикла была и какая будет следующей ' +
          '(nextWeekMesocycle), и дай конкретные шаги на неё. verdict: progress, stable, regress или deload. Данные:\n' +
          JSON.stringify(input),
      },
    ],
  };
}

/* ------------------------------------------------------------------------ */
/* Чистка ответа                                                             */
/* ------------------------------------------------------------------------ */

const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const strList = (v, n, max) => (Array.isArray(v) ? v : []).map((s) => str(s, max)).filter(Boolean).slice(0, n);

function cleanMuscles(list, verdicts) {
  return (Array.isArray(list) ? list : [])
    .map((m) => ({
      muscle: str(m?.muscle, 40),
      verdict: verdicts.includes(m?.verdict) ? m.verdict : verdicts[1],
      comment: str(m?.comment, 400),
    }))
    .filter((m) => m.muscle && m.comment)
    .slice(0, 10);
}

export function sanitizeWorkoutAnalysis(res) {
  const d = res && typeof res === 'object' ? res : {};
  const summary = str(d.summary, 600);
  if (!summary) throw new Error('Gemini вернул пустой разбор — попробуйте ещё раз');
  return {
    verdict: WORKOUT_VERDICTS.includes(d.verdict) ? d.verdict : 'same',
    headline: str(d.headline, 100) || summary.slice(0, 80),
    summary,
    muscles: cleanMuscles(d.muscles, WORKOUT_VERDICTS),
    exercises: (Array.isArray(d.exercises) ? d.exercises : [])
      .map((e) => ({ name: str(e?.name, 80), comment: str(e?.comment, 300) }))
      .filter((e) => e.name && e.comment)
      .slice(0, 12),
    nextTime: strList(d.nextTime, 5, 300),
  };
}

export function sanitizeWeeklySummary(res) {
  const d = res && typeof res === 'object' ? res : {};
  const summary = str(d.summary, 900);
  if (!summary) throw new Error('Gemini вернул пустой итог недели — попробуйте ещё раз');
  return {
    verdict: WEEK_VERDICTS.includes(d.verdict) ? d.verdict : 'stable',
    headline: str(d.headline, 100) || summary.slice(0, 80),
    summary,
    muscles: cleanMuscles(d.muscles, WEEK_VERDICTS),
    lagging: strList(d.lagging, 5, 300),
    nextWeek: strList(d.nextWeek, 5, 300),
  };
}

/* ------------------------------------------------------------------------ */
/* Когда запускать                                                           */
/* ------------------------------------------------------------------------ */

const ms = (iso) => new Date(iso).getTime();

/** Состояние разбора тренировки: done | waiting (ещё не прошёл час) | due | failed | none */
export function analysisStatus(workout, analysis, error, now = Date.now()) {
  if (!workout || !withExercises([workout]).length) return { state: 'none' };
  // Старые записи без updatedAt автоматически не разбираются, но разбор по кнопке показываем
  if (!workout.updatedAt) return { state: analysis ? 'done' : 'none' };
  if (analysis && analysis.basedOn === workout.updatedAt) return { state: 'done' };
  const readyAt = ms(workout.updatedAt) + FINISH_AFTER_MS;
  if (now < readyAt) return { state: 'waiting', readyAt };
  if (error && error.basedOn === workout.updatedAt && now - error.at < RETRY_AFTER_MS) {
    return { state: 'failed', retryAt: error.at + RETRY_AFTER_MS, message: error.message };
  }
  return { state: 'due' };
}

/**
 * Тренировки, которые пора разобрать: прошёл час после последнего сохранения,
 * разбора нет или тренировку с тех пор меняли. Только последние 14 дней — старую историю
 * задним числом не трогаем. Старые записи без updatedAt не разбираются автоматически.
 */
export function pickWorkoutsToAnalyze(workouts, analyses = {}, errors = {}, now = Date.now()) {
  const minDate = new Date(now - ANALYZE_WITHIN_DAYS * 86400000).toISOString().slice(0, 10);
  return (workouts || [])
    .filter((w) => w.date >= minDate)
    .filter((w) => analysisStatus(w, analyses[w.date], errors[w.date], now).state === 'due')
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Подпись недели: меняется, когда добавили/изменили тренировку — тогда итог пересобирается */
export function weekSignature(workouts, weekStart) {
  const end = addDays(weekStart, 6);
  return withExercises(workouts)
    .filter((w) => w.date >= weekStart && w.date <= end)
    .map((w) => `${w.date}@${w.updatedAt || ''}`)
    .sort()
    .join('|');
}

/**
 * Неделя, для которой пора собрать итог: текущая — в воскресенье с 18:00,
 * иначе прошлая (если в воскресенье приложение не открывали). Итог собирается,
 * когда в неделе есть тренировки, последняя закончена (прошёл час) и итога ещё нет
 * или неделю с тех пор меняли.
 */
export function pickWeekToSummarize(workouts, summaries = {}, errors = {}, now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  const thisMonday = getMondayStr(date);
  const isSundayEvening = date.getDay() === 0 && date.getHours() >= WEEKLY_SUMMARY_HOUR;
  const weekStart = isSundayEvening ? thisMonday : addDays(thisMonday, -7);

  const signature = weekSignature(workouts, weekStart);
  if (!signature) return null;
  if (summaries[weekStart]?.signature === signature) return null;

  const end = addDays(weekStart, 6);
  const t = date.getTime();
  const unfinished = (workouts || []).some(
    (w) => w.date >= weekStart && w.date <= end && w.updatedAt && t - ms(w.updatedAt) < FINISH_AFTER_MS
  );
  if (unfinished) return null;

  const err = errors[weekStart];
  if (err && err.signature === signature && t - err.at < RETRY_AFTER_MS) return null;
  return { weekStart, signature };
}
