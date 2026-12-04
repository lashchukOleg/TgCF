import React, { useEffect, useRef, useState } from 'react';
import Quagga from '@ericblade/quagga2';
import { Camera, ScanBarcode, X } from 'lucide-react';
import { lookupBarcode } from '../lib/openFoodFacts';

const READERS = ['ean_reader', 'ean_8_reader', 'upc_reader', 'upc_e_reader', 'code_128_reader'];

export default function BarcodeModal({ onSelectProduct, onClose }) {
  const [manualCode, setManualCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('Наведите камеру на штрихкод...');
  const [error, setError] = useState('');
  const [cameraActive, setCameraActive] = useState(true);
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
          setCameraActive(false);
          setStatus('');
          setError('Камера недоступна — сфотографируйте штрихкод или введите цифры вручную.');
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

      // Require 2 matching reads to prevent false positives
      if (count >= 2) {
        lockedRef.current = true;
        setStatus(`Найден код: ${code}`);
        try {
          Quagga.stop();
        } catch {
          // ignore
        }
        setCameraActive(false);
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
    setStatus(`Ищем ${code} в Open Food Facts...`);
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
    setStatus('Распознаём штрихкод на фото...');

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
            setError('Штрихкод на фото не распознан. Попробуйте ближе/чётче или введите цифры.');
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
    <div className="card" style={{ position: 'relative' }}>
      <div className="row" style={{ marginBottom: 10 }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ScanBarcode size={18} /> Сканер штрихкода
        </strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
          <X size={16} />
        </button>
      </div>

      {cameraActive && (
        <div
          ref={scannerRef}
          className="quagga-viewport"
          style={{
            position: 'relative',
            width: '100%',
            height: 220,
            borderRadius: 10,
            overflow: 'hidden',
            marginBottom: 8,
            background: '#000',
          }}
        />
      )}

      {status && <div className="muted" style={{ marginBottom: 8 }}>{status}</div>}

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
