"use client";

import { motion, AnimatePresence } from 'framer-motion';
import { useState } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { auth } from '@/lib/firebase';

export default function UpgradeModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleUpgradePro = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('No authentication token found');
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          priceId: process.env.NEXT_PUBLIC_STRIPE_PRO_PRICE_ID || 'price_dummy',
          businessId: user.currentBusinessId,
        }),
      });
      const { url, error } = await response.json();
      if (error) throw new Error(error);
      if (url) {
        window.location.href = url; // Redirect to Stripe Checkout
      }
    } catch (err: any) {
      console.error(err);
      alert(`Hubo un error al iniciar el pago: ${err.message || 'Error desconocido'}. Asegúrate de tener tus llaves de Stripe configuradas en .env.local`);
    } finally {
      setLoading(false);
    }
  };

  const handleContactSales = () => {
    window.location.href = "mailto:sales@maat.app?subject=Enterprise Plan Inquiry";
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="absolute inset-0 bg-background/80 backdrop-blur-sm"
        onClick={onClose}
      />

      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-4xl bg-card glass-panel border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="p-6 border-b border-white/5 flex items-center justify-between shrink-0">
          <h2 className="text-2xl font-semibold text-foreground font-heading">Planes y Precios</h2>
          <button onClick={onClose} className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-8 flex-1 overflow-y-auto custom-scrollbar">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* FREE PLAN */}
            <div className="border border-white/10 rounded-2xl p-6 bg-background/50 flex flex-col">
              <h3 className="text-xl font-bold text-foreground mb-2">Free</h3>
              <p className="text-text-secondary text-sm mb-6">Para empezar a probar la plataforma.</p>
              <ul className="space-y-3 mb-8 flex-1 text-sm text-text-secondary">
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> 1 Negocio</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> 20 Artículos, 5 Servicios</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> 1 Miembro de Staff</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> IA limitada (5 consultas/día)</li>
              </ul>
              <button disabled className="w-full py-3 rounded-xl bg-white/5 text-text-secondary font-medium cursor-not-allowed">
                Plan Actual
              </button>
            </div>

            {/* PRO PLAN */}
            <div className="border-2 border-primary rounded-2xl p-6 bg-primary/5 flex flex-col relative transform scale-105 shadow-xl shadow-primary/10">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-primary text-background px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                Recomendado
              </div>
              <h3 className="text-xl font-bold text-foreground mb-2">Pro</h3>
              <p className="text-text-secondary text-sm mb-6">Para negocios en crecimiento.</p>
              <ul className="space-y-3 mb-8 flex-1 text-sm text-foreground">
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> 5 Negocios</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> <b>Artículos & Servicios Ilimitados</b></li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> 25 Miembros de Staff</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> Exportaciones (PDF, Excel, CSV)</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> IA Ilimitada</li>
              </ul>
              <button 
                onClick={handleUpgradePro}
                disabled={loading}
                className="w-full py-3 rounded-xl bg-primary text-background font-bold hover:brightness-110 transition-all flex items-center justify-center gap-2"
              >
                {loading ? 'Procesando...' : 'Actualizar a Pro'}
              </button>
            </div>

            {/* ENTERPRISE PLAN */}
            <div className="border border-white/10 rounded-2xl p-6 bg-background/5 flex flex-col">
              <h3 className="text-xl font-bold text-foreground mb-2">Enterprise</h3>
              <p className="text-text-secondary text-sm mb-6">Para operaciones a gran escala.</p>
              <ul className="space-y-3 mb-8 flex-1 text-sm text-text-secondary">
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> <b>Todo Ilimitado</b></li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> Multiempresa & Multisucursal</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> Roles Personalizados</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> API & Integraciones Propias</li>
                <li className="flex items-center gap-2"><svg className="w-4 h-4 text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> Soporte Dedicado</li>
              </ul>
              <button onClick={handleContactSales} className="w-full py-3 rounded-xl border border-white/20 text-foreground font-medium hover:bg-white/5 transition-all">
                Contactar Ventas
              </button>
            </div>

          </div>
        </div>
      </motion.div>
    </div>
  );
}
