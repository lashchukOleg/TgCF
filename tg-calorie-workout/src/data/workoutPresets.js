import { localDateStr } from '../lib/date';

export const SCIENTIFIC_SOURCES = [
  {
    title: 'ACSM (2009) — Прогрессия нагрузки 2–10%',
    detail:
      'Для крупных базовых упражнений на низ тела оптимален шаг +5–10% (+2.5–5 кг), для верха тела — +2–5% (+1.25–2.5 кг) при выполнении целевых повторений с запасом.',
  },
  {
    title: 'Plotkin et al. (2022) — Двойная прогрессия',
    detail:
      'В изолирующих и лёгких упражнениях рост повторений (+1–2 повт. до верхней границы диапазона) даёт такую же гипертрофию, как и добавление веса, без перегрузки суставов.',
  },
  {
    title: 'Bosquet et al. (2007); Bell et al. (2023/2024) — Deload',
    detail:
      'Плановая разгрузочная неделя (снижение объёма на ~45% и веса на 10%) снимает накопленную усталость, сохраняя силу и вызывая суперкомпенсацию.',
  },
  {
    title: 'Schoenfeld et al. (2016/2017) — Объём и частота',
    detail:
      '10–20 рабочих подходов на мышечную группу в неделю при тренировке мышцы 2 раза в неделю.',
  },
];

export const MESOCYCLE_WEEKS = [
  {
    week: 1,
    title: 'Неделя 1 · База',
    badge: 'Умеренная',
    kind: 'base',
    rir: 3,
    description: 'Стартовые рабочие веса, запас 3 повторения до отказа (RIR 3).',
  },
  {
    week: 2,
    title: 'Неделя 2 · Прогрессия',
    badge: 'Прогрессия +',
    kind: 'progress',
    rir: 2,
    description: 'Автоматическое повышение веса в базе и +1–2 повторения в изоляции (RIR 2).',
  },
  {
    week: 3,
    title: 'Неделя 3 · Пик',
    badge: 'Тяжёлая',
    kind: 'heavy',
    rir: 1,
    description: 'Пиковый стимул: +1 подход в базовых движениях и максимальный вес цикла (RIR 1).',
  },
  {
    week: 4,
    title: 'Неделя 4 · Deload',
    badge: 'Лёгкая / Deload',
    kind: 'deload',
    rir: 4,
    description: 'Объём снижен на ~45%, вес -10%, RIR 4 для восстановления перед новым циклом.',
  },
];

// Curated catalog of exercises with muscle groups & evidence-based progression types
export const EXERCISE_CATALOG = [
  // Грудь (Push / Upper)
  { id: 'bench_press', name: 'Жим штанги лёжа', muscle: 'Грудь', baseSets: 3, reps: '6–8', compound: true, progressionType: 'upper_compound', tags: ['upper', 'push', 'full_body'] },
  { id: 'db_bench', name: 'Жим гантелей лёжа', muscle: 'Грудь', baseSets: 3, reps: '8–10', compound: true, progressionType: 'upper_compound', tags: ['upper', 'push', 'full_body'] },
  { id: 'incline_db', name: 'Жим гантелей на наклонной', muscle: 'Грудь', baseSets: 3, reps: '8–12', compound: true, progressionType: 'upper_compound', tags: ['upper', 'push', 'full_body'] },
  { id: 'dips', name: 'Отжимания на брусьях', muscle: 'Грудь', baseSets: 3, reps: '8–12', compound: true, progressionType: 'upper_compound', tags: ['upper', 'push'] },
  { id: 'pec_deck', name: 'Сведение рук в тренажёре (Бабочка)', muscle: 'Грудь', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', tags: ['upper', 'push'] },

  // Спина (Pull / Upper)
  { id: 'pullups', name: 'Подтягивания / Гравитрон', muscle: 'Спина', baseSets: 3, reps: '8–12', compound: true, progressionType: 'upper_compound', tags: ['upper', 'pull', 'full_body'] },
  { id: 'barbell_row', name: 'Тяга штанги в наклоне', muscle: 'Спина', baseSets: 3, reps: '6–10', compound: true, progressionType: 'upper_compound', tags: ['upper', 'pull', 'full_body'] },
  { id: 'lat_pulldown', name: 'Тяга верхнего блока', muscle: 'Спина', baseSets: 3, reps: '10–12', compound: true, progressionType: 'upper_compound', tags: ['upper', 'pull', 'full_body'] },
  { id: 'cable_row', name: 'Тяга горизонтального блока', muscle: 'Спина', baseSets: 3, reps: '10–12', compound: true, progressionType: 'upper_compound', tags: ['upper', 'pull', 'full_body'] },
  { id: 'db_row', name: 'Тяга гантели одной рукой', muscle: 'Спина', baseSets: 3, reps: '8–12', compound: true, progressionType: 'upper_compound', tags: ['upper', 'pull', 'full_body'] },

  // Плечи
  { id: 'ohp', name: 'Армейский жим / Жим сидя', muscle: 'Плечи', baseSets: 3, reps: '8–10', compound: true, progressionType: 'upper_compound', tags: ['upper', 'push', 'full_body'] },
  { id: 'lateral_raise', name: 'Махи гантелями в стороны', muscle: 'Плечи', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', tags: ['upper', 'push', 'full_body'] },
  { id: 'face_pull', name: 'Тяга к лицу (задняя дельта)', muscle: 'Плечи', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', tags: ['upper', 'pull'] },

  // Руки
  { id: 'bicep_curl', name: 'Сгибание рук с гантелями', muscle: 'Руки', baseSets: 3, reps: '10–12', compound: false, progressionType: 'isolation', tags: ['upper', 'pull', 'full_body'] },
  { id: 'barbell_curl', name: 'Сгибание рук со штангой', muscle: 'Руки', baseSets: 3, reps: '8–12', compound: false, progressionType: 'isolation', tags: ['upper', 'pull'] },
  { id: 'hammer_curl', name: 'Молотки', muscle: 'Руки', baseSets: 3, reps: '10–12', compound: false, progressionType: 'isolation', tags: ['upper', 'pull'] },
  { id: 'tricep_push', name: 'Разгибание рук на блоке', muscle: 'Руки', baseSets: 3, reps: '10–15', compound: false, progressionType: 'isolation', tags: ['upper', 'push', 'full_body'] },
  { id: 'tricep_db', name: 'Разгибание руки с гантелью', muscle: 'Руки', baseSets: 3, reps: '10–12', compound: false, progressionType: 'isolation', tags: ['upper', 'push'] },
  { id: 'french_press', name: 'Французский жим', muscle: 'Руки', baseSets: 3, reps: '10–12', compound: false, progressionType: 'isolation', tags: ['upper', 'push'] },

  // Ноги (Lower / Legs)
  { id: 'squat', name: 'Приседания со штангой', muscle: 'Ноги', baseSets: 3, reps: '6–8', compound: true, progressionType: 'lower_compound', tags: ['lower', 'legs', 'full_body'] },
  { id: 'rdl', name: 'Румынская тяга', muscle: 'Ноги', baseSets: 3, reps: '8–10', compound: true, progressionType: 'lower_compound', tags: ['lower', 'legs', 'full_body'] },
  { id: 'leg_press', name: 'Жим ногами', muscle: 'Ноги', baseSets: 3, reps: '10–12', compound: true, progressionType: 'lower_compound', tags: ['lower', 'legs', 'full_body'] },
  { id: 'hip_thrust', name: 'Ягодичный мост со штангой', muscle: 'Ноги', baseSets: 3, reps: '8–12', compound: true, progressionType: 'lower_compound', tags: ['lower', 'legs'] },
  { id: 'bulgarian', name: 'Болгарские выпады', muscle: 'Ноги', baseSets: 3, reps: '8–12', compound: true, progressionType: 'lower_compound', tags: ['lower', 'legs'] },
  { id: 'leg_ext', name: 'Разгибание ног в тренажёре', muscle: 'Ноги', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', tags: ['lower', 'legs'] },
  { id: 'leg_curl', name: 'Сгибание ног в тренажёре', muscle: 'Ноги', baseSets: 3, reps: '10–15', compound: false, progressionType: 'isolation', tags: ['lower', 'legs'] },
  { id: 'calf_raise', name: 'Подъём на носки (икры)', muscle: 'Ноги', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', tags: ['lower', 'legs', 'full_body'] },

  // Пресс
  { id: 'plank_abs', name: 'Скручивания / Пресс', muscle: 'Пресс', baseSets: 3, reps: '12–15', compound: false, progressionType: 'isolation', tags: ['lower', 'legs', 'full_body'] },
];

const byId = (id) => EXERCISE_CATALOG.find((e) => e.id === id);

export const WORKOUT_PRESETS = [
  {
    id: 'upper_lower',
    name: 'Upper / Lower (4 дня)',
    subtitle: 'Оптимально 2× в неделю на каждую группу мышц',
    days: [
      {
        key: 'upper_a',
        title: 'Пн · Верх A (Сила)',
        weekday: 0,
        tag: 'upper',
        exercises: ['bench_press', 'barbell_row', 'ohp', 'lat_pulldown', 'lateral_raise'].map(byId),
      },
      {
        key: 'lower_a',
        title: 'Вт · Низ A (Квадрицепс)',
        weekday: 1,
        tag: 'lower',
        exercises: ['squat', 'rdl', 'leg_press', 'calf_raise'].map(byId),
      },
      {
        key: 'upper_b',
        title: 'Чт · Верх B (Гипертрофия)',
        weekday: 3,
        tag: 'upper',
        exercises: ['incline_db', 'pullups', 'cable_row', 'bicep_curl', 'tricep_push'].map(byId),
      },
      {
        key: 'lower_b',
        title: 'Пт · Низ B (Задняя цепь)',
        weekday: 4,
        tag: 'lower',
        exercises: ['hip_thrust', 'bulgarian', 'leg_curl', 'plank_abs'].map(byId),
      },
    ],
  },
  {
    id: 'ppl',
    name: 'Push / Pull / Legs (3–6 дней)',
    subtitle: 'Классический сплит по биомеханическим паттернам',
    days: [
      {
        key: 'push',
        title: 'Пн · Push (Жимовые)',
        weekday: 0,
        tag: 'push',
        exercises: ['bench_press', 'incline_db', 'ohp', 'lateral_raise', 'tricep_push'].map(byId),
      },
      {
        key: 'pull',
        title: 'Ср · Pull (Тяговые)',
        weekday: 2,
        tag: 'pull',
        exercises: ['pullups', 'barbell_row', 'face_pull', 'bicep_curl'].map(byId),
      },
      {
        key: 'legs',
        title: 'Пт · Legs (Ноги)',
        weekday: 4,
        tag: 'legs',
        exercises: ['squat', 'rdl', 'leg_press', 'leg_curl', 'calf_raise'].map(byId),
      },
    ],
  },
  {
    id: 'full_body',
    name: 'Full Body (3 дня)',
    subtitle: 'Высокая частота стимула (3× в неделю) при коротких сессиях',
    days: [
      {
        key: 'fb_a',
        title: 'Пн · Full Body A',
        weekday: 0,
        tag: 'full_body',
        exercises: ['squat', 'bench_press', 'cable_row', 'lateral_raise'].map(byId),
      },
      {
        key: 'fb_b',
        title: 'Ср · Full Body B',
        weekday: 2,
        tag: 'full_body',
        exercises: ['rdl', 'ohp', 'pullups', 'bicep_curl'].map(byId),
      },
      {
        key: 'fb_c',
        title: 'Пт · Full Body C',
        weekday: 4,
        tag: 'full_body',
        exercises: ['leg_press', 'incline_db', 'db_row', 'calf_raise'].map(byId),
      },
    ],
  },
];

export function getTargetSets(exercise, weekNumber, prevSetsCount = null) {
  const base = Number(prevSetsCount) || exercise.baseSets || 3;
  if (weekNumber === 4) return Math.max(1, Math.round(base * 0.55));
  if (weekNumber === 3) return base + 1;
  return base;
}

function roundToStep(val, step = 2.5) {
  return Math.round(val / step) * step;
}

/**
 * Evidence-based progression calculator:
 * - lower_compound: +5% (min +2.5 kg) per week on weeks 2-3 (ACSM 2009)
 * - upper_compound: +2.5% (min +2.5 kg if >=30 kg, else +1-2 reps / +2 kg) (ACSM 2009)
 * - isolation: Double Progression (Plotkin et al. 2022) — hold weight, +1-2 reps; jump weight only on Week 3 or new cycle
 */
export function getRecommendedProgression(prevWeight, exercise, weekNumber) {
  const w = Number(prevWeight) || 0;
  if (w <= 0) return { weightKg: null, hint: '' };

  const type =
    exercise.progressionType || (exercise.compound ? 'upper_compound' : 'isolation');

  if (weekNumber === 4) {
    return {
      weightKg: Math.max(2.5, roundToStep(w * 0.9, 2.5)),
      hint: 'Deload -10% веса',
    };
  }

  if (weekNumber === 1) {
    // Starting a new cycle from previous cycle's Week 2/3 baseline
    const bump = type === 'lower_compound' ? Math.max(2.5, roundToStep(w * 0.05, 2.5)) : 2.5;
    return {
      weightKg: type === 'isolation' && w < 20 ? w : roundToStep(w + bump, 2.5),
      hint: type === 'isolation' && w < 20 ? 'Новый цикл · +1–2 повт.' : `Новый цикл · +${bump} кг`,
    };
  }

  if (type === 'lower_compound') {
    const step = w >= 60 ? roundToStep(w * 0.05, 2.5) : 2.5;
    const next = roundToStep(w + Math.max(2.5, step), 2.5);
    return { weightKg: next, hint: `База низ (+${(next - w).toFixed(1).replace('.0', '')} кг)` };
  }

  if (type === 'upper_compound') {
    if (w < 25) {
      // Lighter dumbbell compounds: +1.25/2 kg or reps first
      const next = weekNumber === 3 ? roundToStep(w + 2.5, 2.5) : w;
      return {
        weightKg: next,
        hint: next > w ? 'База верх (+2.5 кг)' : 'База верх (+1–2 повт.)',
      };
    }
    const next = roundToStep(w + 2.5, 2.5);
    return { weightKg: next, hint: 'База верх (+2.5 кг)' };
  }

  // Isolation: Double Progression (Plotkin et al., 2022)
  if (weekNumber === 3 && w >= 20) {
    const next = roundToStep(w + 2.5, 2.5);
    return { weightKg: next, hint: 'Двойная прогрессия (+2.5 кг)' };
  }
  return { weightKg: w, hint: 'Двойная прогрессия (+1–2 повт.)' };
}

export const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function getMondayStr(dateInput = new Date()) {
  const d = new Date(dateInput);
  d.setHours(12, 0, 0, 0);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return localDateStr(d);
}

export function getWeekDays(weekOffset = 0) {
  const mondayStr = getMondayStr(new Date());
  const monday = new Date(`${mondayStr}T12:00:00`);
  monday.setDate(monday.getDate() + weekOffset * 7);

  return WEEKDAY_SHORT.map((label, idx) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + idx);
    return {
      weekday: idx,
      label,
      dayNum: cur.getDate(),
      dateStr: localDateStr(cur),
    };
  });
}

export function getMesocycleForWeek(cycleStartDate, targetMondayStr) {
  const startMon = getMondayStr(cycleStartDate ? `${cycleStartDate}T12:00:00` : new Date());
  const d1 = new Date(`${startMon}T12:00:00`);
  const d2 = new Date(`${targetMondayStr}T12:00:00`);
  const diffWeeks = Math.round((d2 - d1) / (7 * 24 * 60 * 60 * 1000));
  if (diffWeeks < 0) {
    return { cycleNumber: 1, weekNumber: 1 };
  }
  const cycleNumber = Math.floor(diffWeeks / 4) + 1;
  const weekNumber = (diffWeeks % 4) + 1;
  return { cycleNumber, weekNumber };
}

const MONTHS_SHORT = ['ЯНВ.', 'ФЕВ.', 'МАРТ', 'АПР.', 'МАЙ', 'ИЮНЬ', 'ИЮЛЬ', 'АВГ.', 'СЕНТ.', 'ОКТ.', 'НОЯБ.', 'ДЕК.'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS_FULL = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

export function formatWeekRange(weekDays) {
  if (!weekDays?.length) return '';
  const first = new Date(`${weekDays[0].dateStr}T12:00:00`);
  const last = new Date(`${weekDays[weekDays.length - 1].dateStr}T12:00:00`);
  return `${first.getDate()} ${MONTHS_SHORT[first.getMonth()]} – ${last.getDate()} ${MONTHS_SHORT[last.getMonth()]}`;
}

export function formatFullDateRu(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  return `${WEEKDAYS_FULL[d.getDay()]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}
