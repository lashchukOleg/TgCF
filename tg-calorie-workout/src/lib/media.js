import { t } from '../i18n';
// Подготовка фото и аудио к отправке в ИИ.

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error(t('Не удалось прочитать файл')));
    reader.readAsDataURL(blob);
  });
}

/** Размеры после уменьшения: длинная сторона не больше maxSide, пропорции сохраняются */
export function fitSize(width, height, maxSide) {
  const w = Math.max(1, Number(width) || 1);
  const h = Math.max(1, Number(height) || 1);
  const k = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

/**
 * Фото с камеры (3–8 МБ) → JPEG ~1024 px (обычно 100–250 КБ).
 * Для распознавания еды этого достаточно, а загрузка через мобильный интернет быстрее в десятки раз.
 * Если браузер не смог декодировать файл — отправляем как есть.
 */
export async function prepareImageForAi(file, { maxSide = 1024, quality = 0.8 } = {}) {
  try {
    const img = await loadImage(file);
    const { width, height } = fitSize(img.naturalWidth, img.naturalHeight, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('encode');
    return { base64: await blobToBase64(blob), mimeType: 'image/jpeg', bytes: blob.size };
  } catch {
    return { base64: await blobToBase64(file), mimeType: file.type || 'image/jpeg', bytes: file.size };
  }
}

/** Опции MediaRecorder: речь — это мало данных, 32 кбит/с хватает с запасом */
export function recorderOptions() {
  const MR = typeof window !== 'undefined' ? window.MediaRecorder : null;
  const candidates = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];
  const mimeType = candidates.find((t) => MR?.isTypeSupported?.(t));
  return { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 };
}

export const MAX_RECORDING_MS = 60000;
