import React, { useCallback, useEffect, useState } from 'react';
import { Dumbbell, Settings, Utensils, X } from 'lucide-react';
import NutritionTab from './components/NutritionTab';
import WorkoutTab from './components/WorkoutTab';
import {
  callServerless,
  getLocalGeminiKey,
  initTelegramUi,
  isTelegramServerless,
  setLocalGeminiKey,
} from './lib/tgBridge';

export default function App() {
  const [tab, setTab] = useState('nutrition'); // 'nutrition' | 'workout'
  const [loading, setLoading] = useState(true);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [profile, setProfile] = useState({
    dailyCalorieGoal: 2200,
    proteinGoal: 150,
    fatGoal: 70,
    carbsGoal: 230,
    activePresetId: 'upper_lower',
    currentWeek: 1,
  });
  const [foods, setFoods] = useState([]);
  const [workouts, setWorkouts] = useState([]);

  const [showSettings, setShowSettings] = useState(false);
  const [geminiKey, setGeminiKey] = useState(() => getLocalGeminiKey());
  const [goalDraft, setGoalDraft] = useState({
    dailyCalorieGoal: 2200,
    proteinGoal: 150,
    fatGoal: 70,
    carbsGoal: 230,
  });

  const refreshState = useCallback(async () => {
    try {
      const data = await callServerless('getState', {});
      if (data.profile) {
        setProfile(data.profile);
        setGoalDraft({
          dailyCalorieGoal: data.profile.dailyCalorieGoal,
          proteinGoal: data.profile.proteinGoal,
          fatGoal: data.profile.fatGoal,
          carbsGoal: data.profile.carbsGoal,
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
        <form className="card" onSubmit={handleSaveSettings} style={{ display: 'grid', gap: 10 }}>
          <strong>Цели КБЖУ и API</strong>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <div className="muted">Калории</div>
              <input
                className="input"
                type="number"
                value={goalDraft.dailyCalorieGoal}
                onChange={(e) =>
                  setGoalDraft({ ...goalDraft, dailyCalorieGoal: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <div className="muted">Белки (г)</div>
              <input
                className="input"
                type="number"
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
                value={goalDraft.fatGoal}
                onChange={(e) => setGoalDraft({ ...goalDraft, fatGoal: Number(e.target.value) })}
              />
            </div>
            <div>
              <div className="muted">Углеводы (г)</div>
              <input
                className="input"
                type="number"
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
