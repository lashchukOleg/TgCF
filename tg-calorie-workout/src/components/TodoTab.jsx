import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, Flag, ListTodo, Mic, Plus, Square, Trash2, X } from 'lucide-react';
import { callServerless } from '../lib/tgBridge';
import { addDays, localDateStr } from '../lib/date';
import {
  PRIORITIES,
  TODO_FILTERS,
  TODO_LIMITS,
  dueLabel,
  dueStatus,
  filterTodos,
  sanitizeTodo,
  sortTodos,
  todoStats,
} from '../lib/todos';
import { confirmAction, haptic } from '../lib/tgUi';
import { toast } from '../lib/toast';
import { useElapsedSeconds } from '../lib/useElapsed';
import { useVoiceRecorder } from '../lib/useVoiceRecorder';
import { EmptyState, Field, Segmented, Sheet, Spinner } from './ui';

import { t } from '../i18n';
/** Быстрый выбор срока: чипы «Сегодня / Завтра / Без срока» + календарь */
function DueDatePicker({ value, onChange }) {
  const today = localDateStr();
  const tomorrow = addDays(today, 1);
  const presets = [
    { id: today, label: t('Сегодня') },
    { id: tomorrow, label: t('Завтра') },
    { id: '', label: t('Без срока') },
  ];
  const isCustom = value && value !== today && value !== tomorrow;
  return (
    <div className="chip-row todo-due-picker">
      {presets.map((p) => (
        <button
          key={p.id || 'none'}
          type="button"
          className={`chip chip-sm ${value === p.id ? 'active' : ''}`}
          onClick={() => {
            haptic.select();
            onChange(p.id);
          }}
        >
          {t(p.label)}
        </button>
      ))}
      <label className={`chip chip-sm todo-date-chip ${isCustom ? 'active' : ''}`}>
        <CalendarDays size={14} />
        {isCustom ? dueLabel(value) : t('Дата')}
        <input
          type="date"
          value={value || ''}
          min={today}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t('Выбрать дату')}
        />
      </label>
    </div>
  );
}

function TodoItem({ todo, today, onToggle, onOpen }) {
  const status = dueStatus(todo.dueDate, today);
  return (
    <div className={`todo-item ${todo.done ? 'is-done' : ''}`}>
      <button
        type="button"
        className={`todo-check ${todo.done ? 'checked' : ''}`}
        onClick={() => onToggle(todo)}
        aria-label={todo.done ? t('Вернуть в работу') : t('Отметить выполненной')}
      >
        {todo.done && <Check size={14} strokeWidth={3} />}
      </button>
      <button type="button" className="todo-body" onClick={() => onOpen(todo)}>
        <span className="todo-title">{todo.title}</span>
        {(todo.dueDate || todo.priority !== 'normal') && (
          <span className="todo-meta">
            {todo.priority === 'high' && (
              <span className="todo-badge is-high">
                <Flag size={11} /> {t('Важно')}
              </span>
            )}
            {todo.priority === 'low' && <span className="todo-badge">{t('Потом')}</span>}
            {todo.dueDate && (
              <span className={`todo-due due-${todo.done ? 'none' : status}`}>
                <CalendarDays size={11} /> {dueLabel(todo.dueDate, today)}
              </span>
            )}
          </span>
        )}
      </button>
    </div>
  );
}

export default function TodoTab() {
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('open');

  // Быстрое добавление
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [adding, setAdding] = useState(false);

  // Редактирование
  const [editing, setEditing] = useState(null); // копия задачи
  const [saving, setSaving] = useState(false);

  // Голос
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceResult, setVoiceResult] = useState(null); // { transcript, items }

  const today = localDateStr();

  const load = useCallback(async () => {
    try {
      const res = await callServerless('getTodos');
      setTodos((res?.todos || []).map(sanitizeTodo).filter(Boolean));
    } catch (err) {
      toast.error(err.message || t('Не удалось загрузить задачи'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const { recording, toggle: toggleVoice } = useVoiceRecorder(async ({ audioBase64, mimeType }) => {
    setVoiceLoading(true);
    try {
      const res = await callServerless('parseVoiceTodos', { audioBase64, mimeType });
      const items = (res?.items || []).map(sanitizeTodo).filter(Boolean);
      if (!items.length) {
        toast.error(
          res?.transcript ? t('Не нашёл задач в «{transcript}»', { transcript: res.transcript }) : t('Не удалось разобрать задачи из записи')
        );
      } else {
        haptic.success();
        setVoiceResult({ transcript: res.transcript || '', items });
      }
    } catch (err) {
      toast.error(err.message || t('Ошибка распознавания'));
    } finally {
      setVoiceLoading(false);
    }
  });
  const recSeconds = useElapsedSeconds(recording);
  const aiSeconds = useElapsedSeconds(voiceLoading);

  const stats = useMemo(() => todoStats(todos, today), [todos, today]);
  const visible = useMemo(() => sortTodos(filterTodos(todos, filter, today)), [todos, filter, today]);

  async function addItems(items) {
    const res = await callServerless('addTodos', { items });
    const inserted = (res?.inserted || []).map(sanitizeTodo).filter(Boolean);
    setTodos((prev) => [...prev, ...inserted]);
    return inserted;
  }

  async function handleQuickAdd(e) {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || adding) return;
    setAdding(true);
    try {
      await addItems([{ title: clean, dueDate, priority: 'normal' }]);
      haptic.success();
      setTitle('');
      if (filter === 'done') setFilter('open');
    } catch (err) {
      haptic.error();
      toast.error(err.message || t('Не удалось добавить задачу'));
    } finally {
      setAdding(false);
    }
  }

  async function handleConfirmVoice() {
    if (!voiceResult?.items?.length || adding) return;
    setAdding(true);
    try {
      const inserted = await addItems(voiceResult.items);
      haptic.success();
      toast.success(inserted.length === 1 ? t('Задача добавлена') : t('Добавлено задач: {length}', { length: inserted.length }));
      setVoiceResult(null);
      if (filter === 'done') setFilter('open');
    } catch (err) {
      toast.error(err.message || t('Не удалось добавить задачи'));
    } finally {
      setAdding(false);
    }
  }

  async function patchTodo(id, patch) {
    const res = await callServerless('updateTodo', { id, ...patch });
    const next = sanitizeTodo(res?.todo);
    if (next) setTodos((prev) => prev.map((t) => (t.id === id ? next : t)));
    return next;
  }

  async function handleToggle(todo) {
    const done = !todo.done;
    if (done) haptic.success();
    else haptic.tap();
    // Оптимистично: галочка ставится сразу, при ошибке откатываем
    setTodos((prev) =>
      prev.map((t) => (t.id === todo.id ? { ...t, done, doneAt: done ? new Date().toISOString() : null } : t))
    );
    try {
      await patchTodo(todo.id, { done });
    } catch (err) {
      setTodos((prev) => prev.map((t) => (t.id === todo.id ? todo : t)));
      toast.error(err.message || t('Не удалось обновить задачу'));
    }
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editing || saving) return;
    if (!editing.title.trim()) {
      haptic.error();
      toast.error(t('Текст задачи не может быть пустым'));
      return;
    }
    setSaving(true);
    try {
      await patchTodo(editing.id, {
        title: editing.title,
        dueDate: editing.dueDate,
        priority: editing.priority,
      });
      setEditing(null);
      toast.success(t('Сохранено'));
    } catch (err) {
      toast.error(err.message || t('Не удалось сохранить'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(todo) {
    if (!(await confirmAction(t('Удалить «{title}»?', { title: todo.title })))) return;
    try {
      await callServerless('deleteTodo', { id: todo.id });
      haptic.success();
      setTodos((prev) => prev.filter((t) => t.id !== todo.id));
      setEditing(null);
    } catch (err) {
      toast.error(err.message || t('Не удалось удалить'));
    }
  }

  async function handleClearDone() {
    if (!(await confirmAction(t('Удалить выполненные задачи ({done})?', { done: stats.done })))) return;
    try {
      await callServerless('clearDoneTodos');
      haptic.success();
      setTodos((prev) => prev.filter((t) => !t.done));
    } catch (err) {
      toast.error(err.message || t('Не удалось очистить'));
    }
  }

  if (loading) {
    return (
      <div className="card">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton" style={{ height: 36, marginBottom: 10 }} />
        ))}
      </div>
    );
  }

  return (
    <>
      {/* Сводка */}
      <div className="card todo-summary">
        <div>
          <b className="num">{stats.open}</b>
          <span className="muted text-xs">{t('активных')}</span>
        </div>
        <div>
          <b className="num">{stats.today}</b>
          <span className="muted text-xs">{t('на сегодня')}</span>
        </div>
        <div className={stats.overdue ? 'text-danger' : ''}>
          <b className="num">{stats.overdue}</b>
          <span className={stats.overdue ? 'text-xs' : 'muted text-xs'}>{t('просрочено')}</span>
        </div>
      </div>

      {/* Добавление: текст или голос */}
      <div className="card stack-sm">
        <form className="todo-add" onSubmit={handleQuickAdd}>
          <input
            className="input"
            placeholder={t('Новая задача…')}
            value={title}
            maxLength={TODO_LIMITS.titleMax}
            enterKeyHint="done"
            onChange={(e) => setTitle(e.target.value)}
          />
          <button
            type="submit"
            className="icon-btn icon-btn-lg todo-add-btn"
            disabled={!title.trim() || adding}
            aria-label={t('Добавить задачу')}
          >
            {adding && !voiceResult ? <Spinner /> : <Plus size={20} />}
          </button>
        </form>
        <DueDatePicker value={dueDate} onChange={setDueDate} />
        <button
          type="button"
          className={`btn btn-secondary btn-block ${recording ? 'is-recording' : ''}`}
          disabled={voiceLoading}
          onClick={toggleVoice}
        >
          {voiceLoading ? <Spinner /> : recording ? <Square size={15} fill="currentColor" /> : <Mic size={17} />}
          <span className="num">
            {recording
              ? t('Стоп · {recSeconds} с', { recSeconds })
              : voiceLoading
                ? t('Разбираю… {aiSeconds} с', { aiSeconds })
                : t('Надиктовать задачи')}
          </span>
        </button>
        {!recording && !voiceLoading && (
          <div className="muted text-xs" style={{ textAlign: 'center' }}>
            {t('Например: «завтра купить молоко, в пятницу срочно оплатить интернет»')}
          </div>
        )}
      </div>

      {/* Список */}
      <div className="card">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={TODO_FILTERS.map((f) => ({
            id: f.id,
            label:
              f.id === 'open' && stats.open
                ? `${t(f.label)} · ${stats.open}`
                : f.id === 'done' && stats.done
                  ? `${t(f.label)} · ${stats.done}`
                  : t(f.label),
          }))}
        />

        <div className="todo-list">
          {visible.length === 0 ? (
            <EmptyState icon={ListTodo} title={filter === 'done' ? t('Пока ничего не выполнено') : t('Задач нет')}>
              {filter === 'today'
                ? t('На сегодня ничего не запланировано')
                : filter === 'open'
                  ? t('Добавьте задачу текстом или голосом')
                  : null}
            </EmptyState>
          ) : (
            visible.map((t) => (
              <TodoItem
                key={t.id}
                todo={t}
                today={today}
                onToggle={handleToggle}
                onOpen={(todo) => {
                  haptic.tap();
                  setEditing({ ...todo });
                }}
              />
            ))
          )}
        </div>

        {filter === 'done' && stats.done > 0 && (
          <button type="button" className="btn btn-danger-soft btn-sm btn-block" onClick={handleClearDone}>
            <Trash2 size={15} /> {t('Очистить выполненные')}
          </button>
        )}
      </div>

      {/* Подтверждение задач из голоса */}
      {voiceResult && (
        <Sheet
          title={t('Добавить задачи?')}
          onClose={() => setVoiceResult(null)}
          footer={
            <button
              type="button"
              className="btn btn-block"
              disabled={adding || !voiceResult.items.length}
              onClick={handleConfirmVoice}
            >
              {adding ? <Spinner /> : <Plus size={17} />}
              {t('Добавить')} {voiceResult.items.length}
            </button>
          }
        >
          <div className="stack-sm">
            {voiceResult.transcript && <div className="hint-box">«{voiceResult.transcript}»</div>}
            {voiceResult.items.map((it, idx) => (
              <div key={idx} className="tile todo-draft">
                <div className="row">
                  <input
                    className="input"
                    value={it.title}
                    maxLength={TODO_LIMITS.titleMax}
                    aria-label={t('Текст задачи')}
                    onChange={(e) =>
                      setVoiceResult((prev) => ({
                        ...prev,
                        items: prev.items.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={t('Убрать')}
                    onClick={() =>
                      setVoiceResult((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))
                    }
                  >
                    <X size={15} />
                  </button>
                </div>
                {(it.dueDate || it.priority !== 'normal') && (
                  <div className="todo-meta">
                    {it.priority === 'high' && (
                      <span className="todo-badge is-high">
                        <Flag size={11} /> {t('Важно')}
                      </span>
                    )}
                    {it.priority === 'low' && <span className="todo-badge">{t('Потом')}</span>}
                    {it.dueDate && (
                      <span className={`todo-due due-${dueStatus(it.dueDate, today)}`}>
                        <CalendarDays size={11} /> {dueLabel(it.dueDate, today)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Sheet>
      )}

      {/* Редактирование */}
      {editing && (
        <Sheet
          title={t('Задача')}
          onClose={() => setEditing(null)}
          headerExtra={
            <button
              type="button"
              className="icon-btn icon-btn-sm text-danger"
              aria-label={t('Удалить задачу')}
              onClick={() => handleDelete(editing)}
            >
              <Trash2 size={15} />
            </button>
          }
        >
          <form className="stack" onSubmit={handleSaveEdit} noValidate>
            <Field label={t('Текст')}>
              <textarea
                className="textarea"
                rows={2}
                maxLength={TODO_LIMITS.titleMax}
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              />
            </Field>
            <div>
              <div className="section-label">{t('Срок')}</div>
              <DueDatePicker value={editing.dueDate} onChange={(v) => setEditing({ ...editing, dueDate: v })} />
            </div>
            <div>
              <div className="section-label">{t('Приоритет')}</div>
              <Segmented
                value={editing.priority}
                onChange={(v) => setEditing({ ...editing, priority: v })}
                options={PRIORITIES.map((p) => ({ id: p.id, label: p.label }))}
              />
            </div>
            <button className="btn btn-block" type="submit" disabled={saving}>
              {saving ? <Spinner /> : null}
              {t('Сохранить')}
            </button>
          </form>
        </Sheet>
      )}
    </>
  );
}
