"use client";

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { PublicOrderTracking, ServiceOrderStatus } from '@maat/types';
import { useTranslation } from '@/context/LanguageContext';
import { DigitalSignaturePad } from '@/components/services/DigitalSignaturePad';
import { TermsAndPoliciesModal } from '@/components/legal/TermsAndPoliciesModal';
import { functions } from '@/lib/firebase';
import { httpsCallable } from 'firebase/functions';

export default function PublicTrackingPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;
  const { t, language } = useTranslation();

  const [tracking, setTracking] = useState<PublicOrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [isPoliciesOpen, setIsPoliciesOpen] = useState(false);
  const [isSigning, setIsSigning] = useState(false);
  const [signSuccessMessage, setSignSuccessMessage] = useState<string | null>(null);

  // Public Review Form State (when order is LISTO or ENTREGADO)
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewTags, setReviewTags] = useState<string[]>(['Rápido']);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const REVIEW_TAG_OPTIONS = [
    'Rápido',
    'Excelente atención',
    'Buen precio',
    'Repuestos de calidad',
    'Garantía clara',
  ];

  const toggleReviewTag = (tag: string) => {
    setReviewTags((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]
    );
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const orderMeta = tracking as any;
    if (!orderMeta?.businessId || !reviewComment.trim()) return;
    setReviewSubmitting(true);
    setReviewError(null);
    try {
      const submitFn = httpsCallable(functions, 'reviews-submitReview');
      await submitFn({
        businessId: orderMeta.businessId,
        orderId: orderMeta.orderId || orderMeta.id || null,
        authorName: tracking?.customerName || 'Cliente Verificado',
        rating: reviewRating,
        tags: reviewTags,
        comment: reviewComment.trim(),
        serviceOrProductAcquired: `${tracking?.brand || ''} ${tracking?.model || ''}`.trim() || undefined,
      });
      setReviewSubmitted(true);
    } catch (err: any) {
      setReviewError(err?.message || 'No se pudo enviar tu calificación. Intenta nuevamente.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const fetchTracking = async (bypassCache = false) => {
    if (!token) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setNotFound(false);
    try {
      const res = await fetch(
        `/api/track/${token}`,
        bypassCache ? { cache: 'no-store' } : undefined
      );

      if (!res.ok) {
        setNotFound(true);
        setTracking(null);
      } else {
        const json = await res.json();
        if (json.success && json.order) {
          setTracking(json.order);
          setLastRefreshed(new Date());
        } else {
          setNotFound(true);
        }
      }
    } catch (err) {
      console.error('Error fetching tracking info:', err);
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTracking();
  }, [token]);

  const handleConfirmSignature = async (signatureDataUrl: string, signerName: string) => {
    if (!token) return;
    setIsSigning(true);
    try {
      const res = await fetch(`/api/track/${token}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signatureData: signatureDataUrl,
          signerName,
          termsAccepted: true,
          termsVersion: '2026.1',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error al guardar la firma.');
      }

      setSignSuccessMessage('¡Nota de remisión firmada con éxito! El servicio ha sido formalmente autorizado.');
      await fetchTracking(true);
    } finally {
      setIsSigning(false);
    }
  };

  const getStatusConfig = (status: ServiceOrderStatus) => {
    switch (status) {
      case 'RECIBIDO':
        return {
          title: t('tracking.statusReceivedTitle'),
          subtitle: t('tracking.statusReceivedSub'),
          color: 'text-blue-400',
          bg: 'bg-blue-500/10',
          border: 'border-blue-500/30',
          stepIndex: 0,
        };
      case 'EN_PROCESO':
        return {
          title: t('tracking.statusInProgressTitle'),
          subtitle: t('tracking.statusInProgressSub'),
          color: 'text-amber-400',
          bg: 'bg-amber-500/10',
          border: 'border-amber-500/30',
          stepIndex: 1,
        };
      case 'LISTO':
        return {
          title: t('tracking.statusReadyTitle'),
          subtitle: t('tracking.statusReadySub'),
          color: 'text-primary',
          bg: 'bg-primary/10',
          border: 'border-primary/40',
          stepIndex: 2,
        };
      case 'ENTREGADO':
        return {
          title: t('tracking.statusDeliveredTitle'),
          subtitle: t('tracking.statusDeliveredSub'),
          color: 'text-emerald-400',
          bg: 'bg-emerald-500/10',
          border: 'border-emerald-500/30',
          stepIndex: 3,
        };
      case 'CANCELADO':
        return {
          title: t('tracking.statusCancelledTitle'),
          subtitle: t('tracking.statusCancelledSub'),
          color: 'text-rose-400',
          bg: 'bg-rose-500/10',
          border: 'border-rose-500/30',
          stepIndex: -1,
        };
      case 'ABANDONADO':
        return {
          title: 'Objeto en Abandono Legal para Venta',
          subtitle: 'El plazo legal de 30 días naturales para retiro ha vencido sin liquidación ni recolección. Conforme a los términos pactados, el bien mueble ha pasado a proceso de venta para recuperación de costos.',
          color: 'text-rose-300',
          bg: 'bg-rose-950/60',
          border: 'border-rose-500/40',
          stepIndex: -1,
        };
    }
  };

  const stepsList = [
    { label: t('tracking.stepReceived'), idx: 0 },
    { label: t('tracking.stepInProgress'), idx: 1 },
    { label: t('tracking.stepReady'), idx: 2 },
    { label: t('tracking.stepDelivered'), idx: 3 },
  ];

  const daysWaiting = tracking?.daysWaitingPickup ?? 0;
  const remainingDays = Math.max(0, 30 - daysWaiting);
  const progressPercent = Math.min(100, Math.round((daysWaiting / 30) * 100));

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between py-10 px-4 sm:px-6">
      <div className="max-w-xl w-full mx-auto space-y-6">
        {/* Top bar */}
        <div className="flex justify-between items-center">
          <div className="text-xs font-semibold text-text-secondary">
            {tracking?.businessName || 'MAAT Servicio Técnico'}
          </div>
        </div>

        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-border text-xs text-text-secondary">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
            {tracking?.folio ? `Folio: ${tracking.folio}` : t('tracking.onlineTracking')}
          </div>
          <h1 className="text-2xl font-heading font-bold text-foreground">
            Nota de Remisión y Seguimiento
          </h1>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-8 rounded-3xl bg-card border border-border/70 space-y-6 animate-pulse">
            <div className="space-y-3 text-center">
              <div className="h-4 bg-white/10 rounded w-1/3 mx-auto"></div>
              <div className="h-7 bg-white/10 rounded w-2/3 mx-auto"></div>
            </div>
            <div className="h-32 bg-white/5 rounded-2xl"></div>
            <div className="h-24 bg-white/5 rounded-2xl"></div>
          </div>
        )}

        {/* Not Found / Expired State */}
        {!loading && (notFound || !tracking) && (
          <div className="p-8 sm:p-10 rounded-3xl bg-card border border-border/80 text-center space-y-5 shadow-xl">
            <div className="w-16 h-16 rounded-2xl bg-white/5 border border-border flex items-center justify-center mx-auto text-text-secondary">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-heading font-bold text-foreground">
                {t('tracking.orderNotFoundTitle')}
              </h2>
              <p className="text-xs text-text-secondary leading-relaxed max-w-sm mx-auto font-light">
                {t('tracking.orderNotFoundSubtitle')}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-background border border-border/60 text-xs text-text-secondary text-left space-y-1">
              <strong className="text-foreground font-medium block">
                {t('tracking.questionsAboutDevice')}
              </strong>
              <p>{t('tracking.contactShopHelp')}</p>
            </div>

            <button
              onClick={() => fetchTracking(true)}
              className="px-5 py-2.5 rounded-xl text-xs font-medium text-foreground bg-white/5 hover:bg-white/10 border border-border transition"
            >
              {t('tracking.retry')}
            </button>
          </div>
        )}

        {/* Success Tracking Dashboard */}
        {!loading && tracking && (
          <div className="space-y-6">
            {/* Success toast after signing */}
            {signSuccessMessage && (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center justify-between">
                <span>{signSuccessMessage}</span>
                <button onClick={() => setSignSuccessMessage(null)} className="text-xs text-emerald-400 hover:text-white">✕</button>
              </div>
            )}

            {/* Main Remission Note Header Card */}
            <div className="p-6 sm:p-8 rounded-3xl bg-card border border-border space-y-6 shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 right-0 -mr-20 -mt-20 w-48 h-48 rounded-full bg-primary/10 blur-3xl pointer-events-none"></div>

              {/* Customer & Item Title */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-text-secondary">
                    {t('serviceOrders.colCustomer')}: <strong className="text-foreground font-semibold">{tracking.customerName}</strong>
                  </span>
                  {tracking.folio && (
                    <span className="text-xs font-mono font-bold text-primary px-2.5 py-1 rounded-lg bg-primary/10 border border-primary/20">
                      {tracking.folio}
                    </span>
                  )}
                </div>
                <h2 className="text-2xl sm:text-3xl font-heading font-bold text-foreground">
                  {tracking.itemType ? `${tracking.itemType}: ` : ''}{tracking.brand} {tracking.model}
                </h2>
                {tracking.problemDescription && (
                  <p className="text-xs text-text-secondary pt-1">
                    <strong className="text-foreground/80">Falla reportada:</strong> {tracking.problemDescription}
                  </p>
                )}
                {tracking.accessories && (
                  <p className="text-xs text-text-secondary">
                    <strong className="text-foreground/80">Accesorios entregados:</strong> {tracking.accessories}
                  </p>
                )}
              </div>

              {/* Status Hero Badge Card */}
              {(() => {
                const config = getStatusConfig(tracking.status);
                return (
                  <div className={`p-5 rounded-2xl border ${config.bg} ${config.border} space-y-1.5`}>
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${config.color} bg-current ${tracking.status === 'EN_PROCESO' ? 'animate-ping' : ''}`}></span>
                      <h3 className={`text-base font-heading font-bold ${config.color}`}>
                        {config.title}
                      </h3>
                    </div>
                    <p className="text-xs text-foreground/85 leading-relaxed">
                      {config.subtitle}
                    </p>
                  </div>
                );
              })()}

              {/* 30-Day Waiting Period Countdown Notice */}
              {tracking.status === 'LISTO' && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-bold text-amber-300">
                      <span>⏳</span>
                      <span>Plazo de 30 Días para Retiro en Taller</span>
                    </div>
                    <span className="font-mono text-amber-200 font-bold">
                      {remainingDays} días restantes
                    </span>
                  </div>

                  {/* Visual Progress Bar */}
                  <div className="w-full bg-white/5 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        daysWaiting >= 30
                          ? 'bg-rose-500'
                          : daysWaiting >= 25
                          ? 'bg-amber-500'
                          : 'bg-primary'
                      }`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>

                  <p className="text-text-secondary leading-relaxed">
                    Tu bien está listo. Cuentas con 30 días naturales de resguardo gratuito a partir de la notificación para liquidar tu saldo y recogerlo. Conforme a las políticas aceptadas, transcurrido este plazo el objeto se considerará en abandono y podrá enajenarse para cubrir costos de mano de obra y refacciones.
                  </p>
                </div>
              )}

              {/* Progress Steps */}
              {tracking.status !== 'CANCELADO' && tracking.status !== 'ABANDONADO' && (
                <div className="space-y-2 pt-2">
                  <div className="grid grid-cols-4 gap-2">
                    {stepsList.map((step) => {
                      const currentIdx = getStatusConfig(tracking.status).stepIndex;
                      const isPast = currentIdx >= step.idx;
                      const isCurrent = currentIdx === step.idx;

                      return (
                        <div key={step.idx} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full transition-all ${
                              isCurrent
                                ? 'bg-primary shadow-md shadow-primary/40'
                                : isPast
                                ? 'bg-primary/50'
                                : 'bg-white/10'
                            }`}
                          />
                          <span
                            className={`text-[10px] block text-center font-medium ${
                              isCurrent
                                ? 'text-primary'
                                : isPast
                                ? 'text-foreground'
                                : 'text-text-secondary/60'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Financial Balance Summary */}
              <div className="p-4 rounded-2xl bg-background border border-border/80 grid grid-cols-2 sm:grid-cols-3 gap-3">
                {tracking.totalQuoted !== undefined && (
                  <div>
                    <span className="text-[11px] text-text-secondary block">Cotización Total</span>
                    <span className="text-base font-bold font-mono text-foreground">
                      ${tracking.totalQuoted.toFixed(2)}
                    </span>
                  </div>
                )}
                {tracking.amountPaid !== undefined && (
                  <div>
                    <span className="text-[11px] text-text-secondary block">Anticipo Pagado</span>
                    <span className="text-base font-bold font-mono text-emerald-400">
                      ${tracking.amountPaid.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="col-span-2 sm:col-span-1 border-t sm:border-t-0 pt-2 sm:pt-0 border-white/5">
                  <span className="text-[11px] text-text-secondary block">Saldo Pendiente</span>
                  <span
                    className={`text-xl font-bold font-mono ${
                      tracking.balanceDue > 0 ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  >
                    ${tracking.balanceDue.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Timeline of Milestones */}
              {tracking.statusHistory && tracking.statusHistory.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-border/50">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    {t('tracking.progressHistory')}
                  </h4>
                  <div className="space-y-2 relative before:absolute before:inset-0 before:left-2 before:w-0.5 before:bg-border/60">
                    {tracking.statusHistory.map((step, idx) => {
                      const dateLocale = language === 'en' ? 'en-US' : 'es-MX';
                      const dateStr = step.timestamp?.toDate
                        ? step.timestamp.toDate().toLocaleDateString(dateLocale, {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '';

                      return (
                        <div key={idx} className="flex items-start gap-3 pl-5 relative text-xs">
                          <div className="absolute left-1 top-1.5 w-2 h-2 rounded-full bg-primary"></div>
                          <div className="flex-1">
                            <span className="font-medium text-foreground">{step.label}</span>
                            {dateStr && (
                              <span className="text-[11px] text-text-secondary block">{dateStr}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Refresh Button & Timestamp */}
              <div className="flex items-center justify-between pt-4 border-t border-border/50 text-[11px] text-text-secondary">
                <span>{t('tracking.lastUpdated')} {lastRefreshed.toLocaleTimeString()}</span>
                <button
                  onClick={() => fetchTracking(true)}
                  className="hover:text-primary transition flex items-center gap-1"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  {t('tracking.refreshButton')}
                </button>
              </div>
            </div>

            {/* SECCIÓN DE FIRMA DIGITAL DEL CLIENTE */}
            {!tracking.termsAccepted ? (
              <div className="p-6 sm:p-8 rounded-3xl bg-card border border-primary/30 space-y-4 shadow-2xl relative">
                <div className="flex items-center gap-2 text-primary font-bold text-base">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                  {t('tracking.signatureRequiredTitle')}
                </div>

                <p className="text-xs text-text-secondary leading-relaxed">
                  {t('tracking.signatureRequiredDesc')}
                </p>

                <DigitalSignaturePad
                  customerName={tracking.customerName}
                  onConfirmSignature={handleConfirmSignature}
                  onOpenPolicies={() => setIsPoliciesOpen(true)}
                  isLoading={isSigning}
                />
              </div>
            ) : (
              <div className="p-6 rounded-3xl bg-card border border-emerald-500/30 space-y-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
                    {t('tracking.signedNoticeTitle')}
                  </div>
                  <span className="text-[11px] font-mono text-text-secondary">
                    {t('tracking.legalVersion', { version: tracking.termsVersion || '2026.1' })}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-black/30 border border-white/5 flex items-center justify-between gap-4 flex-wrap">
                  <div className="space-y-1 text-xs">
                    <div className="text-text-secondary">
                      {t('tracking.signedBy')} <strong className="text-foreground">{tracking.signedByUserName || tracking.customerName}</strong>
                    </div>
                    {tracking.signedAt && (
                      <div className="text-[11px] text-text-secondary">
                        {t('tracking.signedDate')} {new Date(tracking.signedAt?.toDate ? tracking.signedAt.toDate() : tracking.signedAt).toLocaleString(language === 'en' ? 'en-US' : 'es-MX')}
                      </div>
                    )}
                  </div>

                  {tracking.customerSignature && tracking.customerSignature.startsWith('data:image/') && (
                    <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={tracking.customerSignature}
                        alt="Firma del cliente"
                        className="h-10 max-w-[140px] object-contain filter invert"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs text-text-secondary pt-1">
                  <span>{t('tracking.signedWarrantyNotice', { days: tracking.warrantyDays || 30 })}</span>
                  <button
                    type="button"
                    onClick={() => setIsPoliciesOpen(true)}
                    className="text-primary hover:underline font-medium"
                  >
                    {t('tracking.viewSignedPolicy')}
                  </button>
                </div>
              </div>
            )}

            {/* Customer Review Form when service is Ready or Delivered */}
            {(tracking.status === 'LISTO' || tracking.status === 'ENTREGADO') && (tracking as any)?.businessId && (
              <div className="p-6 rounded-3xl bg-card border border-white/10 space-y-4 shadow-xl">
                {reviewSubmitted ? (
                  <div className="text-center py-4 space-y-2">
                    <p className="text-emerald-400 font-bold text-base">
                      {t('tracking.reviewThanks')}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {t('tracking.reviewThanksDesc')}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitReview} className="space-y-4">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h3 className="text-base font-heading font-bold text-foreground">
                          {t('tracking.rateExperienceTitle')}
                        </h3>
                        <p className="text-xs text-text-secondary">
                          {t('tracking.rateExperienceSubtitle', { folio: tracking.folio || '' })}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setReviewRating(star)}
                            className={`text-2xl transition-transform hover:scale-110 cursor-pointer ${
                              star <= reviewRating ? 'text-amber-400' : 'text-white/20'
                            }`}
                            aria-label={`${star} estrellas`}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {REVIEW_TAG_OPTIONS.map((tag) => {
                        const active = reviewTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleReviewTag(tag)}
                            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                              active
                                ? 'bg-primary/15 border-primary/40 text-primary'
                                : 'bg-white/5 border-white/10 text-text-secondary hover:text-foreground'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>

                    <textarea
                      required
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder={t('tracking.reviewCommentPlaceholder')}
                      className="w-full bg-input/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-foreground resize-none focus:border-primary focus:ring-1 focus:ring-primary"
                    />

                    {reviewError && (
                      <p className="text-xs text-rose-400">{reviewError}</p>
                    )}

                    <button
                      type="submit"
                      disabled={reviewSubmitting || !reviewComment.trim()}
                      className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-primary text-background font-bold text-sm hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer"
                    >
                      {reviewSubmitting ? t('tracking.submittingReview') : t('tracking.submitReviewBtn')}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Privacy & Security Note */}
            <div className="p-4 rounded-2xl bg-white/5 border border-border/50 text-[11px] text-text-secondary leading-relaxed text-center">
              🔒 <strong>{t('tracking.privacyProtected')}</strong>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Políticas y Términos Legales */}
      <TermsAndPoliciesModal
        isOpen={isPoliciesOpen}
        onClose={() => setIsPoliciesOpen(false)}
      />

      {/* Public Footer */}
      <footer className="text-center text-xs text-text-secondary/60 py-4">
        {t('tracking.publicFooter')}
      </footer>
    </div>
  );
}
