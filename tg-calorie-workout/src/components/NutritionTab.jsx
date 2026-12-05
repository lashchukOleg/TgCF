import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Mic,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  Sparkles,
  Square,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { matchCommonFoods } from '../data/commonFoodsRu';
import { searchOpenFoodFacts } from '../lib/openFoodFacts';
import { callServerless, getCustomFoods, saveCustomFood } from '../lib/tgBridge';
import { addDays, fullDayLabel, localDateStr, relativeDayLabel } from '../lib/date';
import { haptic } from '../lib/tgUi';
import { toast } from '../lib/toast';
import BarcodeModal from './BarcodeModal';
import { EmptyState, GramsControl, MacroSummary, Sheet, Spinner } from './ui';

const MEALS = [
  { id: 'breakfast', label: 'Завтрак' },
  { id: 'lunch', label: 'Обед' },
  { id: 'dinner', label: 'Ужин' },
  { id: 'snack', label: 'Перекус' },
];

function mealLabel(id) {
  return MEALS.find((m) => m.id === id)?.label || id;
}

function lerpChannel(a, b, t) {
  return Math.round(a + (b - a) * t);
}

// Серый → зелёный (норма) → красный (перебор)
function getMacroStyle(current, goal) {
  const safeGoal = Math.max(1, Number(goal) || 1);
  const ratio = Math.max(0, (Number(current) || 0) / safeGoal);

  let r;
  let g;
  let b;
  if (ratio <= 1) {
    const t = Math.pow(ratio, 0.85);
    r = lerpChannel(128, 34, t);
    g = lerpChannel(134, 168, t);
    b = lerpChannel(145, 97, t);
  } else {
    const t = Math.min(1, (ratio - 1) / 0.35);
    r = lerpChannel(34, 229, t);
    g = lerpChannel(168, 72, t);
    b = lerpChannel(97, 77, t);
  }

  const active = ratio > 0.1;
  return {
    color: active ? `rgb(${r}, ${g}, ${b})` : 'var(--hint)',
    fillWidth: `${Math.min(100, Math.round(ratio * 100))}%`,
    cardStyle: active
      ? {
          borderColor: `rgba(${r}, ${g}, ${b}, ${Math.min(0.55, 0.15 + ratio * 0.3)})`,
          background: `rgba(${r}, ${g}, ${b}, ${Math.min(0.14, 0.04 + ratio * 0.07)})`,
        }
      : undefined,
  };
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.split(',')[1] || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function productTitle(p) {
  return p.brand && p.brand !== 'База продуктов' && p.brand !== 'Моё'
    ? `${p.name} (${p.brand})`
    : p.name;
}

function DayNav({ date, loading, onChange }) {
  const today = localDateStr();
  const isToday = date === today;
  const pickerRef = useRef(null);

  function go(n) {
    const next = addDays(date, n);
    if (next > today) return;
    haptic.select();
    onChange(next);
  }

  return (
    <div className="day-nav">
      <button type="button" className="icon-btn" onClick={() => go(-1)} aria-label="Предыдущий день">
        <ChevronLeft size={18} />
      </button>

      <div className="day-nav-center">
        <label className="day-nav-title">
          {loading ? <Spinner /> : <CalendarDays size={16} className="text-accent" />}
          <span>{relativeDayLabel(date)}</span>
          <ChevronDown size={15} className="muted" />
          <input
            ref={pickerRef}
            type="date"
            className="day-nav-picker"
            max={today}
            value={date}
            aria-label="Выбрать дату"
            onClick={(e) => {
              try {
                e.currentTarget.showPicker?.();
              } catch {
                /* старые браузеры — откроется штатно */
              }
            }}
            onChange={(e) => {
              const v = e.target.value;
              if (v && v <= today) {
                haptic.select();
                onChange(v);
              }
            }}
          />
        </label>
        <div className="muted text-xs">
          {fullDayLabel(date)}
          {!isToday && (
            <>
              {' · '}
              <button
                type="button"
                className="link-btn text-xs"
                onClick={() => {
                  haptic.select();
                  onChange(today);
                }}
              >
                к сегодня
              </button>
            </>
          )}
        </div>
      </div>

      <button
        type="button"
        className="icon-btn"
        onClick={() => go(1)}
        disabled={isToday}
        aria-label="Следующий день"
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

export default function NutritionTab({ profile, foods, date, dayLoading, onDateChange, onFoodsChanged }) {
  const isToday = date === localDateStr();
  const dayShort = relativeDayLabel(date).toLowerCase();
  const addedMessage = (msg) => (isToday ? msg : `${msg} · ${dayShort}`);
  const [mode, setMode] = useState(null); // 'search' | 'barcode' | null
  const [mealType, setMealType] = useState('lunch');

  // Поиск: мгновенный локальный + Open Food Facts
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [grams, setGrams] = useState('100');
  const [adding, setAdding] = useState(false);

  // Ручной ввод
  const [showManual, setShowManual] = useState(false);
  const [manual, setManual] = useState({ name: '', calories: '', protein: '', fat: '', carbs: '' });

  // Фото и голос
  const photoInputRef = useRef(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  // Подтверждения
  const [aiConfirm, setAiConfirm] = useState(null); // { source, items, note }
  const [barcodeConfirm, setBarcodeConfirm] = useState(null);

  // Правка граммовки в дневнике
  const [editingId, setEditingId] = useState(null);
  const [editGrams, setEditGrams] = useState('');

  const instantMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const custom = getCustomFoods().filter((item) => item.name.toLowerCase().includes(q));
    const common = matchCommonFoods(query);
    const seen = new Set(custom.map((c) => c.name.toLowerCase()));
    return [...custom, ...common.filter((c) => !seen.has(c.name.toLowerCase()))];
  }, [query, foods]);

  useEffect(() => {
    if (mode !== 'search' || selectedProduct) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteResults([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const list = await searchOpenFoodFacts(trimmed, { signal: controller.signal });
        setRemoteResults(list);
      } catch (err) {
        if (err.name !== 'AbortError') toast.error(err.message);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, mode, selectedProduct]);

  const combinedResults = useMemo(() => {
    const seen = new Set(instantMatches.map((m) => m.name.toLowerCase()));
    const filteredRemote = remoteResults.filter((r) => !seen.has(r.name.toLowerCase()));
    return [...instantMatches, ...filteredRemote];
  }, [instantMatches, remoteResults]);

  const totals = useMemo(() => {
    return foods.reduce(
      (acc, f) => ({
        calories: acc.calories + (Number(f.calories) || 0),
        protein: acc.protein + (Number(f.protein) || 0),
        fat: acc.fat + (Number(f.fat) || 0),
        carbs: acc.carbs + (Number(f.carbs) || 0),
      }),
      { calories: 0, protein: 0, fat: 0, carbs: 0 }
    );
  }, [foods]);

  const foodsByMeal = useMemo(() => {
    const known = new Set(MEALS.map((m) => m.id));
    const groups = [
      ...MEALS,
      { id: '__other', label: 'Другое', match: (f) => !known.has(f.mealType) },
    ];
    return groups
      .map((m) => {
        const items = foods.filter(m.match || ((f) => f.mealType === m.id));
        return { ...m, items, kcal: items.reduce((a, f) => a + (Number(f.calories) || 0), 0) };
      })
      .filter((g) => g.items.length > 0);
  }, [foods]);

  const goal = profile.dailyCalorieGoal || 2200;
  const calPct = Math.min(100, Math.round((totals.calories / goal) * 100));
  const remaining = Math.round(goal - totals.calories);
  const isOver = remaining < 0;

  function openSearch() {
    haptic.tap();
    setMode('search');
    setSelectedProduct(null);
    setShowManual(false);
  }

  function closeSearch() {
    setMode(null);
    setSelectedProduct(null);
    setQuery('');
    setRemoteResults([]);
  }

  async function addNormalizedProduct(product, targetGrams) {
    if (!product || adding) return;
    setAdding(true);
    try {
      const safeGrams = Math.max(1, Number(targetGrams) || 100);
      const factor = safeGrams / 100;
      const item = {
        mealType,
        name: productTitle(product),
        grams: safeGrams,
        calories: Math.round((Number(product.per100g?.calories) || 0) * factor),
        protein: Number(((Number(product.per100g?.protein) || 0) * factor).toFixed(1)),
        fat: Number(((Number(product.per100g?.fat) || 0) * factor).toFixed(1)),
        carbs: Number(((Number(product.per100g?.carbs) || 0) * factor).toFixed(1)),
        source: product.code ? 'openfoodfacts' : 'manual',
        barcode: product.code || null,
      };
      await callServerless('addFoodLogs', { date, items: [item] });
      setBarcodeConfirm(null);
      closeSearch();
      toast.success(addedMessage(`Добавлено в «${mealLabel(mealType)}»`));
      await onFoodsChanged();
    } catch (err) {
      toast.error(err.message || 'Не удалось добавить продукт');
    } finally {
      setAdding(false);
    }
  }

  async function handleAddManual(e) {
    e.preventDefault();
    if (!manual.name.trim() || !manual.calories) return;
    try {
      const item = {
        mealType,
        name: manual.name.trim(),
        grams: 100,
        calories: Number(manual.calories) || 0,
        protein: Number(manual.protein) || 0,
        fat: Number(manual.fat) || 0,
        carbs: Number(manual.carbs) || 0,
        source: 'manual',
      };
      await saveCustomFood(item);
      await callServerless('addFoodLogs', { date, items: [item] });
      setManual({ name: '', calories: '', protein: '', fat: '', carbs: '' });
      closeSearch();
      toast.success(addedMessage('Продукт добавлен и сохранён в «Моё»'));
      await onFoodsChanged();
    } catch (err) {
      toast.error(err.message || 'Не удалось добавить продукт');
    }
  }

  async function handleDirectPhotoSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMode(null);
    setPhotoLoading(true);
    try {
      const imageBase64 = await fileToBase64(file);
      const res = await callServerless('analyzeFoodPhoto', {
        imageBase64,
        mimeType: file.type || 'image/jpeg',
      });
      if (!res?.items?.length) {
        toast.error('Не удалось распознать блюда на фото');
      } else {
        haptic.success();
        setAiConfirm({ source: 'photo', items: res.items, note: res.note || '' });
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPhotoLoading(false);
    }
  }

  async function handleDirectVoiceToggle() {
    if (recording) {
      haptic.tap();
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    setMode(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setVoiceLoading(true);
        try {
          const audioBase64 = await fileToBase64(blob);
          const res = await callServerless('parseVoiceFood', {
            audioBase64,
            mimeType: blob.type || 'audio/webm',
          });
          if (!res?.items?.length) {
            toast.error('Не удалось разобрать продукты из записи');
          } else {
            haptic.success();
            setAiConfirm({
              source: 'voice',
              items: res.items,
              note: res.transcript ? `«${res.transcript}»` : '',
            });
          }
        } catch (err) {
          toast.error(err.message);
        } finally {
          setVoiceLoading(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      haptic.tap();
      setRecording(true);
    } catch {
      toast.error('Доступ к микрофону запрещён или недоступен');
    }
  }

  async function handleConfirmAiItems() {
    if (!aiConfirm?.items?.length || adding) return;
    setAdding(true);
    try {
      await callServerless('addFoodLogs', {
        date,
        items: aiConfirm.items.map((it) => ({
          ...it,
          mealType,
          source: aiConfirm.source,
        })),
      });
      toast.success(addedMessage(`Добавлено: ${aiConfirm.items.length} в «${mealLabel(mealType)}»`));
      setAiConfirm(null);
      await onFoodsChanged();
    } catch (err) {
      toast.error(err.message || 'Не удалось добавить');
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveGramsEdit(foodItem) {
    const newGrams = Math.max(1, Number(editGrams) || 0);
    if (!newGrams) return;
    const oldGrams = Math.max(1, Number(foodItem.grams) || 100);
    const ratio = newGrams / oldGrams;
    try {
      await callServerless('updateFoodLog', {
        date,
        id: foodItem.id,
        grams: newGrams,
        calories: Math.round((Number(foodItem.calories) || 0) * ratio),
        protein: Number(((Number(foodItem.protein) || 0) * ratio).toFixed(1)),
        fat: Number(((Number(foodItem.fat) || 0) * ratio).toFixed(1)),
        carbs: Number(((Number(foodItem.carbs) || 0) * ratio).toFixed(1)),
      });
      haptic.success();
      setEditingId(null);
      onFoodsChanged();
    } catch (err) {
      toast.error(err.message || 'Не удалось сохранить');
    }
  }

  async function handleDelete(f) {
    haptic.tap();
    try {
      await callServerless('deleteFoodLog', { date, id: f.id });
      toast.info(`Удалено: ${f.name}`);
      onFoodsChanged();
    } catch (err) {
      toast.error(err.message || 'Не удалось удалить');
    }
  }

  const aiTotalKcal = aiConfirm
    ? Math.round(aiConfirm.items.reduce((a, it) => a + (Number(it.calories) || 0), 0))
    : 0;

  return (
    <div>
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleDirectPhotoSelect}
      />

      <DayNav date={date} loading={dayLoading} onChange={onDateChange} />

      <div className={`day-content ${dayLoading ? 'is-loading' : ''}`} key={date}>
      {/* Сводка дня */}
      <div className="card">
        <div className="row" style={{ alignItems: 'flex-end', marginBottom: 10 }}>
          <div>
            <div className="muted">{isToday ? 'Съедено сегодня' : `Съедено · ${dayShort}`}</div>
            <div className="kcal-big num">
              {Math.round(totals.calories)}
              <span className="muted" style={{ fontSize: 15, fontWeight: 500, letterSpacing: 0 }}>
                {' '}
                / {goal} ккал
              </span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="muted">{isOver ? 'Сверх нормы' : isToday ? 'Осталось' : 'Недобор'}</div>
            <div className={`strong num ${isOver ? 'text-danger' : ''}`} style={{ fontSize: 17 }}>
              {Math.abs(remaining)} ккал
            </div>
          </div>
        </div>

        <div className="progress-track">
          <div className={`progress-fill ${isOver ? 'is-over' : ''}`} style={{ width: `${calPct}%` }} />
        </div>

        <div className="macro-grid">
          {[
            { label: 'Белки', val: totals.protein, goal: profile.proteinGoal },
            { label: 'Жиры', val: totals.fat, goal: profile.fatGoal },
            { label: 'Углеводы', val: totals.carbs, goal: profile.carbsGoal },
          ].map((m) => {
            const st = getMacroStyle(m.val, m.goal);
            return (
              <div key={m.label} className="macro-item" style={st.cardStyle}>
                <div className="muted text-xs">{m.label}</div>
                <div className="num" style={{ margin: '1px 0 6px' }}>
                  <strong style={{ color: st.color, fontSize: 16 }}>{m.val.toFixed(0)}</strong>
                  <span className="muted"> / {m.goal} г</span>
                </div>
                <div className="progress-track thin">
                  <div className="progress-fill" style={{ width: st.fillWidth, background: st.color }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </div>

      {/* Приём пищи */}
      <div className="section-label" style={{ paddingLeft: 4 }}>
        {isToday ? 'Добавить в приём пищи' : `Добавить за ${fullDayLabel(date)}`}
      </div>
      <div className="chip-row" style={{ marginBottom: 10 }}>
        {MEALS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`chip ${mealType === m.id ? 'active' : ''}`}
            onClick={() => {
              if (mealType !== m.id) haptic.select();
              setMealType(m.id);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Способы добавления */}
      <div className="quick-actions">
        <button type="button" className="quick-btn" onClick={openSearch}>
          <span className="quick-btn-icon">
            <Search size={19} />
          </span>
          <span>Поиск</span>
        </button>
        <button
          type="button"
          className="quick-btn"
          onClick={() => {
            haptic.tap();
            setMode('barcode');
          }}
        >
          <span className="quick-btn-icon">
            <ScanBarcode size={19} />
          </span>
          <span>Штрихкод</span>
        </button>
        <button
          type="button"
          className="quick-btn"
          disabled={photoLoading}
          onClick={() => {
            haptic.tap();
            photoInputRef.current?.click();
          }}
        >
          <span className="quick-btn-icon">{photoLoading ? <Spinner /> : <Camera size={19} />}</span>
          <span>{photoLoading ? 'Анализ…' : 'Фото'}</span>
        </button>
        <button
          type="button"
          className={`quick-btn ${recording ? 'is-recording' : ''}`}
          disabled={voiceLoading}
          onClick={handleDirectVoiceToggle}
        >
          <span className="quick-btn-icon">
            {voiceLoading ? <Spinner /> : recording ? <Square size={16} fill="currentColor" /> : <Mic size={19} />}
          </span>
          <span>{recording ? 'Стоп' : voiceLoading ? 'Анализ…' : 'Голос'}</span>
        </button>
      </div>

      {/* Сканер штрихкода */}
      {mode === 'barcode' && (
        <BarcodeModal
          onClose={() => setMode(null)}
          onSelectProduct={(p) => {
            setMode(null);
            setGrams('100');
            setBarcodeConfirm(p);
          }}
        />
      )}

      {/* Подтверждение штрихкода */}
      {barcodeConfirm && (
        <Sheet
          title="Продукт найден"
          onClose={() => setBarcodeConfirm(null)}
          footer={
            <button
              type="button"
              className="btn btn-block"
              disabled={adding}
              onClick={() => addNormalizedProduct(barcodeConfirm, grams)}
            >
              {adding ? <Spinner /> : <Check size={18} />} Добавить в «{mealLabel(mealType)}»
            </button>
          }
        >
          <div className="stack">
            <div>
              <div className="strong" style={{ fontSize: 17 }}>
                {barcodeConfirm.name}
              </div>
              <div className="muted">
                {barcodeConfirm.brand ? `${barcodeConfirm.brand} · ` : ''}
                {barcodeConfirm.per100g.calories} ккал на 100 г
              </div>
            </div>
            <GramsControl value={grams} onChange={setGrams} />
            <MacroSummary per100g={barcodeConfirm.per100g} grams={grams} />
          </div>
        </Sheet>
      )}

      {/* Подтверждение фото/голоса */}
      {aiConfirm && (
        <Sheet
          title={aiConfirm.source === 'photo' ? 'Распознано на фото' : 'Распознано из речи'}
          onClose={() => setAiConfirm(null)}
          footer={
            <button
              type="button"
              className="btn btn-block"
              disabled={adding || aiConfirm.items.length === 0}
              onClick={handleConfirmAiItems}
            >
              {adding ? <Spinner /> : <Check size={18} />} Добавить всё · {aiTotalKcal} ккал
            </button>
          }
        >
          {aiConfirm.note && (
            <div className="hint-box row-start" style={{ marginBottom: 8, alignItems: 'flex-start' }}>
              <Sparkles size={15} className="text-accent" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{aiConfirm.note}</span>
            </div>
          )}
          {aiConfirm.items.length === 0 ? (
            <EmptyState icon={Utensils} title="Список пуст" />
          ) : (
            aiConfirm.items.map((it, i) => (
              <div key={i} className="list-item">
                <div className="grow">
                  <div className="item-title">
                    {it.name} <span className="muted">· {it.grams} г</span>
                  </div>
                  <div className="muted num">
                    {Math.round(it.calories)} ккал · Б {it.protein} · Ж {it.fat} · У {it.carbs}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm is-plain"
                  aria-label="Убрать"
                  onClick={() => {
                    haptic.tap();
                    setAiConfirm({ ...aiConfirm, items: aiConfirm.items.filter((_, j) => j !== i) });
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            ))
          )}
        </Sheet>
      )}

      {/* Поиск продукта */}
      {mode === 'search' && (
        <Sheet
          title={selectedProduct ? 'Сколько грамм?' : 'Добавить продукт'}
          tall
          onClose={closeSearch}
          footer={
            selectedProduct ? (
              <button
                type="button"
                className="btn btn-block"
                disabled={adding}
                onClick={() => addNormalizedProduct(selectedProduct, grams)}
              >
                {adding ? <Spinner /> : <Plus size={18} />} Добавить в «{mealLabel(mealType)}»
              </button>
            ) : null
          }
        >
          {selectedProduct ? (
            <div className="stack">
              <button type="button" className="link-btn row-start" onClick={() => setSelectedProduct(null)}>
                <ChevronLeft size={16} /> К результатам
              </button>
              <div>
                <div className="strong" style={{ fontSize: 17 }}>
                  {selectedProduct.name}
                </div>
                <div className="muted">
                  {selectedProduct.brand ? `${selectedProduct.brand} · ` : ''}
                  {selectedProduct.per100g.calories} ккал на 100 г
                </div>
              </div>
              <GramsControl value={grams} onChange={setGrams} />
              <MacroSummary per100g={selectedProduct.per100g} grams={grams} />
            </div>
          ) : (
            <div className="stack">
              <div className="search-field">
                <Search size={17} />
                <input
                  className="input"
                  placeholder="Творог, курица, гречка…"
                  value={query}
                  autoFocus
                  onChange={(e) => setQuery(e.target.value)}
                />
                {searching && <Spinner />}
              </div>

              {query.trim() === '' ? (
                <EmptyState icon={Search} title="Начните вводить название">
                  Сначала покажем «Моё» и частые продукты, затем — Open Food Facts
                </EmptyState>
              ) : combinedResults.length > 0 ? (
                <div>
                  {combinedResults.map((p, idx) => (
                    <button
                      key={`${p.code || 'local'}-${idx}`}
                      type="button"
                      className="list-btn"
                      onClick={() => {
                        haptic.select();
                        setSelectedProduct(p);
                        setGrams('100');
                      }}
                    >
                      <div className="grow">
                        <div className="item-title">{p.name}</div>
                        <div className="muted">
                          {p.brand ? `${p.brand} · ` : ''}
                          <span className="num">
                            {p.per100g.calories} ккал · Б {p.per100g.protein} · Ж {p.per100g.fat} · У{' '}
                            {p.per100g.carbs}
                          </span>
                        </div>
                      </div>
                      <Plus size={18} className="plus" />
                    </button>
                  ))}
                </div>
              ) : (
                !searching && (
                  <EmptyState icon={Search} title="Ничего не нашлось">
                    Попробуйте другое название или добавьте продукт вручную
                  </EmptyState>
                )
              )}

              <hr className="divider" />

              {!showManual ? (
                <button type="button" className="btn btn-secondary btn-block" onClick={() => setShowManual(true)}>
                  <Pencil size={16} /> Ввести КБЖУ вручную
                </button>
              ) : (
                <form onSubmit={handleAddManual} className="stack-sm">
                  <div className="section-label">Свой продукт · на 100 г</div>
                  <input
                    className="input"
                    placeholder="Название продукта"
                    value={manual.name}
                    onChange={(e) => setManual({ ...manual, name: e.target.value })}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                    {[
                      ['calories', 'Ккал'],
                      ['protein', 'Б, г'],
                      ['fat', 'Ж, г'],
                      ['carbs', 'У, г'],
                    ].map(([key, ph]) => (
                      <input
                        key={key}
                        className="input input-sm"
                        type="number"
                        inputMode="decimal"
                        placeholder={ph}
                        value={manual[key]}
                        onChange={(e) => setManual({ ...manual, [key]: e.target.value })}
                      />
                    ))}
                  </div>
                  <div className="muted text-xs">Сохранится в «Моё» и будет находиться в поиске.</div>
                  <button
                    className="btn btn-block"
                    type="submit"
                    disabled={!manual.name.trim() || !manual.calories}
                  >
                    <Plus size={18} /> Добавить
                  </button>
                </form>
              )}
            </div>
          )}
        </Sheet>
      )}

      {/* Дневник питания */}
      <div className={`card day-content ${dayLoading ? 'is-loading' : ''}`} key={`diary-${date}`}>
        <div className="card-title">
          <span>{isToday ? 'Дневник питания' : `Дневник · ${dayShort}`}</span>
          {foods.length > 0 && <span className="badge">{foods.length}</span>}
        </div>

        {foods.length === 0 ? (
          isToday ? (
            <EmptyState icon={Utensils} title="Пока пусто">
              Добавьте первый продукт — поиском, штрихкодом, фото или голосом
            </EmptyState>
          ) : (
            <EmptyState icon={CalendarDays} title="В этот день записей нет">
              Забыли записать? Добавьте продукты — они попадут в {fullDayLabel(date)}
            </EmptyState>
          )
        ) : (
          foodsByMeal.map((group) => (
            <div key={group.id} className="meal-group">
              <div className="meal-group-head">
                <span className="section-label" style={{ margin: 0 }}>
                  {group.label}
                </span>
                <span className="muted num text-xs">{Math.round(group.kcal)} ккал</span>
              </div>

              {group.items.map((f) => (
                <div key={f.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                  <div className="grow">
                    <div className="item-title">
                      {f.name} <span className="muted">· {Math.round(f.grams)} г</span>
                    </div>
                    <div className="muted num">
                      {Math.round(f.calories)} ккал · Б {f.protein} · Ж {f.fat} · У {f.carbs}
                    </div>

                    {editingId === f.id && (
                      <div className="row-start" style={{ marginTop: 8 }}>
                        <input
                          className="input input-sm num"
                          type="number"
                          inputMode="decimal"
                          min="1"
                          autoFocus
                          value={editGrams}
                          onChange={(e) => setEditGrams(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveGramsEdit(f);
                          }}
                          style={{ maxWidth: 96 }}
                        />
                        <span className="muted">г</span>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm is-accent"
                          onClick={() => handleSaveGramsEdit(f)}
                          aria-label="Сохранить"
                        >
                          <Check size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          onClick={() => setEditingId(null)}
                          aria-label="Отмена"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="row-start" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm is-plain"
                      onClick={() => {
                        haptic.tap();
                        setEditingId(editingId === f.id ? null : f.id);
                        setEditGrams(String(Math.round(f.grams)));
                      }}
                      aria-label="Изменить граммовку"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm is-plain"
                      onClick={() => handleDelete(f)}
                      aria-label="Удалить"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
