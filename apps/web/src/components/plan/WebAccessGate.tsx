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
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-border bg-card p-8 text-center flex flex-col items-center gap-4">
      <h1 className="text-xl font-bold">Disponible desde Starter</h1>
      <p className="text-muted-foreground">
        El plan Free se usa desde la app móvil, que sigue funcionando: ventas, sin internet, fiado y tu catálogo.
        Para administrar tu negocio desde la web mejora a Starter.
      </p>
      <Link href="/admin/plan" className="rounded-lg bg-primary px-5 py-2.5 font-semibold text-primary-foreground">
        Mejorar plan
      </Link>
      {status.trial.canStart && (
        <Link href="/admin/plan?trial=1" className="text-sm underline">
          Probar Pro gratis 14 días
        </Link>
      )}
    </div>
  );
}
