"use client";

import Link from 'next/link';
import { getLegalPolicySections, CURRENT_LEGAL_VERSION, CURRENT_LEGAL_DATE } from '@maat/core';

export default function TermsAndPoliciesPage() {
  const sections = getLegalPolicySections();

  return (
    <div className="min-h-screen bg-[#07090E] text-foreground p-4 sm:p-8 flex flex-col items-center">
      <div className="w-full max-w-4xl space-y-8 py-6">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <Link href="/" className="text-xl font-heading font-black tracking-tight text-primary">
            MAAT
          </Link>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-primary/20 text-primary border border-primary/30">
              v{CURRENT_LEGAL_VERSION}
            </span>
            <span className="text-xs text-text-secondary">Última revisión: {CURRENT_LEGAL_DATE}</span>
          </div>
        </div>

        {/* Title & Introduction */}
        <div className="space-y-3">
          <h1 className="text-3xl md:text-4xl font-heading font-extrabold text-white">
            Términos y Condiciones Generales, Garantía y Políticas de Servicio
          </h1>
          <p className="text-sm md:text-base text-text-secondary leading-relaxed">
            El presente instrumento contractual establece las bases jurídicas, derechos, obligaciones y cláusulas
            aplicables a la adquisición de productos comerciales, contratación de servicios técnicos de reparación y
            resguardo de equipos dentro del ecosistema MAAT.
          </p>
        </div>

        {/* Key Abandonment Alert Box */}
        <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
            <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            Cláusula Esencial de Retención y Abandono a 30 Días
          </div>
          <p className="text-xs text-amber-200/90 leading-relaxed">
            Todo equipo notificado como <strong>LISTO</strong> cuenta con un plazo improrrogable de <strong>30 días naturales</strong> para ser recogido
            y liquidado. Vencido dicho plazo, el cliente consiente expresamente que el equipo causa abandono legal y autoriza al establecimiento
            a enajenarlo o destinarlo para recuperación de refacciones y costos de almacenaje.
          </p>
        </div>

        {/* Sections */}
        <div className="space-y-6">
          {sections.map((section) => (
            <div
              key={section.id}
              id={section.id}
              className={`p-6 rounded-3xl border ${
                section.id === 'abandonment-clause'
                  ? 'bg-amber-500/[0.03] border-amber-500/30 shadow-lg shadow-amber-500/5'
                  : 'bg-white/[0.02] border-white/10'
              } space-y-4`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-heading font-bold text-white">{section.title}</h2>
                  <p className="text-xs text-text-secondary mt-1">{section.shortDescription}</p>
                </div>
              </div>

              <div className="space-y-3 text-sm text-foreground/80 leading-relaxed">
                {section.content.map((p, idx) => (
                  <p key={idx} className="p-3 rounded-xl bg-black/20 border border-white/5">
                    {p}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="pt-8 border-t border-white/10 text-center text-xs text-text-secondary space-y-2">
          <p>© {new Date().getFullYear()} MAAT. Todos los derechos reservados.</p>
          <div className="flex justify-center gap-4">
            <Link href="/privacy" className="hover:text-primary transition">
              Aviso de Privacidad
            </Link>
            <Link href="/" className="hover:text-primary transition">
              Volver al inicio
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
