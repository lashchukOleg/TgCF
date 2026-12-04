import React, { useEffect, useRef, useState } from 'react';
import { BarcodeDetector } from 'barcode-detector/ponyfill';
import { Camera, ScanBarcode, X } from 'lucide-react';
import { lookupBarcode } from '../lib/openFoodFacts';

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'];

export default function BarcodeModal({ onSelectProduct, onClose }) {
  const [manualCode, setManualCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('Наведите камеру на штрихкод...');
  const [error, setError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const detectorRef = useRef(null);
  const foundRef = useRef(false);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }

  useEffect(() => {
    let cancelled = false;
    let timerId = null;

    async function initScanner() {
      try {
        detectorRef.current = new BarcodeDetector({ formats: FORMATS });
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }

        const scanLoop = async () => {
          if (cancelled || foundRef.current) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2 && detectorRef.current) {
            try {
              const results = await detectorRef.current.detect(video);
              if (results?.length > 0 && results[0].rawValue) {
                foundRef.current = true;
                const code = results[0].rawValue;
                stopCamera();
                await handleLookup(code);
                return;
              }
            } catch {
              // ignore transient frame decode error
            }
          }
          timerId = setTimeout(scanLoop, 180);
        };

        timerId = setTimeout(scanLoop, 250);
      } catch {
        setCameraReady(false);
        setStatus('');
        setError('Камера недоступна — сфотографируйте штрихкод или введите цифры вручную.');
      }
    }

    initScanner();

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      stopCamera();
    };
  }, []);

  async function handleLookup(code) {
    setError('');
    setLoading(true);
    setStatus(`Ищем ${code} в Open Food Facts...`);
    try {
      const product = await lookupBarcode(code);
      onSelectProduct(product);
    } catch (err) {
      foundRef.current = false;
      setError(err.message);
      setStatus('');
    } finally {
      setLoading(false);
    }
  }

  async function handleScanPhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLoading(true);
    setStatus('Распознаём штрихкод на фото...');

    try {
      const detector = detectorRef.current || new BarcodeDetector({ formats: FORMATS });
      const bitmap = await createImageBitmap(file);
      const results = await detector.detect(bitmap);
      if (results?.length > 0 && results[0].rawValue) {
        stopCamera();
        await handleLookup(results[0].rawValue);
        return;
      }
      setError('Штрихкод на фото не распознан. Попробуйте чётче или введите цифры ниже.');
      setStatus('');
      setLoading(false);
    } catch {
      setError('Ошибка чтения фото. Введите цифры штрихкода вручную.');
      setStatus('');
      setLoading(false);
    }
  }

  return (
    <div className="card" style={{ position: 'relative' }}>
      <div className="row" style={{ marginBottom: 10 }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ScanBarcode size={18} /> Сканер штрихкода
        </strong>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label="Закрыть"
        >
          <X size={16} />
        </button>
      </div>

      <div
        style={{
          position: 'relative',
          width: '100%',
          borderRadius: 10,
          overflow: 'hidden',
          marginBottom: 8,
          background: '#000',
          display: cameraReady ? 'block' : 'none',
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          style={{ width: '100%', maxHeight: 260, objectFit: 'cover', display: 'block' }}
        />
        <div
          style={{
            position: 'absolute',
            inset: '25% 10%',
            border: '2px solid rgba(255,255,255,0.85)',
            borderRadius: 10,
            pointerEvents: 'none',
          }}
        />
      </div>

      {status && (
        <div className="muted" style={{ marginBottom: 8 }}>
          {status}
        </div>
      )}

      <label
        className="btn btn-ghost"
        style={{ width: '100%', marginBottom: 10, cursor: 'pointer' }}
      >
        <Camera size={16} /> Сфотографировать штрихкод
        <input
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handleScanPhoto}
        />
      </label>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleLookup(manualCode);
        }}
        className="row"
      >
        <input
          className="input"
          inputMode="numeric"
          placeholder="Цифры штрихкода (напр. 5902409704167)"
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
        />
        <button className="btn" type="submit" disabled={loading || !manualCode.trim()}>
          {loading ? '...' : 'Найти'}
        </button>
      </form>

      {error && (
        <p className="muted" style={{ color: '#dc2626', marginTop: 8, marginBottom: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}
