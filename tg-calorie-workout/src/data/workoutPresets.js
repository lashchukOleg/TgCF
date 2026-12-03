export const SCIENTIFIC_SOURCES = [
  {
    title: 'Прогрессия нагрузок (Progressive Overload)',
    detail:
      'Систематическое увеличение веса, повторений или рабочих подходов даёт достоверно больший рост силы и гипертрофии по сравнению со статичной нагрузкой (Kassiano et al., 2026; Plotkin et al., 2022).',
  },
  {
    title: 'Модель «Фитнес–Усталость» и Deload-недели',
    detail:
      'Усталость маскирует рост силы и быстрее всего спадает при снижении объёма на 30–50% на 4–7 дней, сохраняя адаптации и вызывая суперкомпенсацию (Bosquet et al., 2007; Bell et al., 2023/2024).',
  },
  {
    title: 'Оптимальный недельный объём и частота',
    detail:
      '10–20 рабочих подходов на мышечную группу в неделю при тренировке мышцы 2 раза в неделю (Schoenfeld et al., 2016/2017).',
  },
];

export const MESOCYCLE_WEEKS = [
  {
    week: 1,
    title: 'Неделя 1 · База',
    badge: 'Умеренная',
    kind: 'base',
    rir: 3,
    description: 'Адаптация к движениям, запас 3 повторения до отказа (RIR 3).',
  },
  {
    week: 2,
    title: 'Неделя 2 · Прогрессия',
    badge: 'Прогрессия +',
    kind: 'progress',
    rir: 2,
    description: 'Добавляем +2.5–5% к весу или +1–2 повторения, RIR 2.',
  },
  {
    week: 3,
    title: 'Неделя 3 · Пик',
    badge: 'Тяжёлая',
    kind: 'heavy',
    rir: 1,
    description: 'Максимальный стимул: +1 подход в базовых упражнениях, RIR 1.',
  },
  {
    week: 4,
    title: 'Неделя 4 · Deload',
    badge: 'Лёгкая / Deload',
    kind: 'deload',
    rir: 4,
    description: 'Объём снижен на ~45%, вес -10%, RIR 4 для восстановления и суперкомпенсации.',
  },
];

export const WORKOUT_PRESETS = [
  {
    id: 'upper_lower',
    name: 'Upper / Lower (4 дня)',
    subtitle: 'Оптимально 2× в неделю на каждую группу мышц',
    days: [
      {
        key: 'upper_a',
        title: 'Пн · Верх A (Сила)',
        exercises: [
          { id: 'bench_press', name: 'Жим штанги лёжа', baseSets: 3, reps: '6–8', compound: true },
          { id: 'barbell_row', name: 'Тяга штанги в наклоне', baseSets: 3, reps: '6–8', compound: true },
          { id: 'ohp', name: 'Жим гантелей сидя', baseSets: 3, reps: '8–10', compound: true },
          { id: 'lat_pulldown', name: 'Тяга верхнего блока', baseSets: 3, reps: '10–12', compound: false },
          { id: 'lateral_raise', name: 'Махи гантелями в стороны', baseSets: 3, reps: '12–15', compound: false },
        ],
      },
      {
        key: 'lower_a',
        title: 'Вт · Низ A (Квадрицепс)',
        exercises: [
          { id: 'squat', name: 'Приседания со штангой', baseSets: 3, reps: '6–8', compound: true },
          { id: 'rdl', name: 'Румынская тяга', baseSets: 3, reps: '8–10', compound: true },
          { id: 'leg_press', name: 'Жим ногами', baseSets: 3, reps: '10–12', compound: false },
          { id: 'calf_raise', name: 'Подъём на носки стоя', baseSets: 3, reps: '12–15', compound: false },
        ],
      },
      {
        key: 'upper_b',
        title: 'Чт · Верх B (Гипертрофия)',
        exercises: [
          { id: 'incline_db', name: 'Жим гантелей на наклонной', baseSets: 3, reps: '8–12', compound: true },
          { id: 'pullups', name: 'Подтягивания / Гравитрон', baseSets: 3, reps: '8–12', compound: true },
          { id: 'cable_row', name: 'Тяга горизонтального блока', baseSets: 3, reps: '10–12', compound: false },
          { id: 'bicep_curl', name: 'Сгибания на бицепс', baseSets: 3, reps: '10–12', compound: false },
          { id: 'tricep_push', name: 'Разгибания на трицепс', baseSets: 3, reps: '10–12', compound: false },
        ],
      },
      {
        key: 'lower_b',
        title: 'Пт · Низ B (Задняя цепь)',
        exercises: [
          { id: 'hip_thrust', name: 'Ягодичный мост / Тяга', baseSets: 3, reps: '8–10', compound: true },
          { id: 'bulgarian', name: 'Болгарские выпады', baseSets: 3, reps: '8–12', compound: true },
          { id: 'leg_curl', name: 'Сгибание ног в тренажёре', baseSets: 3, reps: '10–15', compound: false },
          { id: 'plank_abs', name: 'Скручивания / Планка', baseSets: 3, reps: '12–15', compound: false },
        ],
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
        title: 'День 1 · Push (Жимовые)',
        exercises: [
          { id: 'bench_press', name: 'Жим штанги лёжа', baseSets: 3, reps: '6–8', compound: true },
          { id: 'incline_db', name: 'Жим гантелей на наклонной', baseSets: 3, reps: '8–10', compound: true },
          { id: 'ohp', name: 'Армейский жим', baseSets: 3, reps: '8–10', compound: true },
          { id: 'lateral_raise', name: 'Махи в стороны', baseSets: 3, reps: '12–15', compound: false },
          { id: 'tricep_push', name: 'Французский жим / Блок', baseSets: 3, reps: '10–12', compound: false },
        ],
      },
      {
        key: 'pull',
        title: 'День 2 · Pull (Тяговые)',
        exercises: [
          { id: 'pullups', name: 'Подтягивания / Верхний блок', baseSets: 3, reps: '8–10', compound: true },
          { id: 'barbell_row', name: 'Тяга штанги / Т-грифа', baseSets: 3, reps: '8–10', compound: true },
          { id: 'face_pull', name: 'Тяга к лицу (задняя дельта)', baseSets: 3, reps: '12–15', compound: false },
          { id: 'bicep_curl', name: 'Подъём на бицепс', baseSets: 3, reps: '10–12', compound: false },
        ],
      },
      {
        key: 'legs',
        title: 'День 3 · Legs (Ноги)',
        exercises: [
          { id: 'squat', name: 'Приседания со штангой', baseSets: 3, reps: '6–8', compound: true },
          { id: 'rdl', name: 'Румынская тяга', baseSets: 3, reps: '8–10', compound: true },
          { id: 'leg_press', name: 'Жим ногами', baseSets: 3, reps: '10–12', compound: false },
          { id: 'leg_curl', name: 'Сгибание ног', baseSets: 3, reps: '10–15', compound: false },
          { id: 'calf_raise', name: 'Икры стоя/сидя', baseSets: 3, reps: '12–15', compound: false },
        ],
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
        exercises: [
          { id: 'squat', name: 'Приседания со штангой', baseSets: 3, reps: '6–8', compound: true },
          { id: 'bench_press', name: 'Жим штанги лёжа', baseSets: 3, reps: '6–8', compound: true },
          { id: 'cable_row', name: 'Тяга горизонтального блока', baseSets: 3, reps: '10–12', compound: true },
          { id: 'lateral_raise', name: 'Махи гантелями', baseSets: 3, reps: '12–15', compound: false },
        ],
      },
      {
        key: 'fb_b',
        title: 'Ср · Full Body B',
        exercises: [
          { id: 'rdl', name: 'Румынская тяга', baseSets: 3, reps: '8–10', compound: true },
          { id: 'ohp', name: 'Жим гантелей сидя', baseSets: 3, reps: '8–10', compound: true },
          { id: 'pullups', name: 'Подтягивания / Верхний блок', baseSets: 3, reps: '8–12', compound: true },
          { id: 'bicep_curl', name: 'Бицепс + Трицепс суперсет', baseSets: 2, reps: '12–15', compound: false },
        ],
      },
      {
        key: 'fb_c',
        title: 'Пт · Full Body C',
        exercises: [
          { id: 'leg_press', name: 'Жим ногами', baseSets: 3, reps: '10–12', compound: true },
          { id: 'incline_db', name: 'Жим гантелей на наклонной', baseSets: 3, reps: '8–12', compound: true },
          { id: 'barbell_row', name: 'Тяга гантели в наклоне', baseSets: 3, reps: '8–12', compound: true },
          { id: 'calf_raise', name: 'Икры + Пресс', baseSets: 3, reps: '12–15', compound: false },
        ],
      },
    ],
  },
];

export function getTargetSets(exercise, weekNumber) {
  if (weekNumber === 4) {
    return Math.max(2, Math.round(exercise.baseSets * 0.55));
  }
  if (weekNumber === 3 && exercise.compound) {
    return exercise.baseSets + 1;
  }
  if (weekNumber === 2 && exercise.compound) {
    return exercise.baseSets;
  }
  return exercise.baseSets;
}

export function getRecommendedWeight(prevWeekWeight, weekNumber) {
  const w = Number(prevWeekWeight) || 0;
  if (w <= 0) return null;
  if (weekNumber === 4) {
    return Math.round((w * 0.9) / 2.5) * 2.5;
  }
  if (weekNumber === 2 || weekNumber === 3) {
    return Math.round((w + 2.5) / 2.5) * 2.5;
  }
  return w;
}
