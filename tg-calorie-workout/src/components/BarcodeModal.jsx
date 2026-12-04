import React, { useEffect, useRef, useState } from 'react';
import Quagga from '@ericblade/quagga2';
import { Camera, Keyboard, X } from 'lucide-react';
import { lookupBarcode } from '../lib/openFoodFacts';

const READERS = ['ean_reader', 'ean_8_reader', 'upc_reader', 'upc_e_reader', 'code_128_reader'];

export default function BarcodeModal({ onSelectProduct, onClose }) {
  const [manualCode, setManualCode] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('Наведите камеру на штрихкод');
  const [error, setError] = useState('');
  const scannerRef = useRef(null);
  const seenCountsRef = useRef({});
  const lockedRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    seenCountsRef.current = {};
    lockedRef.current = false;

    if (!scannerRef.current) return;

    Quagga.init(
      {
        inputStream: {
          type: 'LiveStream',
          target: scannerRef.current,
          constraints: {
            facingMode: 'environment',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        locator: {
          patchSize: 'medium',
          halfSample: true,
        },
        numOfWorkers: 0,
        frequency: 10,
        decoder: {
          readers: READERS,
        },
        locate: true,
      },
      (err) => {
        if (!mounted) return;
        if (err) {
          setStatus('');
          setShowManual(true);
          setError('Камера недоступна — сфотографируйте штрихкод или введите цифры.');
          return;
        }
        Quagga.start();
      }
    );

    const handleDetected = (result) => {
      if (!mounted || lockedRef.current) return;
      const code = result?.codeResult?.code;
      if (!code || code.length < 8) return;

      const count = (seenCountsRef.current[code] || 0) + 1;
      seenCountsRef.current[code] = count;

      if (count >= 2) {
        lockedRef.current = true;
        setStatus(`Найден код: ${code}`);
        try {
          Quagga.stop();
        } catch {
          // ignore
        }
        handleLookup(code);
      }
    };

    Quagga.onDetected(handleDetected);

    return () => {
      mounted = false;
      Quagga.offDetected(handleDetected);
      try {
        Quagga.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  async function handleLookup(code) {
    setError('');
    setLoading(true);
    setStatus(`Ищем ${code}...`);
    try {
      const product = await lookupBarcode(code);
      onSelectProduct(product);
    } catch (err) {
      setError(err.message);
      setStatus('');
      lockedRef.current = false;
    } finally {
      setLoading(false);
    }
  }

  function handleScanPhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLoading(true);
    setStatus('Распознаём фото...');

    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || '');
      Quagga.decodeSingle(
        {
          src,
          numOfWorkers: 0,
          locate: true,
          inputStream: { size: 1200 },
          locator: { patchSize: 'medium', halfSample: false },
          decoder: { readers: READERS },
        },
        (result) => {
          const code = result?.codeResult?.code;
          if (code) {
            handleLookup(code);
          } else {
            setError('Штрихкод на фото не распознан. Попробуйте чётче или введите цифры.');
            setStatus('');
            setLoading(false);
          }
        }
      );
    };
    reader.onerror = () => {
      setError('Не удалось прочитать файл');
      setLoading(false);
    };
    reader.readAsDataURL(file);
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        background: '#000',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Full-screen live camera */}
      <div
        ref={scannerRef}
        className="quagga-viewport"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          overflow: 'hidden',
        }}
      />

      {/* Centered scan frame */}
      <div
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: '80%',
          maxWidth: 320,
          height: 150,
          border: '2px solid rgba(255,255,255,0.9)',
          borderRadius: 16,
          boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)',
          pointerEvents: 'none',
        }}
      />

      {/* Top bar */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px',
        }}
      >
        <div
          style={{
            background: 'rgba(0,0,0,0.65)',
            color: '#fff',
            padding: '6px 12px',
            borderRadius: 999,
            fontSize: 13,
          }}
        >
          {status || 'Сканер штрихкода'}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          style={{
            background: 'rgba(0,0,0,0.65)',
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.25)',
            width: 38,
            height: 38,
            borderRadius: '50%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={20} />
        </button>
      </div>

      {/* Bottom controls */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          marginTop: 'auto',
          padding: '16px 16px max(24px, env(safe-area-inset-bottom))',
          display: 'grid',
          gap: 10,
        }}
      >
        {error && (
          <div
            style={{
              background: 'rgba(220,38,38,0.9)',
              color: '#fff',
              padding: '8px 12px',
              borderRadius: 10,
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {showManual && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLookup(manualCode);
            }}
            className="row"
            style={{
              background: 'rgba(20,20,20,0.9)',
              padding: 10,
              borderRadius: 12,
            }}
          >
            <input
              className="input"
              inputMode="numeric"
              placeholder="Цифры штрихкода"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
            />
            <button className="btn" type="submit" disabled={loading || !manualCode.trim()}>
              {loading ? '...' : 'Найти'}
            </button>
          </form>
        )}

        <div className="row" style={{ gap: 8 }}>
          <label
            className="btn"
            style={{
              flex: 1,
              background: 'rgba(255,255,255,0.18)',
              color: '#fff',
              backdropFilter: 'blur(8px)',
              cursor: 'pointer',
            }}
          >
            <Camera size={16} /> По фото
            <input
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
              onChange={handleScanPhoto}
            />
          </label>
          <button
            type="button"
            className="btn"
            style={{
              flex: 1,
              background: 'rgba(255,255,255,0.18)',
              color: '#fff',
              backdropFilter: 'blur(8px)',
            }}
            onClick={() => setShowManual(!showManual)}
          >
            <Keyboard size={16} /> Ввести цифры
          </button>
        </div>
      </div>
    </div>
  );
}
