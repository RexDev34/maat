'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { doc, getDoc } from 'firebase/firestore';
import { buildQrUrl } from '@maat/client-qr';
import { db } from '@/lib/firebase';

interface BranchQrCardProps {
  businessId: string;
  businessName: string;
}

type State = { status: 'loading' } | { status: 'missing' } | { status: 'ready'; url: string; dataUrl: string };

/**
 * QR de la sucursal para imprimirlo y compartirlo. Al escanearlo en la app MAAT abre el perfil de la
 * sucursal; sin la app abre su tienda publica. El token lo genera el servidor al crear la sucursal.
 */
export default function BranchQrCard({ businessId, businessName }: BranchQrCardProps) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, `businesses/${businessId}/qr/current`));
        const token = snap.exists() ? String(snap.data().token || '') : '';
        if (!token) return !cancelled && setState({ status: 'missing' });
        const base = process.env.NEXT_PUBLIC_APP_URL || window.location.origin;
        const url = buildQrUrl(base, 'branch', token);
        const dataUrl = await QRCode.toDataURL(url, { errorCorrectionLevel: 'H', margin: 2, width: 640, color: { dark: '#000000', light: '#FFFFFF' } });
        if (!cancelled) setState({ status: 'ready', url, dataUrl });
      } catch {
        if (!cancelled) setState({ status: 'missing' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const fileName = `QR_${businessName.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'sucursal'}.png`;

  const download = () => {
    if (state.status !== 'ready') return;
    const a = document.createElement('a');
    a.href = state.dataUrl;
    a.download = fileName;
    a.click();
  };

  const print = () => {
    if (state.status !== 'ready') return;
    const w = window.open('', '_blank', 'width=520,height=700');
    if (!w) return setFeedback('Permite las ventanas emergentes para imprimir.');
    const safeName = businessName.replace(/[<>&"]/g, '');
    w.document.write(
      `<!doctype html><title>${safeName}</title><body style="font-family:sans-serif;text-align:center;margin:32px">` +
        `<h1 style="margin:0 0 4px">${safeName}</h1><p style="margin:0 0 16px;color:#555">Escanea con la app MAAT</p>` +
        `<img src="${state.dataUrl}" style="width:360px;height:360px" onload="window.print()"></body>`
    );
    w.document.close();
  };

  const share = async () => {
    if (state.status !== 'ready') return;
    try {
      if (navigator.share) {
        await navigator.share({ title: businessName, text: `Conoce ${businessName} en MAAT`, url: state.url });
      } else {
        await navigator.clipboard.writeText(state.url);
        setFeedback('Enlace copiado.');
      }
    } catch {
      /* el usuario cerró el menú de compartir */
    }
  };

  return (
    <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6" aria-labelledby="branch-qr-title">
      <h2 id="branch-qr-title" className="text-xl font-heading font-semibold text-foreground">QR de tu sucursal</h2>
      <p className="text-sm text-text-secondary mt-1 mb-5">
        Imprímelo o compártelo: al escanearlo con la app MAAT se abre el perfil de tu negocio.
      </p>

      {state.status === 'loading' && <p className="text-sm text-text-secondary">Cargando código…</p>}
      {state.status === 'missing' && (
        <p className="text-sm text-text-secondary">El código de esta sucursal aún no está disponible. Intenta de nuevo en unos minutos.</p>
      )}
      {state.status === 'ready' && (
        <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={state.dataUrl} alt={`Código QR de ${businessName}`} className="w-48 h-48 rounded-xl bg-white p-1 shrink-0" />
          <div className="flex flex-col gap-2 w-full sm:w-auto">
            <button type="button" onClick={download} className="h-11 px-5 rounded-xl bg-primary text-background font-semibold cursor-pointer">Descargar imagen</button>
            <button type="button" onClick={print} className="h-11 px-5 rounded-xl border border-white/10 text-foreground hover:bg-white/5 cursor-pointer">Imprimir</button>
            <button type="button" onClick={share} className="h-11 px-5 rounded-xl border border-white/10 text-foreground hover:bg-white/5 cursor-pointer">Compartir enlace</button>
            {feedback && <p className="text-xs text-text-secondary" role="status">{feedback}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
