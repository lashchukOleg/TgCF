import { table, integer, text, real } from 'sdk/db';

export const appConfig = table('app_config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const userProfiles = table('user_profiles', {
  chatId: integer('chat_id').primaryKey(),
  dailyCalorieGoal: integer('daily_calorie_goal').default(2200),
  proteinGoal: integer('protein_goal').default(150),
  fatGoal: integer('fat_goal').default(70),
  carbsGoal: integer('carbs_goal').default(230),
  activePresetId: text('active_preset_id').default('upper_lower'),
  currentWeek: integer('current_week').default(1),
  updatedAt: text('updated_at'),
});

export const foodLogs = table('food_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull(),
  date: text('date').notNull(), // YYYY-MM-DD
  mealType: text('meal_type').notNull(), // breakfast | lunch | dinner | snack
  name: text('name').notNull(),
  grams: real('grams').default(100),
  calories: real('calories').notNull(),
  protein: real('protein').default(0),
  fat: real('fat').default(0),
  carbs: real('carbs').default(0),
  source: text('source').default('manual'), // manual | openfoodfacts | barcode | photo | voice
  barcode: text('barcode'),
  createdAt: text('created_at').notNull(),
});

export const workoutLogs = table('workout_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull(),
  presetId: text('preset_id').notNull(),
  weekNumber: integer('week_number').notNull(), // 1..4
  dayKey: text('day_key').notNull(),
  exerciseId: text('exercise_id').notNull(),
  weightKg: real('weight_kg').default(0),
  reps: integer('reps').default(0),
  setsDone: integer('sets_done').default(0),
  completed: integer('completed').default(0),
  updatedAt: text('updated_at').notNull(),
});

export const todos = table('todos', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull(),
  title: text('title').notNull(),
  dueDate: text('due_date'), // YYYY-MM-DD или null
  priority: text('priority').default('normal'), // high | normal | low
  done: integer('done').default(0),
  doneAt: text('done_at'),
  createdAt: text('created_at').notNull(),
});
