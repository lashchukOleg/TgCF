import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, Minus, Plus, X } from 'lucide-react';
import { useBackButton, haptic } from '../lib/tgUi';
import { LIMITS, checkRange, clampNum } from '../lib/limits';
import { dismissToast, useToasts } from '../lib/toast';
import { scalePer100g } from '../lib/nutrition';

import { t } from '../i18n';
/* ------------------------------------------------------------------------ */
/* Bottom sheet                                                              */
/* ------------------------------------------------------------------------ */

export function Sheet({ title, onClose, children, footer, tall = false, headerExtra = null }) {
  useBackButton(onClose);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div
      className="sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`sheet ${tall ? 'is-tall' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grabber" />
        <div className="sheet-header">
          <h2 className="sheet-title">{title}</h2>
          <div className="row-start">
            {headerExtra}
            <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label={t('Закрыть')}>
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Toasts                                                                    */
/* ------------------------------------------------------------------------ */

const TOAST_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

export function Toaster() {
  const list = useToasts();
  return (
    <div className="toaster" aria-live="polite">
      {list.map((t) => {
        const Icon = TOAST_ICONS[t.type] || Info;
        return (
          <div key={t.id} className={`toast toast-${t.type}`} onClick={() => dismissToast(t.id)}>
            <Icon size={17} />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Мелкие примитивы                                                          */
/* ------------------------------------------------------------------------ */

export function Spinner({ large = false }) {
  return <span className={`spinner ${large ? 'spinner-lg' : ''}`} aria-label={t('Загрузка')} />;
}

export function EmptyState({ icon: Icon, title, children }) {
  return (
    <div className="empty-state">
      {Icon && (
        <span className="empty-state-icon">
          <Icon size={22} />
        </span>
      )}
      {title && <div className="empty-state-title">{title}</div>}
      {children && <div className="text-sm">{children}</div>}
    </div>
  );
}

export function Field({ label, error, children }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={value === o.id}
          className={value === o.id ? 'active' : ''}
          onClick={() => {
            if (value !== o.id) haptic.select();
            onChange(o.id);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Выбор граммовки: −/+ и быстрые пресеты                                    */
/* ------------------------------------------------------------------------ */

const GRAM_PRESETS = [50, 100, 150, 200, 300];

export function GramsControl({ value, onChange, step = 10 }) {
  const num = Number(value) || 0;
  const error = checkRange(value, LIMITS.grams);
  const set = (v) => {
    haptic.select();
    onChange(String(Math.round(clampNum(v, LIMITS.grams))));
  };
  return (
    <div className="grams-control">
      <div className="grams-stepper">
        <button type="button" className="icon-btn icon-btn-lg" onClick={() => set(num - step)} aria-label={t('Меньше')}>
          <Minus size={18} />
        </button>
        <input
          className="input num"
          type="number"
          inputMode="decimal"
          min={LIMITS.grams.min}
          max={LIMITS.grams.max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t('Граммы')}
          aria-invalid={Boolean(error)}
        />
        <button type="button" className="icon-btn icon-btn-lg" onClick={() => set(num + step)} aria-label={t('Больше')}>
          <Plus size={18} />
        </button>
      </div>
      {error && (
        <div className="input-error" role="alert" style={{ textAlign: 'center' }}>
          {error}
        </div>
      )}
      <div className="chip-row" style={{ justifyContent: 'center' }}>
        {GRAM_PRESETS.map((g) => (
          <button
            key={g}
            type="button"
            className={`chip chip-sm ${num === g ? 'active' : ''}`}
            onClick={() => set(g)}
          >
            {g} {t('г')}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Сводка КБЖУ для выбранной граммовки — ровно то, что попадёт в дневник */
export function MacroSummary({ per100g, grams }) {
  const s = scalePer100g(per100g, grams);
  const items = [
    { label: t('ккал'), val: s.calories },
    { label: t('белки'), val: s.protein },
    { label: t('жиры'), val: s.fat },
    { label: t('углев.'), val: s.carbs },
  ];
  return (
    <div className="product-macros">
      {items.map((i) => (
        <div key={i.label}>
          <b className="num">{i.val}</b>
          <span className="muted text-xs">{i.label}</span>
        </div>
      ))}
    </div>
  );
}
