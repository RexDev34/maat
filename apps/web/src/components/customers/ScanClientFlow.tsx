'use client';

import { useImperativeHandle, useState, type Ref } from 'react';
import { QrScannerModal, type ScannedCode } from '@/components/qr/QrScannerModal';
import { clientQrApi, qrErrorMessage } from '@/lib/client-qr';
import type { PreviewClientByQrResponse } from '@maat/client-qr';

interface ScanClientFlowProps {
  businessId: string;
  /** Se llama con el cliente agregado/vinculado (o el que ya existia) para abrir su ficha. */
  onAdded: (customerId: string) => void | Promise<void>;
  /** El plan no permite mas clientes: la pagina muestra su aviso de limite. */
  onLimitReached: () => void;
  /** Permite abrir el escáner desde otro lugar (por ejemplo el ícono QR del modal "Nuevo cliente"). */
  scanRef?: Ref<ScanClientHandle>;
}

export interface ScanClientHandle {
  open: (mode?: 'camera' | 'manual') => void;
}

type Step = 'idle' | 'scan' | 'loading' | 'confirm' | 'adding' | 'error';

/** "Escanear QR" / "Escribir código" para agregar un cliente con cuenta MAAT. No reemplaza el alta manual. */
export default function ScanClientFlow({ businessId, onAdded, onLimitReached, scanRef }: ScanClientFlowProps) {
  const [step, setStep] = useState<Step>('idle');
  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [code, setCode] = useState<ScannedCode | null>(null);
  const [preview, setPreview] = useState<PreviewClientByQrResponse | null>(null);
  const [message, setMessage] = useState('');

  const open = (m: 'camera' | 'manual') => {
    setMode(m);
    setMessage('');
    setStep('scan');
  };
  const close = () => setStep('idle');
  useImperativeHandle(scanRef, () => ({ open: (m = 'camera') => open(m) }));

  const handleCode = async (scanned: ScannedCode) => {
    setCode(scanned);
    setStep('loading');
    try {
      setPreview(await clientQrApi.previewClientByQr({ businessId, ...scanned }));
      setStep('confirm');
    } catch (err) {
      setMessage(qrErrorMessage(err).message);
      setStep('error');
    }
  };

  const handleAdd = async () => {
    if (!code) return;
    setStep('adding');
    try {
      const res = await clientQrApi.addClientByQr({ businessId, ...code });
      close();
      await onAdded(res.customerId);
    } catch (err) {
      const { kind, message: msg } = qrErrorMessage(err);
      if (kind === 'limit') {
        close();
        onLimitReached();
        return;
      }
      setMessage(msg);
      setStep('error');
    }
  };

  const busy = step === 'loading' || step === 'adding';

  return (
    <>
      <div className="flex gap-2 w-full md:w-auto">
        <button
          type="button"
          onClick={() => open('camera')}
          className="flex-1 md:flex-none h-11 px-5 rounded-xl border border-primary/40 text-primary font-semibold hover:bg-primary/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V6a2 2 0 012-2h2M4 16v2a2 2 0 002 2h2m8-16h2a2 2 0 012 2v2m0 8v2a2 2 0 01-2 2h-2M8 12h8" />
          </svg>
          <span className="truncate">Escanear QR</span>
        </button>
        <button
          type="button"
          onClick={() => open('manual')}
          className="h-11 px-4 rounded-xl text-sm text-text-secondary hover:text-foreground hover:bg-white/5 border border-white/10 transition-all cursor-pointer"
        >
          Escribir código
        </button>
      </div>

      <QrScannerModal isOpen={step === 'scan'} onClose={close} onCode={handleCode} initialMode={mode} />

      {(step === 'loading' || step === 'confirm' || step === 'adding' || step === 'error') && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Agregar cliente con QR">
          <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={busy ? undefined : close} />
          <div className="relative w-full max-w-sm bg-card border border-white/10 rounded-3xl shadow-2xl p-6 text-center space-y-5">
            {step === 'loading' && <p className="text-text-secondary py-6">Buscando cliente…</p>}

            {step === 'error' && (
              <>
                <p className="text-red-400 font-medium" role="alert">{message}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={close} className="flex-1 h-11 rounded-xl border border-white/10 text-text-secondary cursor-pointer">Cerrar</button>
                  <button type="button" onClick={() => open(mode)} className="flex-1 h-11 rounded-xl bg-primary text-background font-semibold cursor-pointer">Intentar de nuevo</button>
                </div>
              </>
            )}

            {(step === 'confirm' || step === 'adding') && preview && (
              <>
                {preview.photoURL ? (
                  <img src={preview.photoURL} alt="" referrerPolicy="no-referrer" className="w-20 h-20 rounded-full object-cover mx-auto border border-white/10" />
                ) : (
                  <div className="w-20 h-20 rounded-full mx-auto bg-primary/15 text-primary text-3xl font-semibold flex items-center justify-center">
                    {preview.displayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-xl font-semibold text-foreground">{preview.displayName}</p>
                  {preview.phoneMasked && <p className="text-text-secondary mt-1">{preview.phoneMasked}</p>}
                </div>

                {preview.alreadyClient ? (
                  <>
                    <p className="text-sm text-primary">Ya es cliente de tu negocio.</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={close} className="flex-1 h-11 rounded-xl border border-white/10 text-text-secondary cursor-pointer">Cerrar</button>
                      <button
                        type="button"
                        onClick={async () => {
                          close();
                          if (preview.customerId) await onAdded(preview.customerId);
                        }}
                        className="flex-1 h-11 rounded-xl bg-primary text-background font-semibold cursor-pointer"
                      >
                        Abrir ficha
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-text-secondary">¿Agregar a esta persona como cliente?</p>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={close} className="flex-1 h-11 rounded-xl border border-white/10 text-text-secondary cursor-pointer disabled:opacity-50">Cancelar</button>
                      <button type="button" disabled={busy} onClick={handleAdd} className="flex-1 h-11 rounded-xl bg-primary text-background font-semibold cursor-pointer disabled:opacity-60">
                        {step === 'adding' ? 'Agregando…' : 'Agregar cliente'}
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
