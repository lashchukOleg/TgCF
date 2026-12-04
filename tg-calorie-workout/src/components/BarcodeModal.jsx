import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, ScanBarcode, X } from 'lucide-react';
import { lookupBarcode } from '../lib/openFoodFacts';

const BARCODE_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export default function BarcodeModal({ onSelectProduct, onClose }) {
  const [manualCode, setManualCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('Наведите камеру на штрихкод...');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef(null);

  useEffect(() => {
    let active = true;
    const regionId = 'qr-reader-region';

    async function startCamera() {
      try {
        const html5QrCode = new Html5Qrcode(regionId, {
          formatsToSupport: BARCODE_FORMATS,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false,
        });
        scannerRef.current = html5QrCode;
        setScanning(true);

        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            qrbox: { width: 270, height: 110 },
            aspectRatio: 1.777,
            videoConstraints: {
              facingMode: 'environment',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          async (decodedText) => {
            if (!active) return;
            active = false;
            setStatus(`Найден код: ${decodedText}`);
            try {
              await html5QrCode.stop();
            } catch {
              // ignore stop error
            }
            handleLookup(decodedText);
          }
        );
      } catch {
        setScanning(false);
        setStatus('');
        setError('Живая камера недоступна — сфотографируйте штрихкод или введите цифры вручную.');
      }
    }

    startCamera();

    return () => {
      active = false;
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => {});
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
      if (scannerRef.current?.isScanning) {
        await scannerRef.current.stop().catch(() => {});
        setScanning(false);
      }

      // 1. Try native BarcodeDetector if available
      if ('BarcodeDetector' in window) {
        try {
          const detector = new window.BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
          });
          const bitmap = await createImageBitmap(file);
          const barcodes = await detector.detect(bitmap);
          if (barcodes?.length > 0 && barcodes[0].rawValue) {
            await handleLookup(barcodes[0].rawValue);
            return;
          }
        } catch {
          // fall back to html5-qrcode
        }
      }

      // 2. Fallback to html5-qrcode scanFile
      const fileScanner = new Html5Qrcode('qr-file-temp', {
        formatsToSupport: BARCODE_FORMATS,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false,
      });
      const decoded = await fileScanner.scanFile(file, false);
      await handleLookup(decoded);
    } catch {
      setError('Не удалось распознать штрихкод на фото. Попробуйте чётче или введите цифры вручную.');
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
        <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
          <X size={16} />
        </button>
      </div>

      <div
        id="qr-reader-region"
        style={{
          width: '100%',
          borderRadius: 10,
          overflow: 'hidden',
          marginBottom: 8,
          minHeight: scanning ? 180 : 0,
        }}
      />
      <div id="qr-file-temp" style={{ display: 'none' }} />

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
          placeholder="Цифры штрихкода (напр. 3017624010701)"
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
