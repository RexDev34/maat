"use client";

import Link from 'next/link';
import { getLegalPolicySections, CURRENT_LEGAL_VERSION, CURRENT_LEGAL_DATE } from '@maat/core';

export default function PrivacyPolicyPage() {
  const sections = getLegalPolicySections();
  const privacySection = sections.find((s) => s.id === 'privacy-data-policy') || sections[5];

  return (
    <div className="min-h-screen bg-[#07090E] text-foreground p-4 sm:p-8 flex flex-col items-center">
      <div className="w-full max-w-3xl space-y-8 py-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <Link href="/" className="text-xl font-heading font-black tracking-tight text-primary">
            MAAT
          </Link>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-primary/20 text-primary border border-primary/30">
              v{CURRENT_LEGAL_VERSION}
            </span>
            <span className="text-xs text-text-secondary">{CURRENT_LEGAL_DATE}</span>
          </div>
        </div>

        <div className="space-y-3">
          <h1 className="text-3xl md:text-4xl font-heading font-extrabold text-white">
            Aviso de Privacidad y Tratamiento de Datos Personales
          </h1>
          <p className="text-sm md:text-base text-text-secondary leading-relaxed">
            En cumplimiento con las disposiciones internacionales y nacionales de protección de datos personales,
            este documento informa a los titulares sobre la forma en que se recaban, protegen y tratan sus datos personales.
          </p>
        </div>

        <div className="p-6 rounded-3xl bg-white/[0.02] border border-white/10 space-y-4">
          <h2 className="text-xl font-heading font-bold text-white">{privacySection.title}</h2>
          <div className="space-y-3 text-sm text-foreground/80 leading-relaxed">
            {privacySection.content.map((p, idx) => (
              <p key={idx} className="p-3.5 rounded-xl bg-black/20 border border-white/5">
                {p}
              </p>
            ))}
          </div>
        </div>

        <div className="pt-8 border-t border-white/10 text-center text-xs text-text-secondary space-y-2">
          <p>© {new Date().getFullYear()} MAAT. Todos los derechos reservados.</p>
          <div className="flex justify-center gap-4">
            <Link href="/terms" className="hover:text-primary transition">
              Términos de Servicio y Garantía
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
