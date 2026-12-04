import { useEffect, useRef } from 'react';

// Нативные UX-примитивы Telegram Mini Apps с безопасным fallback для браузера.

function tg() {
  return typeof window !== 'undefined' ? window.Telegram?.WebApp : null;
}

function supports(version) {
  const app = tg();
  return Boolean(app?.isVersionAtLeast?.(version));
}

function hf() {
  return supports('6.1') ? tg()?.HapticFeedback : null;
}

export const haptic = {
  /** Лёгкий тап — нажатие обычных кнопок */
  tap() {
    try {
      hf()?.impactOccurred('light');
    } catch {
      /* ignore */
    }
  },
  /** Переключение выбора — табы, чипы, дни */
  select() {
    try {
      hf()?.selectionChanged();
    } catch {
      /* ignore */
    }
  },
  success() {
    try {
      hf()?.notificationOccurred('success');
    } catch {
      /* ignore */
    }
  },
  error() {
    try {
      hf()?.notificationOccurred('error');
    } catch {
      /* ignore */
    }
  },
  warning() {
    try {
      hf()?.notificationOccurred('warning');
    } catch {
      /* ignore */
    }
  },
};

/** Нативный диалог подтверждения Telegram (или window.confirm в браузере). */
export function confirmAction(message) {
  const app = tg();
  if (app?.showConfirm && supports('6.2')) {
    return new Promise((resolve) => {
      try {
        app.showConfirm(message, (ok) => resolve(Boolean(ok)));
      } catch {
        resolve(window.confirm(message));
      }
    });
  }
  return Promise.resolve(window.confirm(message));
}

/**
 * Показывает системную кнопку «Назад» Telegram, пока компонент смонтирован,
 * и вызывает onBack при нажатии. Esc в браузере делает то же самое.
 */
export function useBackButton(onBack) {
  const handlerRef = useRef(onBack);
  handlerRef.current = onBack;

  useEffect(() => {
    const handler = () => handlerRef.current?.();
    const back = supports('6.1') ? tg()?.BackButton : null;
    back?.onClick(handler);
    back?.show();

    const onKey = (e) => {
      if (e.key === 'Escape') handler();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      back?.offClick(handler);
      back?.hide();
      window.removeEventListener('keydown', onKey);
    };
  }, []);
}
