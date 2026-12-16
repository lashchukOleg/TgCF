import React, { useEffect, useRef, useState } from 'react';
import Quagga from '@ericblade/quagga2';
import { Camera, Keyboard, X } from 'lucide-react';
import { lookupBarcode } from '../lib/openFoodFacts';
import { haptic, useBackButton } from '../lib/tgUi';
import { Spinner } from './ui';

import { t } from '../i18n';
const READERS = ['ean_reader', 'ean_8_reader', 'upc_reader', 'upc_e_reader', 'code_128_reader'];

export default function BarcodeModal({ onSelectProduct, onClose }) {
  const [manualCode, setManualCode] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(t('Наведите камеру на штрихкод'));
  const [error, setError] = useState('');
  const scannerRef = useRef(null);
  const seenCountsRef = useRef({});
  const lockedRef = useRef(false);

  useBackButton(onClose);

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
          setError(t('Камера недоступна — сфотографируйте штрихкод или введите цифры.'));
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
        haptic.success();
        setStatus(t('Найден код: {code}', { code }));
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
    setStatus(t('Ищем {code}...', { code }));
    try {
      const product = await lookupBarcode(code);
      onSelectProduct(product);
    } catch (err) {
      haptic.error();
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
    setStatus(t('Распознаём фото...'));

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
            setError(t('Штрихкод на фото не распознан. Попробуйте чётче или введите цифры.'));
            setStatus('');
            setLoading(false);
          }
        }
      );
    };
    reader.onerror = () => {
      setError(t('Не удалось прочитать файл'));
      setLoading(false);
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="scanner">
      {/* Камера на весь экран */}
      <div ref={scannerRef} className="quagga-viewport" />

      {/* Рамка с бегущей линией */}
      <div className="scanner-frame" />

      <div className="scanner-top">
        <div className="glass glass-pill">
          {loading && <Spinner />}
          {status || t('Сканер штрихкода')}
        </div>
        <button type="button" className="icon-btn glass-btn" onClick={onClose} aria-label={t('Закрыть')}>
          <X size={20} />
        </button>
      </div>

      <div className="scanner-bottom">
        {error && <div className="scanner-error">{error}</div>}

        {showManual && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLookup(manualCode);
            }}
            className="row glass"
            style={{ padding: 10, borderRadius: 'var(--radius)' }}
          >
            <input
              className="input num"
              inputMode="numeric"
              placeholder={t('Цифры штрихкода')}
              autoFocus
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
            />
            <button className="btn" type="submit" disabled={loading || !manualCode.trim()}>
              {loading ? <Spinner /> : t('Найти')}
            </button>
          </form>
        )}

        <div className="row" style={{ gap: 8 }}>
          <label className="btn glass-btn grow" style={{ cursor: 'pointer' }}>
            <Camera size={17} /> {t('По фото')}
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
            className="btn glass-btn grow"
            onClick={() => {
              haptic.tap();
              setShowManual(!showManual);
            }}
          >
            <Keyboard size={17} /> {t('Ввести цифры')}
          </button>
        </div>
      </div>
    </div>
  );
}
