"use client";

import { MadeWithMaat } from '@/components/plan/MadeWithMaat';
import { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  getPublicStorefrontBundle,
  getPublicServices,
  getPublicReviews,
  getBusinessLiveOpenStatus,
  PublicBusiness,
  PublicProduct,
  PublicService,
  PublicReview,
} from "@/lib/marketplace";
import { PublicChatWidget } from "@/components/chat/PublicChatWidget";
import { LanguageToggle } from "@/components/layout/LanguageToggle";
import { ScrollIndicatorArea } from "@/components/ui/ScrollIndicatorArea";

export default function StorefrontPage() {
  const params = useParams();
  const slug = typeof params?.slug === "string" ? params.slug : "";

  const [business, setBusiness] = useState<PublicBusiness | null>(null);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [services, setServices] = useState<PublicService[]>([]);
  const [reviews, setReviews] = useState<PublicReview[]>([]);
  const [servicesLoaded, setServicesLoaded] = useState(false);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [loadingServices, setLoadingServices] = useState(false);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"products" | "services" | "reviews">("products");
  const [productSearch, setProductSearch] = useState("");

  useEffect(() => {
    if (!slug) return;
    let active = true;

    const loadInitial = async () => {
      setLoading(true);
      setServices([]);
      setReviews([]);
      setServicesLoaded(false);
      setReviewsLoaded(false);
      const bundle = await getPublicStorefrontBundle(slug);
      if (!active) return;

      if (bundle) {
        setBusiness(bundle.profile);
        setProducts(bundle.products);
        if (bundle.services.length > 0) {
          setServices(bundle.services);
          setServicesLoaded(true);
        }
        if (bundle.reviews.length > 0) {
          setReviews(bundle.reviews);
          setReviewsLoaded(true);
        }
      } else {
        setBusiness(null);
      }
      if (active) setLoading(false);
    };

    loadInitial();
    return () => {
      active = false;
    };
  }, [slug]);

  // Lazy-load secondary tabs only when opened
  useEffect(() => {
    if (!business?.id) return;
    let active = true;

    if (activeTab === "services" && !servicesLoaded && !loadingServices) {
      setLoadingServices(true);
      getPublicServices(business.id)
        .then((servs) => {
          if (active) {
            setServices(servs);
            setServicesLoaded(true);
          }
        })
        .finally(() => {
          if (active) setLoadingServices(false);
        });
    } else if (activeTab === "reviews" && !reviewsLoaded && !loadingReviews) {
      setLoadingReviews(true);
      getPublicReviews(business.id)
        .then((revs) => {
          if (active) {
            setReviews(revs);
            setReviewsLoaded(true);
          }
        })
        .finally(() => {
          if (active) setLoadingReviews(false);
        });
    }

    return () => {
      active = false;
    };
  }, [activeTab, business?.id, servicesLoaded, reviewsLoaded, loadingServices, loadingReviews]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-text-secondary">Cargando tienda...</p>
        </div>
      </div>
    );
  }

  if (!business) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6 text-center">
        <span className="text-5xl mb-4 block">🏬</span>
        <h1 className="text-2xl font-bold font-heading mb-2">Comercio no encontrado</h1>
        <p className="text-text-secondary text-sm max-w-md mb-6">
          El negocio o tienda que estás buscando no existe o ya no se encuentra público en la plataforma.
        </p>
        <Link
          href="/marketplace"
          className="bg-primary text-black font-semibold text-sm px-6 py-2.5 rounded-full hover:bg-primary/90 transition-all"
        >
          Volver al Marketplace
        </Link>
      </div>
    );
  }

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
    p.category?.toLowerCase().includes(productSearch.toLowerCase()) ||
    p.sku?.toLowerCase().includes(productSearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans selection:bg-primary/30 relative">
      {/* Top Header */}
      <header className="h-[64px] border-b border-white/10 bg-background/50 backdrop-blur-xl sticky top-0 z-40 px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link href="/marketplace" className="text-xs font-medium text-text-secondary hover:text-primary transition-colors flex items-center gap-1.5">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            <span>Marketplace</span>
          </Link>
          <span className="text-white/20">/</span>
          <span className="text-xs font-semibold text-foreground line-clamp-1">{business.name}</span>
        </div>

        <div className="flex items-center gap-3">
          <LanguageToggle variant="pill" />
          <Link
            href="/track/demo"
            className="text-xs font-medium text-primary hover:underline hidden sm:block"
          >
            Rastrear mi Orden
          </Link>
        </div>
      </header>

      {/* Hero Banner & Business Info */}
      <div className="relative">
        <div className="h-48 sm:h-64 w-full bg-slate-900 relative overflow-hidden">
          {business.bannerUrl ? (
            <img src={business.bannerUrl} alt={business.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full bg-gradient-to-r from-primary/15 via-slate-900 to-secondary/15" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
        </div>

        {/* Business Header Card */}
        <div className="max-w-6xl mx-auto px-4 sm:px-8 -mt-20 relative z-10">
          <div className="glass-panel rounded-3xl border border-white/10 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-2xl backdrop-blur-2xl">
            <div className="flex items-center gap-5">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-card border-2 border-white/15 overflow-hidden shadow-xl flex items-center justify-center shrink-0">
                {business.logoUrl ? (
                  <img src={business.logoUrl} alt={business.name} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-3xl font-bold text-primary">{business.name.charAt(0)}</span>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-3xl font-heading font-bold text-foreground">
                    {business.name}
                  </h1>
                  <span className="text-[11px] font-semibold text-primary bg-primary/10 border border-primary/20 px-2.5 py-0.5 rounded-full">
                    {business.businessTypeName || "Taller Especializado"}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs text-text-secondary flex-wrap">
                  <div className="flex items-center gap-1 text-amber-400 font-bold">
                    <span>★ {business.ratingAverage || 5.0}</span>
                    <span className="text-text-secondary font-normal">({business.reviewCount || 1} reseñas)</span>
                  </div>
                  <span>•</span>
                  {(() => {
                    const openStatus = getBusinessLiveOpenStatus(business);
                    return (
                      <div
                        className={`flex items-center gap-1 font-medium ${
                          openStatus.isOpen ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            openStatus.isOpen ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                          }`}
                        />
                        <span>
                          {openStatus.isOpen
                            ? openStatus.todayClose
                              ? `Abierto Ahora (cierra ${openStatus.todayClose})`
                              : "Abierto Ahora"
                            : openStatus.isClosedDay
                            ? "Cerrado hoy"
                            : openStatus.todayOpen && openStatus.todayClose
                            ? `Cerrado (hoy ${openStatus.todayOpen}-${openStatus.todayClose})`
                            : "Cerrado"}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                {business.location && (
                  <p className="text-xs text-text-secondary flex items-center gap-1 pt-0.5">
                    <svg className="w-3.5 h-3.5 text-text-secondary/70 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    </svg>
                    <span>{business.location.address || `${business.location.city}, ${business.location.state}`}</span>
                  </p>
                )}

                {(() => {
                  const schedule = getBusinessLiveOpenStatus(business).summary || business.businessHours;
                  if (!schedule) return null;
                  return (
                    <p className="text-[11px] text-text-secondary/90 pt-0.5">
                      {schedule}
                    </p>
                  );
                })()}
              </div>
            </div>

            {/* Quick Contact Buttons */}
            <div className="flex items-center gap-2.5 w-full sm:w-auto pt-2 sm:pt-0">
              {business.contact?.whatsapp && (
                <a
                  href={`https://wa.me/${business.contact.whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 sm:flex-initial bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 font-semibold text-xs py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2"
                >
                  <span>WhatsApp</span>
                </a>
              )}
              {business.contact?.phones?.[0] && (
                <a
                  href={`tel:${business.contact.phones[0]}`}
                  className="flex-1 sm:flex-initial bg-white/5 hover:bg-white/10 text-foreground border border-white/10 font-semibold text-xs py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2"
                >
                  <span>Llamar</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content & Tabs */}
      <main className="max-w-6xl mx-auto w-full px-4 sm:px-8 py-8 flex-1">
        {/* Navigation Tabs with subtle horizontal scroll cue */}
        <ScrollIndicatorArea
          direction="horizontal"
          className="border-b border-white/10 mb-8"
          contentClassName="flex items-center gap-2 pb-4"
          fadeFromClass="from-[#0B0E14]/90"
        >
          <button
            onClick={() => setActiveTab("products")}
            className={`px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "products"
                ? "bg-primary text-black shadow-md shadow-primary/20"
                : "text-text-secondary hover:text-foreground hover:bg-white/5"
            }`}
          >
            Refacciones & Productos ({products.length})
          </button>
          <button
            onClick={() => setActiveTab("services")}
            className={`px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "services"
                ? "bg-primary text-black shadow-md shadow-primary/20"
                : "text-text-secondary hover:text-foreground hover:bg-white/5"
            }`}
          >
            Servicios de Taller{servicesLoaded ? ` (${services.length})` : ""}
          </button>
          <button
            onClick={() => setActiveTab("reviews")}
            className={`px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "reviews"
                ? "bg-primary text-black shadow-md shadow-primary/20"
                : "text-text-secondary hover:text-foreground hover:bg-white/5"
            }`}
          >
            Reseñas & Opiniones ({reviewsLoaded ? reviews.length : (business.reviewCount || 0)})
          </button>
        </ScrollIndicatorArea>

        {/* Tab 1: Products */}
        {activeTab === "products" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <p className="text-xs text-text-secondary">
                Disponibilidad física en mostrador para instalación o venta directa.
              </p>
              <div className="w-full sm:w-72 relative">
                <input
                  type="text"
                  placeholder="Buscar en el catálogo..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  className="w-full bg-input/40 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="text-center py-12 glass-panel rounded-2xl p-6 border border-white/5">
                <p className="text-sm text-text-secondary">No se encontraron productos con ese término.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredProducts.map((p) => (
                  <div
                    key={p.id}
                    className="glass-panel rounded-2xl border border-white/5 hover:border-white/15 p-4 flex flex-col justify-between transition-all group"
                  >
                    <div className="space-y-3">
                      <div className="h-36 w-full rounded-xl bg-card overflow-hidden relative">
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-3xl">📦</div>
                        )}
                        <span className={`absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-md ${
                          (p.stock ?? 0) > 0 || p.available ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "bg-red-500/20 text-red-400 border border-red-500/30"
                        }`}>
                          {(p.stock ?? 0) > 0 ? `${p.stock} en stock` : p.available ? "Disponible" : "Agotado"}
                        </span>
                      </div>

                      <div>
                        {p.category && (
                          <span className="text-[10px] font-semibold text-text-secondary uppercase tracking-wider block mb-0.5">
                            {p.category}
                          </span>
                        )}
                        <h4 className="font-heading font-semibold text-sm text-foreground line-clamp-2">
                          {p.name}
                        </h4>
                        {p.description && (
                          <p className="text-xs text-text-secondary line-clamp-2 mt-1 leading-relaxed">
                            {p.description}
                          </p>
                        )}
                      </div>

                      {/* Atributos flexibles */}
                      {p.attributes && Object.keys(p.attributes).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {Object.entries(p.attributes).map(([k, v]) => (
                            <span key={k} className="text-[10px] bg-white/5 border border-white/5 px-2 py-0.5 rounded-md text-text-secondary">
                              <strong className="text-foreground/80">{k}:</strong> {String(v)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-4 mt-3 border-t border-white/5 flex items-center justify-between">
                      <span className="text-base font-bold text-primary font-mono">
                        ${p.price.toFixed(2)}
                      </span>
                      <span className="text-[11px] text-text-secondary">
                        SKU: {p.sku || "N/A"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Services */}
        {activeTab === "services" && (
          loadingServices ? (
            <div className="py-12 text-center text-sm text-text-secondary">Cargando servicios...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {services.map((s) => (
              <div
                key={s.id}
                className="glass-panel rounded-2xl border border-white/5 hover:border-white/15 p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-heading font-bold text-base text-foreground">{s.name}</h4>
                    <span className="text-base font-bold text-primary font-mono">${s.price.toFixed(2)}</span>
                  </div>
                  {s.description && (
                    <p className="text-xs text-text-secondary leading-relaxed">{s.description}</p>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs text-text-secondary pt-3 border-t border-white/5">
                  <span className="flex items-center gap-1">
                    <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Duración aprox: {s.durationMin || 45} mins
                  </span>
                  <span className="text-emerald-400 font-semibold">Garantía 30 Días</span>
                </div>
              </div>
            ))}
            </div>
          )
        )}

        {/* Tab 3: Reviews */}
        {activeTab === "reviews" && (
          loadingReviews ? (
            <div className="py-12 text-center text-sm text-text-secondary">Cargando reseñas...</div>
          ) : (
            <div className="space-y-6">
            <div className="glass-panel rounded-2xl border border-white/5 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-heading font-bold">Reputación y Experiencias</h3>
                <p className="text-xs text-text-secondary">
                  Calificaciones otorgadas por clientes verificados con órdenes de servicio en este taller.
                </p>
              </div>
              <div className="text-right">
                <span className="text-3xl font-heading font-bold text-amber-400">★ {business.ratingAverage || 5.0}</span>
                <span className="text-xs text-text-secondary block">Basado en {reviews.length} opiniones</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {reviews.map((r) => (
                <div key={r.id} className="glass-panel rounded-2xl border border-white/5 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h5 className="font-heading font-semibold text-sm text-foreground flex items-center gap-1.5">
                        <span>{r.authorName}</span>
                        {r.isVerifiedCustomer && (
                          <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                            ✓ Cliente Verificado
                          </span>
                        )}
                      </h5>
                      {r.serviceOrProductAcquired && (
                        <p className="text-[11px] text-text-secondary">{r.serviceOrProductAcquired}</p>
                      )}
                    </div>
                    <div className="text-amber-400 text-sm font-bold">
                      {"★".repeat(r.rating)}
                    </div>
                  </div>

                  <p className="text-xs text-foreground/90 leading-relaxed italic">
                    "{r.comment}"
                  </p>

                  {r.tags && r.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {r.tags.map((t) => (
                        <span key={t} className="text-[10px] bg-white/5 text-text-secondary px-2 py-0.5 rounded-md">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}

                  {r.ownerReply && (
                    <div className="mt-2 p-3 rounded-xl bg-primary/5 border border-primary/20 space-y-1">
                      <p className="text-[10px] font-bold text-primary uppercase tracking-wider">
                        Respuesta del Negocio
                      </p>
                      <p className="text-xs text-foreground/90 leading-relaxed">{r.ownerReply}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
            </div>
          )
        )}
      </main>

      <footer className="flex justify-center py-6">
        <MadeWithMaat show={business.brandingWatermark !== false} />
      </footer>

      {/* Floating AI Chatbot for this business */}
      <PublicChatWidget businessId={business.id} businessName={business.name} />
    </div>
  );
}
