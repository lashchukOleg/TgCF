import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, Minus, Plus, X } from 'lucide-react';
import { useBackButton, haptic } from '../lib/tgUi';
import { dismissToast, useToasts } from '../lib/toast';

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
            <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label="Закрыть">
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
  return <span className={`spinner ${large ? 'spinner-lg' : ''}`} aria-label="Загрузка" />;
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

export function Field({ label, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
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
  const set = (v) => {
    haptic.select();
    onChange(String(Math.max(1, Math.round(v))));
  };
  return (
    <div className="grams-control">
      <div className="grams-stepper">
        <button type="button" className="icon-btn icon-btn-lg" onClick={() => set(num - step)} aria-label="Меньше">
          <Minus size={18} />
        </button>
        <input
          className="input num"
          type="number"
          inputMode="decimal"
          min="1"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Граммы"
        />
        <button type="button" className="icon-btn icon-btn-lg" onClick={() => set(num + step)} aria-label="Больше">
          <Plus size={18} />
        </button>
      </div>
      <div className="chip-row" style={{ justifyContent: 'center' }}>
        {GRAM_PRESETS.map((g) => (
          <button
            key={g}
            type="button"
            className={`chip chip-sm ${num === g ? 'active' : ''}`}
            onClick={() => set(g)}
          >
            {g} г
          </button>
        ))}
      </div>
    </div>
  );
}

/** Сводка КБЖУ для выбранной граммовки */
export function MacroSummary({ per100g, grams }) {
  const f = (Number(grams) || 0) / 100;
  const items = [
    { label: 'ккал', val: Math.round((Number(per100g?.calories) || 0) * f) },
    { label: 'белки', val: ((Number(per100g?.protein) || 0) * f).toFixed(1) },
    { label: 'жиры', val: ((Number(per100g?.fat) || 0) * f).toFixed(1) },
    { label: 'углев.', val: ((Number(per100g?.carbs) || 0) * f).toFixed(1) },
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
