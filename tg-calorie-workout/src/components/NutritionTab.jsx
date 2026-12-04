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
  const [mode, setMode] = useState(null); // 'search' | 'barcode' | 'photo' | 'voice'
  const [mealType, setMealType] = useState('lunch');

  // Open Food Facts + instant autocomplete search
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [grams, setGrams] = useState(100);
  const [adding, setAdding] = useState(false);

  // Manual entry (per 100g by default so it's reusable in search!)
  const [manual, setManual] = useState({ name: '', calories: '', protein: '', fat: '', carbs: '' });

  // Photo + details
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoDetails, setPhotoDetails] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiItems, setAiItems] = useState([]);
  const [aiNote, setAiNote] = useState('');

  // Voice
  const [recording, setRecording] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  const [error, setError] = useState('');

  // Instant local suggestions (user's custom foods + built-in Russian foods) from the 1st character
  const instantMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const custom = getCustomFoods().filter((item) => item.name.toLowerCase().includes(q));
    const common = matchCommonFoods(query);
    const seen = new Set(custom.map((c) => c.name.toLowerCase()));
    return [...custom, ...common.filter((c) => !seen.has(c.name.toLowerCase()))];
  }, [query, foods]);

  // Live debounced Open Food Facts search from 2+ characters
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
        if (err.name !== 'AbortError') {
          setError(err.message);
        }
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

  async function handleAddSelectedProduct() {
    if (!selectedProduct || adding) return;
    setError('');
    setAdding(true);
    try {
      const safeGrams = Math.max(1, Number(grams) || 100);
      const factor = safeGrams / 100;
      const item = {
        mealType,
        name:
          selectedProduct.brand &&
          selectedProduct.brand !== 'База продуктов' &&
          selectedProduct.brand !== 'Моё'
            ? `${selectedProduct.name} (${selectedProduct.brand})`
            : selectedProduct.name,
        grams: safeGrams,
        calories: Math.round((Number(selectedProduct.per100g?.calories) || 0) * factor),
        protein: Number(((Number(selectedProduct.per100g?.protein) || 0) * factor).toFixed(1)),
        fat: Number(((Number(selectedProduct.per100g?.fat) || 0) * factor).toFixed(1)),
        carbs: Number(((Number(selectedProduct.per100g?.carbs) || 0) * factor).toFixed(1)),
        source: selectedProduct.code ? 'openfoodfacts' : 'manual',
        barcode: selectedProduct.code || null,
      };
      await callServerless('addFoodLogs', { items: [item] });
      setSelectedProduct(null);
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

  async function handleAnalyzePhoto() {
    if (!photoFile) return;
    setError('');
    setAiLoading(true);
    setAiItems([]);
    setAiNote('');
    try {
      const imageBase64 = await fileToBase64(photoFile);
      const res = await callServerless('analyzeFoodPhoto', {
        imageBase64,
        mimeType: photoFile.type || 'image/jpeg',
        detailsText: photoDetails.trim(),
      });
      setAiItems(res.items || []);
      setAiNote(res.note || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function toggleVoiceRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    setError('');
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
        setAiLoading(true);
        try {
          const audioBase64 = await fileToBase64(blob);
          const res = await callServerless('parseVoiceFood', {
            audioBase64,
            mimeType: blob.type || 'audio/webm',
          });
          if (res.transcript) setVoiceText(res.transcript);
          setAiItems(res.items || []);
        } catch (err) {
          setError(err.message);
        } finally {
          setAiLoading(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Микрофон недоступен. Вы можете продиктовать клавиатурой или ввести текст ниже.');
    }
  }

  async function handleParseVoiceText() {
    if (!voiceText.trim()) return;
    setError('');
    setAiLoading(true);
    try {
      const res = await callServerless('parseVoiceFood', { transcript: voiceText.trim() });
      setAiItems(res.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSaveAiItems() {
    if (!aiItems.length) return;
    await callServerless('addFoodLogs', {
      items: aiItems.map((it) => ({
        ...it,
        mealType,
        source: mode === 'photo' ? 'photo' : 'voice',
      })),
    });
    setAiItems([]);
    setPhotoFile(null);
    setPhotoPreview('');
    setPhotoDetails('');
    setVoiceText('');
    setMode(null);
    onFoodsChanged();
  }

  async function handleDelete(id) {
    await callServerless('deleteFoodLog', { id });
    onFoodsChanged();
  }

  return (
    <div>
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
          <div className="macro-item">
            <div className="muted">Белки</div>
            <strong>{totals.protein.toFixed(0)}г</strong>{' '}
            <span className="muted">/ {profile.proteinGoal}</span>
          </div>
          <div className="macro-item">
            <div className="muted">Жиры</div>
            <strong>{totals.fat.toFixed(0)}г</strong>{' '}
            <span className="muted">/ {profile.fatGoal}</span>
          </div>
          <div className="macro-item">
            <div className="muted">Углеводы</div>
            <strong>{totals.carbs.toFixed(0)}г</strong>{' '}
            <span className="muted">/ {profile.carbsGoal}</span>
          </div>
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
          className={`quick-btn ${mode === 'photo' ? 'active' : ''}`}
          onClick={() => {
            setMode(mode === 'photo' ? null : 'photo');
            setAiItems([]);
            setError('');
          }}
        >
          <Camera size={18} />
          <span>Фото</span>
        </button>
        <button
          type="button"
          className={`quick-btn ${mode === 'voice' ? 'active' : ''}`}
          onClick={() => {
            setMode(mode === 'voice' ? null : 'voice');
            setAiItems([]);
            setError('');
          }}
        >
          <Mic size={18} />
          <span>Голос</span>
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
            setSelectedProduct(p);
            setGrams(100);
            setMode('search');
          }}
        />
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
                  onClick={handleAddSelectedProduct}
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

      {/* Photo + details */}
      {mode === 'photo' && (
        <div className="card" style={{ display: 'grid', gap: 10 }}>
          <strong>Сканирование по фото</strong>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setPhotoFile(f);
              setPhotoPreview(URL.createObjectURL(f));
            }}
          />
          {photoPreview && (
            <img
              src={photoPreview}
              alt="Блюдо"
              style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 10 }}
            />
          )}
          <textarea
            className="textarea"
            rows={2}
            placeholder="Допишите детали к фото (например: жарено на оливковом масле, ~250г, без соуса)"
            value={photoDetails}
            onChange={(e) => setPhotoDetails(e.target.value)}
          />
          <button type="button" className="btn" onClick={handleAnalyzePhoto} disabled={!photoFile || aiLoading}>
            {aiLoading ? 'Распознаём...' : 'Распознать блюдо'}
          </button>
        </div>
      )}

      {/* Voice */}
      {mode === 'voice' && (
        <div className="card" style={{ display: 'grid', gap: 10 }}>
          <strong>Голосовой ввод продуктов и блюд</strong>
          <button type="button" className="btn" onClick={toggleVoiceRecording} disabled={aiLoading}>
            {recording ? (
              <>
                <MicOff size={16} /> Остановить запись
              </>
            ) : (
              <>
                <Mic size={16} /> Надиктовать блюдо
              </>
            )}
          </button>
          <div className="muted">Или вставьте/отредактируйте текст диктовки:</div>
          <textarea
            className="textarea"
            rows={2}
            placeholder="Например: овсянка 60 грамм на молоке 200 мл, один банан и ложка мёда"
            value={voiceText}
            onChange={(e) => setVoiceText(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleParseVoiceText}
            disabled={!voiceText.trim() || aiLoading}
          >
            {aiLoading ? 'Разбираем...' : 'Разобрать текст в КБЖУ'}
          </button>
        </div>
      )}

      {/* AI Detected Items Preview */}
      {aiItems.length > 0 && (
        <div className="card">
          <div className="row" style={{ marginBottom: 8 }}>
            <strong>Распознанные продукты</strong>
            <button type="button" className="btn btn-sm" onClick={handleSaveAiItems}>
              <Check size={15} /> Добавить всё
            </button>
          </div>
          {aiNote && <p className="muted">{aiNote}</p>}
          {aiItems.map((it, i) => (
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

      {/* Today's Food Log */}
      <div className="card">
        <strong style={{ display: 'block', marginBottom: 8 }}>Дневник питания</strong>
        {foods.length === 0 ? (
          <div className="muted">Пока ничего не добавлено за сегодня.</div>
        ) : (
          foods.map((f) => (
            <div key={f.id} className="list-item">
              <div>
                <div style={{ fontWeight: 500 }}>
                  {f.name}{' '}
                  <span className="muted">({Math.round(f.grams)}г)</span>
                </div>
                <div className="muted">
                  {MEALS.find((m) => m.id === f.mealType)?.label || f.mealType} ·{' '}
                  {Math.round(f.calories)} ккал · Б {f.protein} · Ж {f.fat} · У {f.carbs}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => handleDelete(f.id)}
                aria-label="Удалить"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
