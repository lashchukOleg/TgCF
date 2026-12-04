import React, { useCallback, useEffect, useState } from 'react';
import { Dumbbell, Settings, Utensils, X } from 'lucide-react';
import NutritionTab from './components/NutritionTab';
import WorkoutTab from './components/WorkoutTab';
import WorkoutSettingsSection from './components/WorkoutSettingsSection';
import {
  callServerless,
  getLocalGeminiKey,
  initTelegramUi,
  isTelegramServerless,
  setLocalGeminiKey,
} from './lib/tgBridge';

const GOAL_MODES = [
  { id: 'deficit', label: 'Дефицит', factor: 0.85, p: 0.3, f: 0.25, c: 0.45 },
  { id: 'maintain', label: 'Поддержание', factor: 1.0, p: 0.25, f: 0.3, c: 0.45 },
  { id: 'surplus', label: 'Набор', factor: 1.15, p: 0.25, f: 0.25, c: 0.5 },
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

export default function App() {
  const [tab, setTab] = useState('nutrition'); // 'nutrition' | 'workout'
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
  const [settingsTab, setSettingsTab] = useState('nutrition'); // 'nutrition' | 'workout'
  const [geminiKey, setGeminiKey] = useState(() => getLocalGeminiKey());
  const [goalDraft, setGoalDraft] = useState({
    dailyCalorieGoal: 2200,
    proteinGoal: 138,
    fatGoal: 73,
    carbsGoal: 248,
    goalMode: 'maintain',
  });

  const refreshState = useCallback(async () => {
    try {
      const data = await callServerless('getState', {});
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
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    initTelegramUi();
    refreshState();
  }, [refreshState]);

  useEffect(() => {
    const isInputTag = (el) => {
      if (!el) return false;
      const tag = el.tagName;
      return (tag === 'INPUT' && el.type !== 'file') || tag === 'TEXTAREA' || tag === 'SELECT';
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
    setLocalGeminiKey(geminiKey);
    const updated = await callServerless('updateProfile', goalDraft);
    setProfile((prev) => ({ ...prev, ...updated }));
    setShowSettings(false);
  }

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>{tab === 'nutrition' ? 'Питание' : 'Тренировки'}</h1>
          <div className="muted">
            {isTelegramServerless() ? 'Telegram Serverless' : 'Telegram CloudStorage'}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setShowSettings(!showSettings)}
          aria-label="Настройки"
        >
          {showSettings ? <X size={18} /> : <Settings size={18} />}
        </button>
      </header>

      {showSettings && (
        <div className="card" style={{ display: 'grid', gap: 12 }}>
          <div className="pill-tabs" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`pill ${settingsTab === 'nutrition' ? 'active' : ''}`}
              onClick={() => setSettingsTab('nutrition')}
            >
              Питание и API
            </button>
            <button
              type="button"
              className={`pill ${settingsTab === 'workout' ? 'active' : ''}`}
              onClick={() => setSettingsTab('workout')}
            >
              Тренировки
            </button>
          </div>

          {settingsTab === 'nutrition' ? (
            <form onSubmit={handleSaveSettings} style={{ display: 'grid', gap: 10 }}>
              <div>
                <div className="muted" style={{ marginBottom: 6 }}>
                  Режим (авторасчёт калорий и БЖУ)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {GOAL_MODES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`pill ${goalDraft.goalMode === g.id ? 'active' : ''}`}
                      style={{ textAlign: 'center' }}
                      onClick={() => handleGoalModeSelect(g.id)}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <div className="muted">Калории</div>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    value={goalDraft.dailyCalorieGoal}
                    onChange={(e) => handleCaloriesChange(e.target.value)}
                  />
                </div>
                <div>
                  <div className="muted">Белки (г)</div>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    value={goalDraft.proteinGoal}
                    onChange={(e) =>
                      setGoalDraft({ ...goalDraft, proteinGoal: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <div className="muted">Жиры (г)</div>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    value={goalDraft.fatGoal}
                    onChange={(e) =>
                      setGoalDraft({ ...goalDraft, fatGoal: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <div className="muted">Углеводы (г)</div>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    value={goalDraft.carbsGoal}
                    onChange={(e) =>
                      setGoalDraft({ ...goalDraft, carbsGoal: Number(e.target.value) })
                    }
                  />
                </div>
              </div>

              <div>
                <div className="muted">Gemini API Key (для фото и голоса)</div>
                <input
                  className="input"
                  type="password"
                  placeholder="AIza..."
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                />
              </div>

              <button className="btn" type="submit">
                Сохранить настройки
              </button>
            </form>
          ) : (
            <WorkoutSettingsSection
              profile={profile}
              onProfileUpdate={(patch) => setProfile((prev) => ({ ...prev, ...patch }))}
            />
          )}
        </div>
      )}

      {loading ? (
        <div className="card muted">Загрузка...</div>
      ) : tab === 'nutrition' ? (
        <NutritionTab profile={profile} foods={foods} onFoodsChanged={refreshState} />
      ) : (
        <WorkoutTab
          profile={profile}
          workouts={workouts}
          onProfileUpdate={(patch) => setProfile((prev) => ({ ...prev, ...patch }))}
          onWorkoutsChanged={refreshState}
        />
      )}

      {!keyboardOpen && (
        <nav className="bottom-nav">
          <div className="bottom-nav-inner">
            <button
              type="button"
              className={`nav-item ${tab === 'nutrition' ? 'active' : ''}`}
              onClick={() => setTab('nutrition')}
            >
              <Utensils size={18} />
              <span>Калории</span>
            </button>
            <button
              type="button"
              className={`nav-item ${tab === 'workout' ? 'active' : ''}`}
              onClick={() => setTab('workout')}
            >
              <Dumbbell size={18} />
              <span>Тренировки</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
