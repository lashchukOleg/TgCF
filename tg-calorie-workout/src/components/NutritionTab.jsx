import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Mic,
  MicOff,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  Check,
  Pencil,
  X,
} from 'lucide-react';
import { matchCommonFoods } from '../data/commonFoodsRu';
import { searchOpenFoodFacts } from '../lib/openFoodFacts';
import { callServerless, getCustomFoods, saveCustomFood } from '../lib/tgBridge';
import BarcodeModal from './BarcodeModal';

const MEALS = [
  { id: 'breakfast', label: 'Завтрак' },
  { id: 'lunch', label: 'Обед' },
  { id: 'dinner', label: 'Ужин' },
  { id: 'snack', label: 'Перекус' },
];

function lerpChannel(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function getMacroStyle(current, goal) {
  const safeGoal = Math.max(1, Number(goal) || 1);
  const ratio = Math.max(0, (Number(current) || 0) / safeGoal);

  // Gray (128,134,145) -> Green (16,185,129) -> Red (239,68,68)
  let r;
  let g;
  let b;
  if (ratio <= 1) {
    const t = Math.pow(ratio, 0.85);
    r = lerpChannel(128, 16, t);
    g = lerpChannel(134, 185, t);
    b = lerpChannel(145, 129, t);
  } else {
    const t = Math.min(1, (ratio - 1) / 0.35);
    r = lerpChannel(16, 239, t);
    g = lerpChannel(185, 68, t);
    b = lerpChannel(129, 68, t);
  }

  const color = `rgb(${r}, ${g}, ${b})`;
  const bgAlpha = ratio > 0.1 ? Math.min(0.14, 0.04 + ratio * 0.07) : 0;
  const borderAlpha = ratio > 0.1 ? Math.min(0.6, 0.18 + ratio * 0.35) : 0.16;

  return {
    color,
    fillWidth: `${Math.min(100, Math.round(ratio * 100))}%`,
    cardStyle: {
      borderColor: ratio > 0.1 ? `rgba(${r}, ${g}, ${b}, ${borderAlpha})` : undefined,
      background: ratio > 0.1 ? `rgba(${r}, ${g}, ${b}, ${bgAlpha})` : undefined,
    },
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

export default function NutritionTab({ profile, foods, onFoodsChanged }) {
  const [mode, setMode] = useState(null); // 'search' | 'barcode' | null
  const [mealType, setMealType] = useState('lunch');

  // Open Food Facts + instant autocomplete search
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [grams, setGrams] = useState(100);
  const [adding, setAdding] = useState(false);

  // Manual entry
  const [manual, setManual] = useState({ name: '', calories: '', protein: '', fat: '', carbs: '' });

  // Direct Photo & Voice states (no intermediate form!)
  const photoInputRef = useRef(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  // Confirmation modal/card for AI (photo/voice) or scanned barcode
  const [aiConfirm, setAiConfirm] = useState(null); // { source: 'photo'|'voice', items: [...], note?: string }
  const [barcodeConfirm, setBarcodeConfirm] = useState(null); // product object

  // Inline grams edit for already logged foods
  const [editingId, setEditingId] = useState(null);
  const [editGrams, setEditGrams] = useState('');

  const [error, setError] = useState('');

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
      setError('');
      try {
        const list = await searchOpenFoodFacts(trimmed, { signal: controller.signal });
        setRemoteResults(list);
      } catch (err) {
        if (err.name !== 'AbortError') setError(err.message);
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

  const calPct = Math.min(
    100,
    Math.round((totals.calories / (profile.dailyCalorieGoal || 2200)) * 100)
  );

  async function handleSearchSubmit(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setError('');
    setSearching(true);
    try {
      const list = await searchOpenFoodFacts(query);
      setRemoteResults(list);
    } catch (err) {
      setError(err.message);
    } finally {
      setSearching(false);
    }
  }

  async function addNormalizedProduct(product, targetGrams) {
    if (!product || adding) return;
    setError('');
    setAdding(true);
    try {
      const safeGrams = Math.max(1, Number(targetGrams) || 100);
      const factor = safeGrams / 100;
      const item = {
        mealType,
        name:
          product.brand && product.brand !== 'База продуктов' && product.brand !== 'Моё'
            ? `${product.name} (${product.brand})`
            : product.name,
        grams: safeGrams,
        calories: Math.round((Number(product.per100g?.calories) || 0) * factor),
        protein: Number(((Number(product.per100g?.protein) || 0) * factor).toFixed(1)),
        fat: Number(((Number(product.per100g?.fat) || 0) * factor).toFixed(1)),
        carbs: Number(((Number(product.per100g?.carbs) || 0) * factor).toFixed(1)),
        source: product.code ? 'openfoodfacts' : 'manual',
        barcode: product.code || null,
      };
      await callServerless('addFoodLogs', { items: [item] });
      setSelectedProduct(null);
      setBarcodeConfirm(null);
      setQuery('');
      setMode(null);
      await onFoodsChanged();
    } catch (err) {
      setError(err.message || 'Не удалось добавить продукт');
    } finally {
      setAdding(false);
    }
  }

  async function handleAddManual(e) {
    e.preventDefault();
    if (!manual.name.trim() || !manual.calories) return;
    setError('');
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
      await callServerless('addFoodLogs', { items: [item] });
      setManual({ name: '', calories: '', protein: '', fat: '', carbs: '' });
      setMode(null);
      await onFoodsChanged();
    } catch (err) {
      setError(err.message || 'Не удалось добавить продукт');
    }
  }

  async function handleDirectPhotoSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setMode(null);
    setPhotoLoading(true);
    try {
      const imageBase64 = await fileToBase64(file);
      const res = await callServerless('analyzeFoodPhoto', {
        imageBase64,
        mimeType: file.type || 'image/jpeg',
      });
      if (!res?.items?.length) {
        setError('Не удалось распознать блюда на фото.');
      } else {
        setAiConfirm({ source: 'photo', items: res.items, note: res.note || '' });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setPhotoLoading(false);
    }
  }

  async function handleDirectVoiceToggle() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    setError('');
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
            setError('Не удалось разобрать продукты из записи.');
          } else {
            setAiConfirm({
              source: 'voice',
              items: res.items,
              note: res.transcript ? `Распознано: «${res.transcript}»` : '',
            });
          }
        } catch (err) {
          setError(err.message);
        } finally {
          setVoiceLoading(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Доступ к микрофону запрещён или недоступен.');
    }
  }

  async function handleConfirmAiItems() {
    if (!aiConfirm?.items?.length) return;
    await callServerless('addFoodLogs', {
      items: aiConfirm.items.map((it) => ({
        ...it,
        mealType,
        source: aiConfirm.source,
      })),
    });
    setAiConfirm(null);
    onFoodsChanged();
  }

  async function handleSaveGramsEdit(foodItem) {
    const newGrams = Math.max(1, Number(editGrams) || 0);
    if (!newGrams) return;
    const oldGrams = Math.max(1, Number(foodItem.grams) || 100);
    const ratio = newGrams / oldGrams;
    await callServerless('updateFoodLog', {
      id: foodItem.id,
      grams: newGrams,
      calories: Math.round((Number(foodItem.calories) || 0) * ratio),
      protein: Number(((Number(foodItem.protein) || 0) * ratio).toFixed(1)),
      fat: Number(((Number(foodItem.fat) || 0) * ratio).toFixed(1)),
      carbs: Number(((Number(foodItem.carbs) || 0) * ratio).toFixed(1)),
    });
    setEditingId(null);
    onFoodsChanged();
  }

  async function handleDelete(id) {
    await callServerless('deleteFoodLog', { id });
    onFoodsChanged();
  }

  return (
    <div>
      {/* Hidden direct photo input */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleDirectPhotoSelect}
      />

      {/* Daily Summary */}
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <div>
            <div className="muted">Калории сегодня</div>
            <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {Math.round(totals.calories)}{' '}
              <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}>
                / {profile.dailyCalorieGoal} ккал
              </span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="muted">Осталось</div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>
              {Math.max(0, Math.round(profile.dailyCalorieGoal - totals.calories))} ккал
            </div>
          </div>
        </div>

        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${calPct}%` }} />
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
                <div className="muted">{m.label}</div>
                <div style={{ margin: '2px 0 6px' }}>
                  <strong style={{ color: st.color }}>{m.val.toFixed(0)}г</strong>{' '}
                  <span className="muted">/ {m.goal}</span>
                </div>
                <div className="progress-track" style={{ height: 4 }}>
                  <div
                    className="progress-fill"
                    style={{ width: st.fillWidth, background: st.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Meal selector */}
      <div className="pill-tabs">
        {MEALS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`pill ${mealType === m.id ? 'active' : ''}`}
            onClick={() => setMealType(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* 4 Input Modes */}
      <div className="quick-actions">
        <button
          type="button"
          className={`quick-btn ${mode === 'search' ? 'active' : ''}`}
          onClick={() => {
            setMode(mode === 'search' ? null : 'search');
            setSelectedProduct(null);
            setError('');
          }}
        >
          <Search size={18} />
          <span>Поиск / Ввод</span>
        </button>
        <button
          type="button"
          className={`quick-btn ${mode === 'barcode' ? 'active' : ''}`}
          onClick={() => {
            setMode(mode === 'barcode' ? null : 'barcode');
            setError('');
          }}
        >
          <ScanBarcode size={18} />
          <span>Штрихкод</span>
        </button>
        <button
          type="button"
          className={`quick-btn ${photoLoading ? 'active' : ''}`}
          disabled={photoLoading}
          onClick={() => {
            setError('');
            photoInputRef.current?.click();
          }}
        >
          <Camera size={18} />
          <span>{photoLoading ? 'Анализ...' : 'Фото'}</span>
        </button>
        <button
          type="button"
          className={`quick-btn ${recording || voiceLoading ? 'active' : ''}`}
          style={recording ? { borderColor: '#dc2626', color: '#dc2626' } : undefined}
          disabled={voiceLoading}
          onClick={handleDirectVoiceToggle}
        >
          {recording ? <MicOff size={18} /> : <Mic size={18} />}
          <span>{recording ? 'Стоп' : voiceLoading ? 'Анализ...' : 'Голос'}</span>
        </button>
      </div>

      {error && (
        <div className="card" style={{ borderColor: '#dc2626', color: '#dc2626' }}>
          {error}
        </div>
      )}

      {/* Barcode scanner */}
      {mode === 'barcode' && (
        <BarcodeModal
          onClose={() => setMode(null)}
          onSelectProduct={(p) => {
            setMode(null);
            setGrams(100);
            setBarcodeConfirm(p);
          }}
        />
      )}

      {/* Confirmation card after Barcode scan */}
      {barcodeConfirm && (
        <div className="card">
          <div className="row" style={{ marginBottom: 8 }}>
            <strong>Подтвердите продукт</strong>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setBarcodeConfirm(null)}
              aria-label="Отмена"
            >
              <X size={16} />
            </button>
          </div>
          <div style={{ fontWeight: 600 }}>{barcodeConfirm.name}</div>
          <div className="muted" style={{ marginBottom: 10 }}>
            На 100г: {barcodeConfirm.per100g.calories} ккал · Б {barcodeConfirm.per100g.protein} · Ж{' '}
            {barcodeConfirm.per100g.fat} · У {barcodeConfirm.per100g.carbs}
          </div>
          <div className="row">
            <input
              className="input"
              type="number"
              inputMode="decimal"
              min="1"
              value={grams}
              onChange={(e) => setGrams(e.target.value)}
              style={{ maxWidth: 110 }}
            />
            <span className="muted">грамм</span>
            <button
              type="button"
              className="btn"
              disabled={adding}
              onClick={() => addNormalizedProduct(barcodeConfirm, grams)}
            >
              <Check size={16} /> {adding ? '...' : 'Добавить'}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation card after Photo / Voice */}
      {aiConfirm && (
        <div className="card">
          <div className="row" style={{ marginBottom: 8 }}>
            <strong>Подтвердите распознанное</strong>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleConfirmAiItems}
              >
                <Check size={15} /> Добавить всё
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAiConfirm(null)}
                aria-label="Отмена"
              >
                <X size={15} />
              </button>
            </div>
          </div>
          {aiConfirm.note && <p className="muted">{aiConfirm.note}</p>}
          {aiConfirm.items.map((it, i) => (
            <div key={i} className="list-item">
              <div>
                <div style={{ fontWeight: 500 }}>
                  {it.name} ({it.grams}г)
                </div>
                <div className="muted">
                  {Math.round(it.calories)} ккал · Б {it.protein} · Ж {it.fat} · У {it.carbs}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search OpenFoodFacts + Instant Autocomplete + Manual */}
      {mode === 'search' && (
        <div className="card">
          <form onSubmit={handleSearchSubmit} className="row" style={{ marginBottom: 8 }}>
            <input
              className="input"
              placeholder="Начните вводить продукт (напр. твор, кур, греч)..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (selectedProduct) setSelectedProduct(null);
              }}
            />
            <button className="btn" type="submit" disabled={searching}>
              {searching ? '...' : 'Найти'}
            </button>
          </form>

          {searching && (
            <div className="muted" style={{ marginBottom: 6 }}>
              Ищем ещё варианты в Open Food Facts...
            </div>
          )}

          {selectedProduct ? (
            <div style={{ padding: 10, background: 'var(--bg)', borderRadius: 10 }}>
              <div style={{ fontWeight: 600 }}>{selectedProduct.name}</div>
              <div className="muted" style={{ marginBottom: 8 }}>
                На 100г: {selectedProduct.per100g.calories} ккал · Б {selectedProduct.per100g.protein} · Ж{' '}
                {selectedProduct.per100g.fat} · У {selectedProduct.per100g.carbs}
              </div>
              <div className="row">
                <input
                  className="input"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  value={grams}
                  onChange={(e) => setGrams(e.target.value)}
                  style={{ maxWidth: 110 }}
                />
                <span className="muted">грамм</span>
                <button
                  type="button"
                  className="btn"
                  disabled={adding}
                  onClick={() => addNormalizedProduct(selectedProduct, grams)}
                >
                  <Plus size={16} /> {adding ? '...' : 'Добавить'}
                </button>
              </div>
            </div>
          ) : (
            combinedResults.length > 0 && (
              <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                {combinedResults.map((p, idx) => (
                  <div
                    key={`${p.code || 'local'}-${idx}`}
                    className="list-item"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setSelectedProduct(p);
                      setGrams(100);
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 500 }}>{p.name}</div>
                      <div className="muted">
                        {p.brand ? `${p.brand} · ` : ''}
                        {p.per100g.calories} ккал / 100г (Б {p.per100g.protein} · Ж {p.per100g.fat} · У {p.per100g.carbs})
                      </div>
                    </div>
                    <Plus size={16} />
                  </div>
                ))}
              </div>
            )
          )}

          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '12px 0' }} />
          <div className="muted" style={{ marginBottom: 8 }}>
            Или добавить вручную (сохранится в «Моё» для поиска, на 100г):
          </div>
          <form onSubmit={handleAddManual} style={{ display: 'grid', gap: 8 }}>
            <input
              className="input"
              placeholder="Название продукта"
              value={manual.name}
              onChange={(e) => setManual({ ...manual, name: e.target.value })}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              <input
                className="input"
                type="number"
                inputMode="decimal"
                placeholder="Ккал"
                value={manual.calories}
                onChange={(e) => setManual({ ...manual, calories: e.target.value })}
              />
              <input
                className="input"
                type="number"
                inputMode="decimal"
                placeholder="Б (г)"
                value={manual.protein}
                onChange={(e) => setManual({ ...manual, protein: e.target.value })}
              />
              <input
                className="input"
                type="number"
                inputMode="decimal"
                placeholder="Ж (г)"
                value={manual.fat}
                onChange={(e) => setManual({ ...manual, fat: e.target.value })}
              />
              <input
                className="input"
                type="number"
                inputMode="decimal"
                placeholder="У (г)"
                value={manual.carbs}
                onChange={(e) => setManual({ ...manual, carbs: e.target.value })}
              />
            </div>
            <button className="btn btn-ghost" type="submit">
              Добавить вручную
            </button>
          </form>
        </div>
      )}

      {/* Today's Food Log with inline grams editing */}
      <div className="card">
        <strong style={{ display: 'block', marginBottom: 8 }}>Дневник питания</strong>
        {foods.length === 0 ? (
          <div className="muted">Пока ничего не добавлено за сегодня.</div>
        ) : (
          foods.map((f) => (
            <div key={f.id} className="list-item">
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 500 }}>
                  {f.name}{' '}
                  <span className="muted">({Math.round(f.grams)}г)</span>
                </div>
                <div className="muted">
                  {MEALS.find((m) => m.id === f.mealType)?.label || f.mealType} ·{' '}
                  {Math.round(f.calories)} ккал · Б {f.protein} · Ж {f.fat} · У {f.carbs}
                </div>

                {editingId === f.id && (
                  <div className="row" style={{ marginTop: 6, justifyContent: 'flex-start' }}>
                    <input
                      className="input"
                      type="number"
                      inputMode="decimal"
                      min="1"
                      value={editGrams}
                      onChange={(e) => setEditGrams(e.target.value)}
                      style={{ maxWidth: 90, padding: '6px 8px', fontSize: 13 }}
                    />
                    <span className="muted">г</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleSaveGramsEdit(f)}
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setEditingId(null)}
                      aria-label="Отмена"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>

              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setEditingId(editingId === f.id ? null : f.id);
                    setEditGrams(String(Math.round(f.grams)));
                  }}
                  aria-label="Изменить граммовку"
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => handleDelete(f.id)}
                  aria-label="Удалить"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
