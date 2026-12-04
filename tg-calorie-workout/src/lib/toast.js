import { useEffect, useState } from 'react';
import { haptic } from './tgUi';

// Мини-стор уведомлений без контекста: toast.success('...') из любого места.

let toasts = [];
let nextId = 0;
const listeners = new Set();

function emit() {
  listeners.forEach((fn) => fn(toasts));
}

export function dismissToast(id) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

function push(message, type, duration) {
  if (!message) return;
  const item = { id: ++nextId, message: String(message), type };
  toasts = [...toasts.slice(-2), item];
  emit();
  setTimeout(() => dismissToast(item.id), duration);
}

export const toast = {
  info(message) {
    push(message, 'info', 2400);
  },
  success(message) {
    haptic.success();
    push(message, 'success', 2200);
  },
  error(message) {
    haptic.error();
    push(message, 'error', 4500);
  },
};

export function useToasts() {
  const [list, setList] = useState(toasts);
  useEffect(() => {
    listeners.add(setList);
    return () => listeners.delete(setList);
  }, []);
  return list;
}
