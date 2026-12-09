'use client';

import { useRef, useState } from 'react';
import { QrScannerModal, type ScannedCode } from '@/components/qr/QrScannerModal';
import { clientQrApi, qrErrorMessage } from '@/lib/client-qr';

/** Si la validacion tarda mas, la venta sigue y el token viaja con la venta para resolverse al sincronizar. */
const VALIDATION_TIMEOUT_MS = 4000;

interface ScanCustomerControlProps {
  businessId: string;
  /** El cliente quedo agregado o vinculado: hay que seleccionarlo en el selector de la venta. */
  onCustomer: (customerId: string, customerName: string) => void;
  /** Sin validar todavia: el servidor lo resuelve al guardar la venta. `undefined` lo limpia. */
  onPendingToken: (token: string | undefined) => void;
  pending: boolean;
}

const TIMED_OUT = Symbol('timeout');

/**
 * "Escanear cliente" junto al selector de cliente de la venta. Nunca bloquea el cobro: un codigo invalido,
 * sin internet, lento o con el limite de clientes lleno solo muestra un aviso y la venta continua.
 */
export default function ScanCustomerControl({ businessId, onCustomer, onPendingToken, pending }: ScanCustomerControlProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [notice, setNotice] = useState('');
  const [tone, setTone] = useState<'info' | 'warn'>('info');
  const [checking, setChecking] = useState(false);
  const runRef = useRef(0);

  const say = (text: string, t: 'info' | 'warn' = 'warn') => {
    setNotice(text);
    setTone(t);
  };

  const launch = (m: 'camera' | 'manual') => {
    setMode(m);
    setOpen(true);
  };

  const handleCode = async (code: ScannedCode) => {
    setOpen(false);
    const run = ++runRef.current;
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;

    const keepPending = (reason: string) => {
      if (code.token) {
        onPendingToken(code.token);
        say(`${reason} El cliente se vinculará al guardar la venta.`, 'info');
      } else {
        say(`${reason} Escribe el código de nuevo cuando haya conexión; la venta puede continuar sin cliente.`);
      }
    };

    if (offline) return keepPending('Sin conexión.');

    setChecking(true);
    say('Validando cliente…', 'info');
    try {
      const result = await Promise.race([
        clientQrApi.addClientByQr({ businessId, ...code }),
        new Promise<typeof TIMED_OUT>((resolve) => setTimeout(() => resolve(TIMED_OUT), VALIDATION_TIMEOUT_MS)),
      ]);
      if (run !== runRef.current) return;
      if (result === TIMED_OUT) return keepPending('La validación tarda.');
      onPendingToken(undefined);
      onCustomer(result.customerId, result.customerName);
      say(`Cliente: ${result.customerName}`, 'info');
    } catch (err) {
      if (run !== runRef.current) return;
      const { kind, message } = qrErrorMessage(err);
      if (kind === 'offline') return keepPending('Sin conexión.');
      if (kind === 'limit') return say('Llegaste al límite de clientes de tu plan: la venta continúa sin cliente.');
      say(kind === 'invalid' ? `${message}. La venta puede continuar.` : `${message} La venta puede continuar.`);
    } finally {
      if (run === runRef.current) setChecking(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => launch('camera')}
          disabled={checking}
          className="flex-1 h-10 rounded-xl border border-primary/40 text-primary text-sm font-medium hover:bg-primary/10 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V6a2 2 0 012-2h2M4 16v2a2 2 0 002 2h2m8-16h2a2 2 0 012 2v2m0 8v2a2 2 0 01-2 2h-2M8 12h8" />
          </svg>
          Escanear cliente
        </button>
        <button
          type="button"
          onClick={() => launch('manual')}
          disabled={checking}
          className="h-10 px-3 rounded-xl border border-white/10 text-sm text-text-secondary hover:text-foreground hover:bg-white/5 transition-all cursor-pointer disabled:opacity-60"
        >
          Escribir código
        </button>
      </div>
      {(notice || pending) && (
        <p className={`text-xs ${tone === 'warn' ? 'text-amber-300' : 'text-text-secondary'}`} role="status">
          {notice || 'Cliente por vincular al guardar la venta.'}
        </p>
      )}
      <QrScannerModal isOpen={open} onClose={() => setOpen(false)} onCode={handleCode} initialMode={mode} title="Escanear cliente" />
    </div>
  );
}
