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
import {
  buildFoodLogItem,
  dayBalance,
  groupFoodsByMeal,
  macroColor,
  rescaleFoodLog,
  sumTotals,
} from '../lib/nutrition';
import { MAX_RECORDING_MS, blobToBase64, prepareImageForAi, recorderOptions } from '../lib/media';
import { haptic } from '../lib/tgUi';
import { LIMITS, checkRange, validatePer100 } from '../lib/limits';
import { useElapsedSeconds } from '../lib/useElapsed';
import { toast } from '../lib/toast';
import BarcodeModal from './BarcodeModal';
import { EmptyState, GramsControl, MacroSummary, Sheet, Spinner } from './ui';

import { t } from '../i18n';
const MEALS = [
  { id: 'breakfast', label: 'Завтрак' },
  { id: 'lunch', label: 'Обед' },
  { id: 'dinner', label: 'Ужин' },
  { id: 'snack', label: 'Перекус' },
];

function mealLabel(id) {
  return t(MEALS.find((m) => m.id === id)?.label || id);
}

// Серый → зелёный (норма) → красный (перебор)
function getMacroStyle(current, goal) {
  const { ratio, rgb, active } = macroColor(current, goal);
  const [r, g, b] = rgb;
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
      <button type="button" className="icon-btn" onClick={() => go(-1)} aria-label={t('Предыдущий день')}>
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
            aria-label={t('Выбрать дату')}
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
                {t('к сегодня')}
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
        aria-label={t('Следующий день')}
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
  const [remoteError, setRemoteError] = useState('');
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
  const recordLimitRef = useRef(null);
  const aiSeconds = useElapsedSeconds(photoLoading || voiceLoading);
  const recSeconds = useElapsedSeconds(recording);

  useEffect(() => () => clearTimeout(recordLimitRef.current), []);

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
      setRemoteError('');
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      setRemoteError('');
      try {
        const list = await searchOpenFoodFacts(trimmed, { signal: controller.signal });
        if (!controller.signal.aborted) setRemoteResults(list);
      } catch (err) {
        // Без тоста: локальные результаты уже на экране, ошибку показываем строкой в списке
        if (err.name !== 'AbortError' && !controller.signal.aborted) {
          setRemoteResults([]);
          setRemoteError(t('Open Food Facts сейчас недоступен — показаны только «Моё» и частые продукты'));
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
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

  const totals = useMemo(() => sumTotals(foods), [foods]);
  // Пока поле калорий пустое — не ругаемся, кнопка и так неактивна
  const manualErrors = manual.calories === '' ? {} : validatePer100(manual);
  const foodsByMeal = useMemo(() => groupFoodsByMeal(foods, MEALS), [foods]);
  const { goal, remaining, isOver, percent: calPct } = dayBalance(
    totals.calories,
    profile.dailyCalorieGoal
  );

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
    const gramsError = checkRange(targetGrams, LIMITS.grams);
    if (gramsError) {
      haptic.error();
      toast.error(gramsError);
      return;
    }
    setAdding(true);
    try {
      const item = buildFoodLogItem(product, targetGrams, mealType);
      await callServerless('addFoodLogs', { date, items: [item] });
      setBarcodeConfirm(null);
      closeSearch();
      toast.success(addedMessage(t('Добавлено в «{v0}»', { v0: mealLabel(mealType) })));
      await onFoodsChanged();
    } catch (err) {
      toast.error(err.message || t('Не удалось добавить продукт'));
    } finally {
      setAdding(false);
    }
  }

  async function handleAddManual(e) {
    e.preventDefault();
    if (!manual.name.trim() || !manual.calories) return;
    const firstError = Object.values(validatePer100(manual))[0];
    if (firstError) {
      haptic.error();
      toast.error(firstError);
      return;
    }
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
      toast.success(addedMessage(t('Продукт добавлен и сохранён в «Моё»')));
      await onFoodsChanged();
    } catch (err) {
      toast.error(err.message || t('Не удалось добавить продукт'));
    }
  }

  async function handleDirectPhotoSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMode(null);
    setPhotoLoading(true);
    try {
      // Уменьшаем фото до ~1024 px: вместо 3–8 МБ уходит ~150 КБ
      const image = await prepareImageForAi(file);
      const res = await callServerless('analyzeFoodPhoto', {
        imageBase64: image.base64,
        mimeType: image.mimeType,
      });
      if (!res?.items?.length) {
        toast.error(t('Не удалось распознать блюда на фото'));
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
      clearTimeout(recordLimitRef.current);
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    setMode(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let recorder;
      try {
        recorder = new MediaRecorder(stream, recorderOptions());
      } catch {
        recorder = new MediaRecorder(stream);
      }
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearTimeout(recordLimitRef.current);
        setRecording(false);
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 1000) {
          toast.error(t('Запись получилась пустой — держите кнопку дольше и говорите ближе к микрофону'));
          return;
        }
        setVoiceLoading(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await callServerless('parseVoiceFood', {
            audioBase64,
            mimeType: blob.type || 'audio/webm',
          });
          if (!res?.items?.length) {
            toast.error(t('Не удалось разобрать продукты из записи'));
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
      // Защита от забытой записи: через минуту останавливаем сами
      recordLimitRef.current = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, MAX_RECORDING_MS);
    } catch {
      toast.error(t('Доступ к микрофону запрещён или недоступен'));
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
      toast.success(addedMessage(t('Добавлено: {length} в «{v1}»', { length: aiConfirm.items.length, v1: mealLabel(mealType) })));
      setAiConfirm(null);
      await onFoodsChanged();
    } catch (err) {
      toast.error(err.message || t('Не удалось добавить'));
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveGramsEdit(foodItem) {
    const gramsError = checkRange(editGrams, LIMITS.grams);
    if (gramsError) {
      haptic.error();
      toast.error(gramsError);
      return;
    }
    try {
      await callServerless('updateFoodLog', { date, ...rescaleFoodLog(foodItem, editGrams) });
      haptic.success();
      setEditingId(null);
      onFoodsChanged();
    } catch (err) {
      toast.error(err.message || t('Не удалось сохранить'));
    }
  }

  async function handleDelete(f) {
    haptic.tap();
    try {
      await callServerless('deleteFoodLog', { date, id: f.id });
      toast.info(t('Удалено: {name}', { name: f.name }));
      onFoodsChanged();
    } catch (err) {
      toast.error(err.message || t('Не удалось удалить'));
    }
  }

  const aiTotalKcal = aiConfirm
    ? Math.round(sumTotals(aiConfirm.items).calories)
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
            <div className="muted">{isToday ? t('Съедено сегодня') : t('Съедено · {dayShort}', { dayShort })}</div>
            <div className="kcal-big num">
              {Math.round(totals.calories)}
              <span className="muted" style={{ fontSize: 15, fontWeight: 500, letterSpacing: 0 }}>
                {' '}
                / {goal} {t('ккал')}
              </span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="muted">{isOver ? t('Сверх нормы') : isToday ? t('Осталось') : t('Недобор')}</div>
            <div className={`strong num ${isOver ? 'text-danger' : ''}`} style={{ fontSize: 17 }}>
              {Math.abs(remaining)} {t('ккал')}
            </div>
          </div>
        </div>

        <div className="progress-track">
          <div className={`progress-fill ${isOver ? 'is-over' : ''}`} style={{ width: `${calPct}%` }} />
        </div>

        <div className="macro-grid">
          {[
            { label: t('Белки'), val: totals.protein, goal: profile.proteinGoal },
            { label: t('Жиры'), val: totals.fat, goal: profile.fatGoal },
            { label: t('Углеводы'), val: totals.carbs, goal: profile.carbsGoal },
          ].map((m) => {
            const st = getMacroStyle(m.val, m.goal);
            return (
              <div key={m.label} className="macro-item" style={st.cardStyle}>
                <div className="muted text-xs">{m.label}</div>
                <div className="num" style={{ margin: '1px 0 6px' }}>
                  <strong style={{ color: st.color, fontSize: 16 }}>{m.val.toFixed(0)}</strong>
                  <span className="muted"> / {m.goal} {t('г')}</span>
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
        {isToday ? t('Добавить в приём пищи') : t('Добавить за {v0}', { v0: fullDayLabel(date) })}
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
            {t(m.label)}
          </button>
        ))}
      </div>

      {/* Способы добавления */}
      <div className="quick-actions">
        <button type="button" className="quick-btn" onClick={openSearch}>
          <span className="quick-btn-icon">
            <Search size={19} />
          </span>
          <span>{t('Поиск')}</span>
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
          <span>{t('Штрихкод')}</span>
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
          <span className="num">{photoLoading ? t('Анализ {aiSeconds} с', { aiSeconds }) : t('Фото')}</span>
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
          <span className="num">
            {recording ? t('Стоп · {recSeconds} с', { recSeconds }) : voiceLoading ? t('Анализ {aiSeconds} с', { aiSeconds }) : t('Голос')}
          </span>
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
          title={t('Продукт найден')}
          onClose={() => setBarcodeConfirm(null)}
          footer={
            <button
              type="button"
              className="btn btn-block"
              disabled={adding}
              onClick={() => addNormalizedProduct(barcodeConfirm, grams)}
            >
              {adding ? <Spinner /> : <Check size={18} />} {t('Добавить в «{meal}»', { meal: mealLabel(mealType) })}
            </button>
          }
        >
          <div className="stack">
            <div>
              <div className="strong" style={{ fontSize: 17 }}>
                {barcodeConfirm.name}
              </div>
              <div className="muted">
                {barcodeConfirm.brand ? `${t(barcodeConfirm.brand)} · ` : ''}
                {barcodeConfirm.per100g.calories} {t('ккал на 100 г')}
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
          title={aiConfirm.source === 'photo' ? t('Распознано на фото') : t('Распознано из речи')}
          onClose={() => setAiConfirm(null)}
          footer={
            <button
              type="button"
              className="btn btn-block"
              disabled={adding || aiConfirm.items.length === 0}
              onClick={handleConfirmAiItems}
            >
              {adding ? <Spinner /> : <Check size={18} />} {t('Добавить всё ·')} {aiTotalKcal} {t('ккал')}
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
            <EmptyState icon={Utensils} title={t('Список пуст')} />
          ) : (
            aiConfirm.items.map((it, i) => (
              <div key={i} className="list-item">
                <div className="grow">
                  <div className="item-title">
                    {it.name} <span className="muted">· {it.grams} {t('г')}</span>
                  </div>
                  <div className="muted num">
                    {Math.round(it.calories)} {t('ккал · Б')} {it.protein} {t('· Ж')} {it.fat} {t('· У')} {it.carbs}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm is-plain"
                  aria-label={t('Убрать')}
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
          title={selectedProduct ? t('Сколько грамм?') : t('Добавить продукт')}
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
                {adding ? <Spinner /> : <Plus size={18} />} {t('Добавить в «{meal}»', { meal: mealLabel(mealType) })}
              </button>
            ) : null
          }
        >
          {selectedProduct ? (
            <div className="stack">
              <button type="button" className="link-btn row-start" onClick={() => setSelectedProduct(null)}>
                <ChevronLeft size={16} /> {t('К результатам')}
              </button>
              <div>
                <div className="strong" style={{ fontSize: 17 }}>
                  {selectedProduct.name}
                </div>
                <div className="muted">
                  {selectedProduct.brand ? `${t(selectedProduct.brand)} · ` : ''}
                  {selectedProduct.per100g.calories} {t('ккал на 100 г')}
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
                  placeholder={t('Творог, курица, гречка…')}
                  value={query}
                  autoFocus
                  onChange={(e) => setQuery(e.target.value)}
                />
                {searching && <Spinner />}
              </div>

              {remoteError && query.trim() !== '' && <div className="muted text-xs">{remoteError}</div>}

              {query.trim() === '' ? (
                <EmptyState icon={Search} title={t('Начните вводить название')}>
                  {t('Сначала покажем «Моё» и частые продукты, затем — Open Food Facts')}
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
                          {p.brand ? `${t(p.brand)} · ` : ''}
                          <span className="num">
                            {p.per100g.calories} {t('ккал · Б')} {p.per100g.protein} {t('· Ж')} {p.per100g.fat} {t('· У')}{' '}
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
                  <EmptyState icon={Search} title={t('Ничего не нашлось')}>
                    {t('Попробуйте другое название или добавьте продукт вручную')}
                  </EmptyState>
                )
              )}

              <hr className="divider" />

              {!showManual ? (
                <button type="button" className="btn btn-secondary btn-block" onClick={() => setShowManual(true)}>
                  <Pencil size={16} /> {t('Ввести КБЖУ вручную')}
                </button>
              ) : (
                <form onSubmit={handleAddManual} className="stack-sm" noValidate>
                  <div className="section-label">{t('Свой продукт · на 100 г')}</div>
                  <input
                    className="input"
                    placeholder={t('Название продукта')}
                    value={manual.name}
                    onChange={(e) => setManual({ ...manual, name: e.target.value })}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                    {[
                      ['calories', t('Ккал')],
                      ['protein', t('Б, г')],
                      ['fat', t('Ж, г')],
                      ['carbs', t('У, г')],
                    ].map(([key, ph]) => (
                      <input
                        key={key}
                        className="input input-sm"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={key === 'calories' ? LIMITS.kcalPer100.max : LIMITS.macroPer100.max}
                        placeholder={ph}
                        aria-label={t('{ph} на 100 г', { ph })}
                        aria-invalid={Boolean(manualErrors[key])}
                        value={manual[key]}
                        onChange={(e) => setManual({ ...manual, [key]: e.target.value })}
                      />
                    ))}
                  </div>
                  {Object.values(manualErrors)[0] ? (
                    <div className="input-error" role="alert">
                      {Object.values(manualErrors)[0]}
                    </div>
                  ) : (
                    <div className="muted text-xs">
                      {t('Значения на 100 г. Сохранится в «Моё» и будет находиться в поиске.')}
                    </div>
                  )}
                  <button
                    className="btn btn-block"
                    type="submit"
                    disabled={!manual.name.trim() || !manual.calories || Object.keys(manualErrors).length > 0}
                  >
                    <Plus size={18} /> {t('Добавить')}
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
          <span>{isToday ? t('Дневник питания') : t('Дневник · {dayShort}', { dayShort })}</span>
          {foods.length > 0 && <span className="badge">{foods.length}</span>}
        </div>

        {foods.length === 0 ? (
          isToday ? (
            <EmptyState icon={Utensils} title={t('Пока пусто')}>
              {t('Добавьте первый продукт — поиском, штрихкодом, фото или голосом')}
            </EmptyState>
          ) : (
            <EmptyState icon={CalendarDays} title={t('В этот день записей нет')}>
              {t('Забыли записать? Добавьте продукты — они попадут в')} {fullDayLabel(date)}
            </EmptyState>
          )
        ) : (
          foodsByMeal.map((group) => (
            <div key={group.id} className="meal-group">
              <div className="meal-group-head">
                <span className="section-label" style={{ margin: 0 }}>
                  {t(group.label)}
                </span>
                <span className="muted num text-xs">{Math.round(group.kcal)} {t('ккал')}</span>
              </div>

              {group.items.map((f) => (
                <div key={f.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                  <div className="grow">
                    <div className="item-title">
                      {f.name} <span className="muted">· {Math.round(f.grams)} {t('г')}</span>
                    </div>
                    <div className="muted num">
                      {Math.round(f.calories)} {t('ккал · Б')} {f.protein} {t('· Ж')} {f.fat} {t('· У')} {f.carbs}
                    </div>

                    {editingId === f.id && (
                      <div className="row-start" style={{ marginTop: 8 }}>
                        <input
                          className="input input-sm num"
                          type="number"
                          inputMode="decimal"
                          min={LIMITS.grams.min}
                          max={LIMITS.grams.max}
                          aria-invalid={Boolean(checkRange(editGrams, LIMITS.grams))}
                          autoFocus
                          value={editGrams}
                          onChange={(e) => setEditGrams(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveGramsEdit(f);
                          }}
                          style={{ maxWidth: 96 }}
                        />
                        <span className="muted">{t('г')}</span>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm is-accent"
                          onClick={() => handleSaveGramsEdit(f)}
                          aria-label={t('Сохранить')}
                        >
                          <Check size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          onClick={() => setEditingId(null)}
                          aria-label={t('Отмена')}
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
                      aria-label={t('Изменить граммовку')}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm is-plain"
                      onClick={() => handleDelete(f)}
                      aria-label={t('Удалить')}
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
