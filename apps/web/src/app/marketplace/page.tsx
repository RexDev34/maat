"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  filterMarketplaceBusinesses,
  getAllMarketplaceBusinesses,
  getBusinessLiveOpenStatus,
  PublicBusiness,
} from "@/lib/marketplace";
import { LanguageToggle } from "@/components/layout/LanguageToggle";
import { ScrollIndicatorArea } from "@/components/ui/ScrollIndicatorArea";

const NICHES = [
  { id: "all", label: "Todos los Giros", icon: "🏢" },
  { id: "celulares", label: "Celulares y Reparación", icon: "📱" },
  { id: "bicicletas", label: "Bicicletas y Movilidad", icon: "🚲" },
  { id: "computo", label: "Laptops y Cómputo", icon: "💻" },
  { id: "estetica", label: "Estética y Barbería", icon: "✂️" },
  { id: "cafeteria", label: "Cafeterías y Alimentos", icon: "☕" },
];

export default function MarketplacePage() {
  const [allBusinesses, setAllBusinesses] = useState<PublicBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedNiche, setSelectedNiche] = useState("all");

  useEffect(() => {
    let active = true;
    getAllMarketplaceBusinesses()
      .then((data) => {
        if (active) setAllBusinesses(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const businesses = useMemo(
    () => filterMarketplaceBusinesses(allBusinesses, selectedNiche, searchQuery),
    [allBusinesses, selectedNiche, searchQuery]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans selection:bg-primary/30">
      {/* Top Navbar */}
      <header className="h-[64px] border-b border-white/10 bg-background/50 backdrop-blur-xl sticky top-0 z-40 px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2">
            <img src="/logo-full.png" alt="MAAT Logo" className="h-8 w-auto object-contain" />
          </Link>
          <nav className="hidden md:flex items-center gap-4 text-sm font-medium text-text-secondary">
            <Link href="/" className="hover:text-primary transition-colors">Inicio</Link>
            <Link href="/marketplace" className="text-primary font-semibold">Marketplace</Link>
            <Link href="/track/demo" className="hover:text-primary transition-colors">Rastrear Servicio</Link>
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <LanguageToggle variant="pill" />
          <Link
            href="/login"
            className="hidden sm:inline-flex text-xs sm:text-sm font-medium text-text-secondary hover:text-primary px-3 py-1.5 rounded-xl hover:bg-white/5 transition-all whitespace-nowrap"
          >
            Acceso Dueños
          </Link>
          <Link
            href="/register"
            className="neon-border bg-card/60 text-primary px-3 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold hover:bg-primary/10 transition-all whitespace-nowrap"
          >
            Registrar Negocio
          </Link>
        </div>
      </header>

      {/* Hero Section & Search Bar */}
      <section className="relative py-12 px-4 sm:px-8 border-b border-white/5 overflow-hidden bg-gradient-to-b from-primary/5 via-transparent to-transparent">
        <div className="max-w-5xl mx-auto text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full neon-border bg-background/60 text-xs font-semibold text-primary uppercase tracking-wider">
            <span>Explorador de Comercios Locales</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-heading font-bold tracking-tight">
            Descubre Comercios, Refacciones y Servicios en tu Zona
          </h1>
          <p className="text-text-secondary text-sm sm:text-base max-w-2xl mx-auto">
            Consulta disponibilidad de piezas en tiempo real con el Asistente IA de cada negocio, cotiza reparaciones y rastrea tus trabajos con garantía digital garantizada.
          </p>

          {/* Search Box */}
          <form onSubmit={handleSearchSubmit} className="max-w-2xl mx-auto pt-4 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <svg
                className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Busca por comercio, refacción (ej. pantalla A55) o servicio..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-input/40 border border-white/10 rounded-2xl pl-12 pr-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all placeholder:text-text-secondary/60"
              />
            </div>
            <button
              type="submit"
              className="w-full sm:w-auto bg-primary text-black font-semibold text-sm px-6 py-3 rounded-2xl hover:bg-primary/90 transition-all shrink-0 cursor-pointer shadow-lg shadow-primary/20"
            >
              Buscar
            </button>
          </form>

          {/* Niche Filter Chips with subtle horizontal scroll cue */}
          <ScrollIndicatorArea
            direction="horizontal"
            className="pt-4"
            contentClassName="flex items-center sm:justify-center gap-2 pb-2"
            fadeFromClass="from-[#0B0E14]/90"
          >
            {NICHES.map((niche) => {
              const active = selectedNiche === niche.id;
              return (
                <button
                  key={niche.id}
                  onClick={() => setSelectedNiche(niche.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? "bg-primary text-black font-semibold shadow-md shadow-primary/30"
                      : "bg-white/5 text-text-secondary hover:text-foreground hover:bg-white/10 border border-white/5"
                  }`}
                >
                  <span>{niche.icon}</span>
                  <span>{niche.label}</span>
                </button>
              );
            })}
          </ScrollIndicatorArea>
        </div>
      </section>

      {/* Business Cards Grid */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-8 py-10">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-heading font-semibold">
            {selectedNiche === "all" ? "Comercios Destacados" : NICHES.find((n) => n.id === selectedNiche)?.label}
          </h2>
          <span className="text-xs text-text-secondary">
            {businesses.length} {businesses.length === 1 ? "negocio encontrado" : "negocios encontrados"}
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="glass-panel rounded-3xl p-6 h-72 animate-pulse border border-white/5" />
            ))}
          </div>
        ) : businesses.length === 0 ? (
          <div className="text-center py-16 glass-panel rounded-3xl border border-white/5 p-8 max-w-md mx-auto">
            <span className="text-4xl mb-3 block">🔍</span>
            <h3 className="text-lg font-semibold mb-1">No se encontraron comercios</h3>
            <p className="text-text-secondary text-sm mb-4">
              Intenta con otra palabra clave o selecciona otro giro de negocio.
            </p>
            <button
              onClick={() => {
                setSelectedNiche("all");
                setSearchQuery("");
              }}
              className="text-xs font-medium text-primary hover:underline"
            >
              Restablecer filtros
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {businesses.map((b) => {
              const targetSlug = b.slug || b.id;
              const openStatus = getBusinessLiveOpenStatus(b);
              return (
                <motion.div
                  key={b.id}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="glass-panel rounded-3xl border border-white/10 hover:border-primary/40 transition-all duration-300 overflow-hidden flex flex-col group hover:-translate-y-1 shadow-lg"
                >
                  {/* Banner / Cover */}
                  <div className="h-32 w-full bg-slate-900 relative overflow-hidden">
                    {b.bannerUrl ? (
                      <img
                        src={b.bannerUrl}
                        alt={b.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-r from-primary/20 to-secondary/20 flex items-center justify-center text-4xl">
                        🏬
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
                    
                    {/* Dynamic Open/Closed Badge */}
                    <div
                      className={`absolute top-3 right-3 text-[10px] font-bold px-2.5 py-1 rounded-full backdrop-blur-md flex items-center gap-1.5 border ${
                        openStatus.isOpen
                          ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-400"
                          : "bg-rose-500/20 border-rose-500/40 text-rose-300"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          openStatus.isOpen ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                        }`}
                      />
                      {openStatus.isOpen
                        ? "Abierto Ahora"
                        : openStatus.isClosedDay
                        ? "Cerrado hoy"
                        : "Cerrado"}
                    </div>
                  </div>

                  {/* Body */}
                  <div className="p-5 flex-1 flex flex-col justify-between -mt-8 relative z-10">
                    <div className="space-y-3">
                      {/* Logo & Category */}
                      <div className="flex items-end justify-between">
                        <div className="w-16 h-16 rounded-2xl bg-card border-2 border-white/10 overflow-hidden shadow-md flex items-center justify-center shrink-0">
                          {b.logoUrl ? (
                            <img src={b.logoUrl} alt={b.name} className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-2xl font-bold text-primary">{b.name.charAt(0)}</span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-primary bg-primary/10 border border-primary/20 px-2.5 py-0.5 rounded-full">
                          {b.businessTypeName || "Comercio Local"}
                        </span>
                      </div>

                      {/* Name & Rating */}
                      <div>
                        <h3 className="text-lg font-heading font-bold text-foreground group-hover:text-primary transition-colors line-clamp-1">
                          {b.name}
                        </h3>
                        <div className="flex items-center gap-1.5 mt-1 text-xs text-text-secondary">
                          <span className="text-amber-400 font-bold">★ {b.ratingAverage || 5.0}</span>
                          <span>•</span>
                          <span>{b.reviewCount || 1} reseñas verificadas</span>
                        </div>
                      </div>

                      {/* Location & City */}
                      {b.location && (
                        <p className="text-xs text-text-secondary line-clamp-1 flex items-center gap-1">
                          <svg className="w-3.5 h-3.5 shrink-0 text-text-secondary/60" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                          <span>{b.location.address || `${b.location.city}, ${b.location.state}`}</span>
                        </p>
                      )}
                    </div>

                    {/* Action Button */}
                    <div className="pt-5 mt-4 border-t border-white/5 flex items-center gap-2">
                      <Link
                        href={`/store/${targetSlug}`}
                        className="w-full bg-white/5 hover:bg-primary hover:text-black text-foreground font-semibold text-xs py-2.5 px-4 rounded-xl text-center transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer border border-white/10 hover:border-transparent shadow-sm"
                      >
                        <span>Ver Tienda & Catálogo</span>
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                        </svg>
                      </Link>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
