"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { usePlan } from '@/context/PlanContext';

// Interruptor temporal: mientras la app movil no permita dar de alta catalogo y clientes, se puede dejar
// la web abierta para Free con NEXT_PUBLIC_FREE_WEB_ACCESS=true (los limites del plan siguen aplicando).
const FREE_WEB_ACCESS = process.env.NEXT_PUBLIC_FREE_WEB_ACCESS === 'true';

/**
 * Free es solo app movil: en web muestra "Disponible desde Starter" con boton para mejorar.
 * /admin/plan siempre se permite para que el dueno pueda mejorar o activar la prueba.
 */
export function WebAccessGate({ children }: { children: React.ReactNode }) {
  const { status, loading } = usePlan();
  const pathname = usePathname();
  if (FREE_WEB_ACCESS || loading || !status || status.limits.web || pathname?.startsWith('/admin/plan')) {
    return <>{children}</>;
  }
  return (
    <div className="mx-auto mt-12 flex max-w-lg flex-col items-center gap-5 rounded-3xl border border-white/[0.08] bg-[#111722] p-8 text-center shadow-[0_24px_60px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.05)]">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.8}
            d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
          />
        </svg>
      </div>
      <div className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-white">
          Panel web disponible desde Starter
        </h1>
        <p className="text-sm leading-relaxed text-slate-300">
          El plan Free opera desde la app móvil con ventas, modo sin internet, fiado y catálogo. Para administrar tu
          negocio desde la web mejora a Starter.
        </p>
      </div>
      <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:justify-center">
        <Link
          href="/admin/plan#planes"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-[#06120E] transition-colors hover:bg-[#2EFFCE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-[#111722]"
        >
          Mejorar a Starter
        </Link>
        {status.trial.canStart && (
          <Link
            href="/admin/plan#trial"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Probar Pro 14 días gratis
          </Link>
        )}
      </div>
    </div>
  );
}
