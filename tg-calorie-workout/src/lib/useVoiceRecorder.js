import { useEffect, useRef, useState } from 'react';
import { MAX_RECORDING_MS, blobToBase64, recorderOptions } from './media';
import { haptic } from './tgUi';
import { toast } from './toast';

import { t } from '../i18n';
/**
 * Запись голоса с микрофона: toggle() начинает/останавливает запись,
 * по остановке вызывается onAudio({ audioBase64, mimeType }).
 * Через MAX_RECORDING_MS запись останавливается сама.
 */
export function useVoiceRecorder(onAudio) {
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const limitRef = useRef(null);
  const onAudioRef = useRef(onAudio);
  onAudioRef.current = onAudio;

  useEffect(
    () => () => {
      clearTimeout(limitRef.current);
      const rec = recorderRef.current;
      if (rec && rec.state === 'recording') {
        rec.onstop = null;
        rec.stop();
        rec.stream?.getTracks().forEach((t) => t.stop());
      }
    },
    []
  );

  async function toggle() {
    if (recording) {
      haptic.tap();
      clearTimeout(limitRef.current);
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let recorder;
      try {
        recorder = new MediaRecorder(stream, recorderOptions());
      } catch {
        recorder = new MediaRecorder(stream);
      }
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearTimeout(limitRef.current);
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 1000) {
          toast.error(t('Запись получилась пустой — говорите дольше и ближе к микрофону'));
          return;
        }
        const audioBase64 = await blobToBase64(blob);
        onAudioRef.current?.({ audioBase64, mimeType: blob.type || 'audio/webm' });
      };
      recorderRef.current = recorder;
      recorder.start();
      haptic.tap();
      setRecording(true);
      limitRef.current = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, MAX_RECORDING_MS);
    } catch {
      toast.error(t('Доступ к микрофону запрещён или недоступен'));
    }
  }

  return { recording, toggle };
}
