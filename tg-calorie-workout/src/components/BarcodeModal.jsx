import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, ScanBarcode } from 'lucide-react';
import { lookupBarcode } from '../lib/openFoodFacts';

export default function BarcodeModal({ onSelectProduct, onClose }) {
  const [manualCode, setManualCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef(null);

  useEffect(() => {
    let active = true;
    const regionId = 'qr-reader-region';

    async function startCamera() {
      try {
        const html5QrCode = new Html5Qrcode(regionId);
        scannerRef.current = html5QrCode;
        setScanning(true);
        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 140 } },
          async (decodedText) => {
            if (!active) return;
            active = false;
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
        setError('Камера недоступна — введите штрихкод вручную ниже.');
      }
    }

    startCamera();

    return () => {
      active = false;
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  async function handleLookup(code) {
    setError('');
    setLoading(true);
    try {
      const product = await lookupBarcode(code);
      onSelectProduct(product);
    } catch (err) {
      setError(err.message);
    } finally {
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
          marginBottom: 10,
          minHeight: scanning ? 180 : 0,
        }}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleLookup(manualCode);
        }}
        className="row"
      >
        <input
          className="input"
          placeholder="Например: 3017624010701"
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
