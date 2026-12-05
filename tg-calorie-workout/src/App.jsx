import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dumbbell, Settings, Utensils } from 'lucide-react';
import NutritionTab from './components/NutritionTab';
import WorkoutTab from './components/WorkoutTab';
import WorkoutSettingsSection from './components/WorkoutSettingsSection';
import { Field, Segmented, Sheet, Spinner, Toaster } from './components/ui';
import {
  callServerless,
  getLocalGeminiKey,
  initTelegramUi,
  setLocalGeminiKey,
} from './lib/tgBridge';
import { localDateStr } from './lib/date';
import { haptic } from './lib/tgUi';
import { toast } from './lib/toast';

const GOAL_MODES = [
  { id: 'deficit', label: 'Дефицит', factor: 0.85, p: 0.3, f: 0.25, c: 0.45 },
  { id: 'maintain', label: 'Поддержание', factor: 1.0, p: 0.25, f: 0.3, c: 0.45 },
  { id: 'surplus', label: 'Набор', factor: 1.15, p: 0.25, f: 0.25, c: 0.5 },
];

const TABS = [
  { id: 'nutrition', title: 'Питание', navLabel: 'Калории', icon: Utensils },
  { id: 'workout', title: 'Тренировки', navLabel: 'Тренировки', icon: Dumbbell },
];

function calcMacros(calories, goalMode) {
  const kcal = Math.max(800, Number(calories) || 2200);
  const cfg = GOAL_MODES.find((g) => g.id === goalMode) || GOAL_MODES[1];
  return {
    proteinGoal: Math.round((kcal * cfg.p) / 4),
    fatGoal: Math.round((kcal * cfg.f) / 9),
    carbsGoal: Math.round((kcal * cfg.c) / 4),
  };
}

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
  const [workouts, setWorkouts] = useState([]);

  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState('nutrition');
  const [savingSettings, setSavingSettings] = useState(false);
  const [geminiKey, setGeminiKey] = useState(() => getLocalGeminiKey());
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
        const mode = data.profile.goalMode || 'maintain';
        setProfile({ ...data.profile, goalMode: mode });
        setGoalDraft({
          dailyCalorieGoal: data.profile.dailyCalorieGoal,
          proteinGoal: data.profile.proteinGoal,
          fatGoal: data.profile.fatGoal,
          carbsGoal: data.profile.carbsGoal,
          goalMode: mode,
        });
      }
      setFoods(data.foods || []);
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
    const prevCfg = GOAL_MODES.find((g) => g.id === goalDraft.goalMode) || GOAL_MODES[1];
    const nextCfg = GOAL_MODES.find((g) => g.id === nextMode) || GOAL_MODES[1];
    const baseMaint = (Number(goalDraft.dailyCalorieGoal) || 2200) / prevCfg.factor;
    const nextCalories = Math.round((baseMaint * nextCfg.factor) / 10) * 10;
    const macros = calcMacros(nextCalories, nextMode);
    setGoalDraft({
      ...goalDraft,
      goalMode: nextMode,
      dailyCalorieGoal: nextCalories,
      ...macros,
    });
  }

  function handleCaloriesChange(val) {
    const kcal = Number(val) || 0;
    if (kcal >= 800) {
      const macros = calcMacros(kcal, goalDraft.goalMode);
      setGoalDraft({ ...goalDraft, dailyCalorieGoal: kcal, ...macros });
    } else {
      setGoalDraft({ ...goalDraft, dailyCalorieGoal: kcal });
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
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
              <form onSubmit={handleSaveSettings} className="stack">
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
                  <Field label="Калории, ккал">
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      value={goalDraft.dailyCalorieGoal}
                      onChange={(e) => handleCaloriesChange(e.target.value)}
                    />
                  </Field>
                  <Field label="Белки, г">
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      value={goalDraft.proteinGoal}
                      onChange={(e) =>
                        setGoalDraft({ ...goalDraft, proteinGoal: Number(e.target.value) })
                      }
                    />
                  </Field>
                  <Field label="Жиры, г">
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      value={goalDraft.fatGoal}
                      onChange={(e) => setGoalDraft({ ...goalDraft, fatGoal: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="Углеводы, г">
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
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
                    onChange={(e) => setGeminiKey(e.target.value)}
                  />
                </Field>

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
          {tab === 'nutrition' ? (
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
