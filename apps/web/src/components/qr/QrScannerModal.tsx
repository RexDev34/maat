'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { formatShortCode, normalizeShortCode, parseQrValue } from '@maat/client-qr';

export interface ScannedCode {
  token?: string;
  shortCode?: string;
}

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCode: (code: ScannedCode) => void;
  initialMode?: 'camera' | 'manual';
  title?: string;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue?: string }>>;
}
type BarcodeDetectorCtor = new (opts: { formats: string[] }) => BarcodeDetectorLike;

const SCAN_INTERVAL_MS = 150;
const MAX_FRAME_WIDTH = 640;

/**
 * Lector de QR de cliente con la camara del navegador (BarcodeDetector si existe; si no, jsQR) y,
 * como respaldo, captura manual del codigo corto. Si no hay camara o se niega el permiso, ofrece escribir el codigo.
 */
export function QrScannerModal(props: QrScannerModalProps) {
  // El cuerpo se monta solo al abrir: cada apertura empieza limpia y la camara se libera al cerrar.
  return props.isOpen ? <ScannerBody {...props} /> : null;
}

function ScannerBody({ isOpen, onClose, onCode, initialMode = 'camera', title = 'Escanear código de cliente' }: QrScannerModalProps) {
  const [mode, setMode] = useState<'camera' | 'manual'>(initialMode);
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const doneRef = useRef(false);
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    onCodeRef.current = onCode;
  });

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleRaw = useCallback((raw: string) => {
    const parsed = parseQrValue(raw, 'client');
    if (parsed?.kind === 'client') {
      if (doneRef.current) return;
      doneRef.current = true;
      onCodeRef.current({ token: parsed.token });
    } else {
      setNotice('Ese QR no es un código de cliente MAAT.');
    }
  }, []);

  useEffect(() => {
    if (!isOpen || mode !== 'camera') return;
    let cancelled = false;
    const videoEl = videoRef.current;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const fallbackToManual = (message: string) => {
      if (cancelled) return;
      setNotice(message);
      setMode('manual');
    };

    (async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        return fallbackToManual('Tu navegador no permite usar la cámara. Escribe el código.');
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (err) {
        const denied = (err as { name?: string })?.name === 'NotAllowedError';
        return fallbackToManual(
          denied ? 'No diste permiso para usar la cámara. Escribe el código.' : 'No encontramos una cámara. Escribe el código.'
        );
      }
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => {});

      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      let detector: BarcodeDetectorLike | null = null;
      try {
        detector = Detector ? new Detector({ formats: ['qr_code'] }) : null;
      } catch {
        detector = null;
      }

      const tick = async () => {
        if (cancelled || doneRef.current) return;
        const canvas = canvasRef.current;
        if (video.readyState >= 2 && canvas && video.videoWidth) {
          const scale = Math.min(1, MAX_FRAME_WIDTH / video.videoWidth);
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            try {
              let raw = '';
              if (detector) {
                raw = (await detector.detect(canvas))[0]?.rawValue ?? '';
              } else {
                const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                raw = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? '';
              }
              if (raw && !cancelled) handleRaw(raw);
            } catch {
              // un cuadro que no se pudo leer no detiene el escaneo
            }
          }
        }
        if (!cancelled && !doneRef.current) timer = setTimeout(tick, SCAN_INTERVAL_MS);
      };
      tick();
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      if (videoEl) videoEl.srcObject = null;
    };
  }, [isOpen, mode, handleRaw]);

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeShortCode(manual);
    if (!code) {
      setManualError('Código no válido');
      return;
    }
    setManualError('');
    onCode({ shortCode: code });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-card border border-white/10 rounded-3xl shadow-2xl overflow-hidden">
        <div className="p-5 border-b border-white/5 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground font-heading">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full cursor-pointer">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2" role="tablist">
            {(['camera', 'manual'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setNotice('');
                  setMode(m);
                }}
                className={`h-10 rounded-xl text-sm font-medium border cursor-pointer transition-all ${
                  mode === m ? 'border-primary bg-primary/10 text-primary' : 'border-white/10 text-text-secondary hover:border-white/30'
                }`}
              >
                {m === 'camera' ? 'Escanear' : 'Escribir código'}
              </button>
            ))}
          </div>

          {mode === 'camera' ? (
            <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-black border border-white/10">
              <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
              <canvas ref={canvasRef} className="hidden" />
              <div className="absolute inset-8 rounded-2xl border-2 border-primary/70 pointer-events-none" />
            </div>
          ) : (
            <form onSubmit={submitManual} className="space-y-3">
              <label className="block text-sm font-medium text-text-secondary" htmlFor="qr-short-code">
                Código del cliente (8 caracteres)
              </label>
              <input
                id="qr-short-code"
                autoFocus
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={manual}
                onChange={(e) => setManual(e.target.value.toUpperCase())}
                placeholder={formatShortCode('ABCD2345')}
                className="w-full bg-input/80 border border-white/10 rounded-xl px-4 py-3 text-lg tracking-widest text-center text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40"
              />
              {manualError && <p className="text-sm text-red-400" role="alert">{manualError}</p>}
              <button type="submit" className="w-full h-11 bg-primary text-background font-semibold rounded-xl cursor-pointer">
                Continuar
              </button>
            </form>
          )}

          {notice && (
            <p className="text-sm text-amber-300" role="status">
              {notice}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
