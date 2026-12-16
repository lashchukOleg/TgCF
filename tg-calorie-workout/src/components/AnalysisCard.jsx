import React, { useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw, Sparkles } from 'lucide-react';
import { Spinner } from './ui';

import { t } from '../i18n';
const VERDICTS = {
  better: { label: 'Лучше прошлого', cls: 'badge-success' },
  same: { label: 'На уровне', cls: 'badge-accent' },
  worse: { label: 'Хуже прошлого', cls: 'badge-danger' },
  deload: { label: 'Разгрузка', cls: 'badge-warning' },
  progress: { label: 'Прогресс', cls: 'badge-success' },
  stable: { label: 'Стабильно', cls: 'badge-accent' },
  regress: { label: 'Спад', cls: 'badge-danger' },
};

function Verdict({ v }) {
  const m = VERDICTS[v] || VERDICTS.same;
  return <span className={`badge ${m.cls}`}>{t(m.label)}</span>;
}

function List({ title, items }) {
  if (!items?.length) return null;
  return (
    <div>
      <div className="section-label" style={{ marginTop: 10 }}>{title}</div>
      <ul className="analysis-list">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Короткий вывод ИИ + «Подробнее».
 * status: { state: 'done'|'waiting'|'due'|'failed'|'none', readyAt, message }
 */
export default function AnalysisCard({ title, data, status, busy, onRun, runLabel = t('Разобрать сейчас') }) {
  const [open, setOpen] = useState(false);

  if (busy) {
    return (
      <div className="analysis-card">
        <div className="row-start text-sm">
          <Spinner /> {t('Gemini разбирает…')}
        </div>
      </div>
    );
  }

  if (!data || status?.state !== 'done') {
    let text = null;
    if (status?.state === 'waiting') {
      const min = Math.max(1, Math.ceil((status.readyAt - Date.now()) / 60000));
      text = t('Разбор появится через ~{min} мин после последнего изменения — вдруг ещё добавите упражнения', { min });
    } else if (status?.state === 'failed') {
      text = t('Не получилось: {message}', { message: status.message });
    } else if (status?.state === 'due') {
      text = t('Тренировка закончена — разбор скоро появится');
    } else if (data) {
      text = t('Тренировку меняли после разбора — он обновится');
    }
    if (!text && !onRun) return null;
    return (
      <div className="analysis-card">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="grow">
            <div className="analysis-title">
              <Sparkles size={15} /> {title}
            </div>
            {text && <div className={`text-xs ${status?.state === 'failed' ? 'text-danger' : 'muted'}`}>{text}</div>}
          </div>
          {onRun && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRun}>
              <RefreshCw size={14} /> {runLabel}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="analysis-card">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="analysis-title">
          <Sparkles size={15} /> {title}
        </div>
        <Verdict v={data.verdict} />
      </div>
      <div className="strong" style={{ margin: '6px 0 4px' }}>{data.headline}</div>
      <div className="text-sm analysis-text">{data.summary}</div>

      {open && (
        <div className="analysis-details">
          {data.muscles?.length > 0 && (
            <div>
              <div className="section-label" style={{ marginTop: 10 }}>{t('По мышцам')}</div>
              {data.muscles.map((m, i) => (
                <div key={i} className="analysis-muscle">
                  <div className="row">
                    <span className="strong text-sm">{m.muscle}</span>
                    <Verdict v={m.verdict} />
                  </div>
                  <div className="text-sm analysis-text">{m.comment}</div>
                </div>
              ))}
            </div>
          )}
          <List title={t('Упражнения')} items={data.exercises?.map((e) => `${e.name}: ${e.comment}`)} />
          <List title={t('Что отстаёт')} items={data.lagging} />
          <List title={t('В следующий раз')} items={data.nextTime} />
          <List title={t('На следующую неделю')} items={data.nextWeek} />
        </div>
      )}

      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" className="link-btn row-start" style={{ gap: 4 }} onClick={() => setOpen(!open)}>
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {open ? t('Свернуть') : t('Подробнее')}
        </button>
        {onRun && (
          <button type="button" className="link-btn row-start muted" style={{ gap: 4 }} onClick={onRun}>
            <RefreshCw size={13} /> {t('Обновить')}
          </button>
        )}
      </div>
    </div>
  );
}
