import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Dumbbell, ListTodo, Settings, Utensils, Wifi } from 'lucide-react';
import NutritionTab from './components/NutritionTab';
import WorkoutTab from './components/WorkoutTab';
import TodoTab from './components/TodoTab';
import WorkoutSettingsSection from './components/WorkoutSettingsSection';
import { Field, Segmented, Sheet, Spinner, Toaster } from './components/ui';
import {
  callServerless,
  getLocalGeminiKey,
  initTelegramUi,
  isTelegramServerless,
  setLocalGeminiKey,
} from './lib/tgBridge';
import { localDateStr } from './lib/date';
import { testGeminiConnection } from './lib/gemini';
import { GOAL_MODES, applyCaloriesInput, switchGoalMode } from './lib/nutrition';
import { LIMITS, sanitizeFoodItem, sanitizeGoals, validateGoals } from './lib/limits';
import { haptic } from './lib/tgUi';
import { toast } from './lib/toast';
import { useWorkoutAnalyzer } from './lib/useWorkoutAnalyzer';

const TABS = [
  { id: 'nutrition', title: 'Питание', navLabel: 'Калории', icon: Utensils },
  { id: 'workout', title: 'Тренировки', navLabel: 'Тренировки', icon: Dumbbell },
  { id: 'todo', title: 'Задачи', navLabel: 'Задачи', icon: ListTodo },
];

function todayLabel() {
  const s = new Date().toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function LoadingSkeleton() {
  return (
    <div className="tab-view">
      <div className="card">
        <div className="skeleton" style={{ height: 14, width: '40%', marginBottom: 10 }} />
        <div className="skeleton" style={{ height: 30, width: '65%', marginBottom: 14 }} />
        <div className="skeleton" style={{ height: 8, marginBottom: 14 }} />
        <div className="macro-grid" style={{ marginTop: 0 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton" style={{ height: 58 }} />
          ))}
        </div>
      </div>
      <div className="card">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton" style={{ height: 36, marginBottom: 10 }} />
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState('nutrition');
  const [loading, setLoading] = useState(true);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [profile, setProfile] = useState({
    dailyCalorieGoal: 2200,
    proteinGoal: 138,
    fatGoal: 73,
    carbsGoal: 248,
    goalMode: 'maintain',
    activePresetId: 'upper_lower',
    currentWeek: 1,
  });
  const [foods, setFoods] = useState([]);
  // Через час после тренировки Gemini разбирает её сам, в воскресенье вечером — итог недели
  useWorkoutAnalyzer(profile);
  const [workouts, setWorkouts] = useState([]);

  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState('nutrition');
  const [savingSettings, setSavingSettings] = useState(false);
  const [geminiKey, setGeminiKey] = useState(() => getLocalGeminiKey());
  const [connTest, setConnTest] = useState(null); // null | 'running' | { ok, steps }
  const [goalDraft, setGoalDraft] = useState({
    dailyCalorieGoal: 2200,
    proteinGoal: 138,
    fatGoal: 73,
    carbsGoal: 248,
    goalMode: 'maintain',
  });

  // Дата, за которую показывается питание (по умолчанию — сегодня)
  const [foodDate, setFoodDate] = useState(() => localDateStr());
  const [dayLoading, setDayLoading] = useState(false);
  const foodDateRef = useRef(foodDate);
  const requestIdRef = useRef(0);

  const refreshState = useCallback(async (date = foodDateRef.current) => {
    const requestId = ++requestIdRef.current;
    try {
      const data = await callServerless('getState', { date });
      // Пользователь уже перелистнул на другой день — устаревший ответ игнорируем
      if (requestId !== requestIdRef.current) return;
      if (data.profile) {
        // Цели, сохранённые до появления лимитов (например, 1e+23 ккал), подрезаются
        const prof = sanitizeGoals(data.profile);
        const mode = prof.goalMode || 'maintain';
        setProfile({ ...prof, goalMode: mode });
        setGoalDraft({
          dailyCalorieGoal: prof.dailyCalorieGoal,
          proteinGoal: prof.proteinGoal,
          fatGoal: prof.fatGoal,
          carbsGoal: prof.carbsGoal,
          goalMode: mode,
        });
      }
      setFoods((data.foods || []).map(sanitizeFoodItem));
      setWorkouts(data.workouts || []);
    } catch (err) {
      if (requestId === requestIdRef.current) {
        toast.error(err.message || 'Не удалось загрузить данные');
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setDayLoading(false);
      }
    }
  }, []);

  function handleFoodDateChange(nextDate) {
    if (!nextDate || nextDate === foodDateRef.current) return;
    foodDateRef.current = nextDate;
    setFoodDate(nextDate);
    setDayLoading(true);
    refreshState(nextDate);
  }

  useEffect(() => {
    initTelegramUi();
    refreshState();
  }, [refreshState]);

  useEffect(() => {
    const isInputTag = (el) => {
      if (!el) return false;
      const tag = el.tagName;
      return (
        (tag === 'INPUT' && el.type !== 'file' && el.type !== 'date') ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT'
      );
    };

    const onFocusIn = (e) => {
      if (isInputTag(e.target)) setKeyboardOpen(true);
    };
    const onFocusOut = () => {
      setTimeout(() => {
        if (!isInputTag(document.activeElement)) setKeyboardOpen(false);
      }, 120);
    };
    const onViewportResize = () => {
      if (window.visualViewport) {
        const shrunk = window.visualViewport.height < window.innerHeight * 0.78;
        if (!shrunk && !isInputTag(document.activeElement)) setKeyboardOpen(false);
        else if (shrunk) setKeyboardOpen(true);
      }
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', onViewportResize);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
    };
  }, []);

  function handleGoalModeSelect(nextMode) {
    setGoalDraft(switchGoalMode(goalDraft, nextMode));
  }

  function handleCaloriesChange(val) {
    setGoalDraft(applyCaloriesInput(goalDraft, val));
  }

  async function handleTestConnection() {
    setConnTest('running');
    const result = await testGeminiConnection(geminiKey.trim());
    if (result.ok) {
      setLocalGeminiKey(geminiKey); // рабочий ключ сразу сохраняем
      haptic.success();
    } else {
      haptic.error();
    }
    setConnTest(result);
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    const firstError = Object.values(validateGoals(goalDraft))[0];
    if (firstError) {
      haptic.error();
      toast.error(firstError);
      return;
    }
    setSavingSettings(true);
    try {
      setLocalGeminiKey(geminiKey);
      const updated = await callServerless('updateProfile', goalDraft);
      setProfile((prev) => ({ ...prev, ...updated }));
      setShowSettings(false);
      toast.success('Настройки сохранены');
    } catch (err) {
      toast.error(err.message || 'Не удалось сохранить настройки');
    } finally {
      setSavingSettings(false);
    }
  }

  const goalErrors = validateGoals(goalDraft);
  const currentTab = TABS.find((t) => t.id === tab) || TABS[0];

  return (
    <div className="app">
      <Toaster />

      <header className="header">
        <div>
          <h1>{currentTab.title}</h1>
          <div className="muted">{todayLabel()}</div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            haptic.tap();
            setShowSettings(true);
          }}
          aria-label="Настройки"
        >
          <Settings size={18} />
        </button>
      </header>

      {showSettings && (
        <Sheet title="Настройки" tall onClose={() => setShowSettings(false)}>
          <div className="stack">
            <Segmented
              value={settingsTab}
              onChange={setSettingsTab}
              options={[
                { id: 'nutrition', label: 'Питание и ИИ' },
                { id: 'workout', label: 'Тренировки' },
              ]}
            />

            {settingsTab === 'nutrition' ? (
              <form onSubmit={handleSaveSettings} className="stack" noValidate>
                <div>
                  <div className="section-label">Цель</div>
                  <Segmented
                    value={goalDraft.goalMode}
                    onChange={handleGoalModeSelect}
                    options={GOAL_MODES.map((g) => ({ id: g.id, label: g.label }))}
                  />
                  <div className="muted" style={{ marginTop: 6 }}>
                    Калории и БЖУ пересчитываются автоматически — можно поправить вручную.
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <Field label="Калории, ккал" error={goalErrors.dailyCalorieGoal}>
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      min={LIMITS.dailyCalorieGoal.min}
                      max={LIMITS.dailyCalorieGoal.max}
                      aria-invalid={Boolean(goalErrors.dailyCalorieGoal)}
                      value={goalDraft.dailyCalorieGoal}
                      onChange={(e) => handleCaloriesChange(e.target.value)}
                    />
                  </Field>
                  <Field label="Белки, г" error={goalErrors.proteinGoal}>
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      min={LIMITS.proteinGoal.min}
                      max={LIMITS.proteinGoal.max}
                      aria-invalid={Boolean(goalErrors.proteinGoal)}
                      value={goalDraft.proteinGoal}
                      onChange={(e) =>
                        setGoalDraft({ ...goalDraft, proteinGoal: Number(e.target.value) })
                      }
                    />
                  </Field>
                  <Field label="Жиры, г" error={goalErrors.fatGoal}>
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      min={LIMITS.fatGoal.min}
                      max={LIMITS.fatGoal.max}
                      aria-invalid={Boolean(goalErrors.fatGoal)}
                      value={goalDraft.fatGoal}
                      onChange={(e) => setGoalDraft({ ...goalDraft, fatGoal: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="Углеводы, г" error={goalErrors.carbsGoal}>
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      min={LIMITS.carbsGoal.min}
                      max={LIMITS.carbsGoal.max}
                      aria-invalid={Boolean(goalErrors.carbsGoal)}
                      value={goalDraft.carbsGoal}
                      onChange={(e) =>
                        setGoalDraft({ ...goalDraft, carbsGoal: Number(e.target.value) })
                      }
                    />
                  </Field>
                </div>

                <Field label="Gemini API ключ — для распознавания фото и голоса">
                  <input
                    className="input"
                    type="password"
                    placeholder="AIza..."
                    autoComplete="off"
                    value={geminiKey}
                    onChange={(e) => {
                      setGeminiKey(e.target.value);
                      setConnTest(null);
                    }}
                  />
                </Field>

                <div className="tile stack-sm">
                  <div className="row">
                    <span className="muted text-xs">
                      {isTelegramServerless()
                        ? 'Запросы идут через сервер Telegram'
                        : 'Запросы идут напрямую с телефона в Google'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={connTest === 'running' || !geminiKey.trim()}
                      onClick={handleTestConnection}
                    >
                      {connTest === 'running' ? <Spinner /> : <Wifi size={15} />} Проверить
                    </button>
                  </div>
                  {connTest && connTest !== 'running' && (
                    <div className="stack-sm">
                      {connTest.steps.map((s, i) => (
                        <div key={i} className={`row-start text-sm ${s.ok ? '' : 'text-danger'}`} style={{ alignItems: 'flex-start' }}>
                          {s.ok ? (
                            <CheckCircle2 size={16} className="text-success" style={{ flexShrink: 0, marginTop: 2 }} />
                          ) : (
                            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                          )}
                          <span>{s.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button className="btn btn-block" type="submit" disabled={savingSettings}>
                  {savingSettings ? <Spinner /> : null}
                  Сохранить
                </button>
              </form>
            ) : (
              <WorkoutSettingsSection
                profile={profile}
                onProfileUpdate={(patch) => setProfile((prev) => ({ ...prev, ...patch }))}
              />
            )}
          </div>
        </Sheet>
      )}

      {loading ? (
        <LoadingSkeleton />
      ) : (
        <div className="tab-view" key={tab}>
          {tab === 'todo' ? (
            <TodoTab />
          ) : tab === 'nutrition' ? (
            <NutritionTab
              profile={profile}
              foods={foods}
              date={foodDate}
              dayLoading={dayLoading}
              onDateChange={handleFoodDateChange}
              onFoodsChanged={() => refreshState()}
            />
          ) : (
            <WorkoutTab
              profile={profile}
              workouts={workouts}
              onProfileUpdate={(patch) => setProfile((prev) => ({ ...prev, ...patch }))}
              onWorkoutsChanged={() => refreshState()}
            />
          )}
        </div>
      )}

      {!keyboardOpen && (
        <nav className="bottom-nav">
          <div className="bottom-nav-inner">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`nav-item ${tab === t.id ? 'active' : ''}`}
                  onClick={() => {
                    if (tab !== t.id) haptic.select();
                    setTab(t.id);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <span className="nav-item-icon">
                    <Icon size={20} />
                  </span>
                  <span>{t.navLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
