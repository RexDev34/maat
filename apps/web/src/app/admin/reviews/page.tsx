"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { functions } from "@/lib/firebase";
import { httpsCallable } from "firebase/functions";
import { getPublicReviews, patchPublicReviewReply, PublicReview } from "@/lib/marketplace";
import { useAlertModal } from "@/context/AlertModalContext";
import { useTranslation } from "@/context/LanguageContext";

export default function AdminReviewsPage() {
  const { user } = useAuth();
  const { showAlert } = useAlertModal();
  const { t, language } = useTranslation();
  const [reviews, setReviews] = useState<PublicReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadReviews = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    try {
      const list = await getPublicReviews(user.currentBusinessId);
      setReviews(list);
    } catch (err) {
      console.error("Error loading reviews:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, [user?.currentBusinessId]);

  const handleReplySubmit = async (reviewId: string) => {
    if (!user?.currentBusinessId || !replyText.trim()) return;
    setSubmitting(true);
    try {
      const fn = httpsCallable(functions, "reviews-replyToReview");
      const trimmedReply = replyText.trim();
      await fn({
        businessId: user.currentBusinessId,
        reviewId,
        reply: trimmedReply,
      });
      const replyDate = new Date();
      patchPublicReviewReply(user.currentBusinessId, reviewId, trimmedReply, replyDate);
      setReviews((prev) =>
        prev.map((r) =>
          r.id === reviewId
            ? { ...r, ownerReply: trimmedReply, ownerReplyAt: replyDate }
            : r
        )
      );
      setReplyingId(null);
      setReplyText("");
      await showAlert({
        type: "success",
        message: t('reviewsModule.replySuccess'),
      });
    } catch (err: any) {
      await showAlert({
        type: "error",
        message: err?.message || t('reviewsModule.replyError'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const average =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : "—";
  const verifiedCount = reviews.filter((r) => r.isVerifiedCustomer).length;
  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-heading font-bold text-foreground">
          {t('reviewsModule.title')}
        </h1>
        <p className="text-sm text-text-secondary mt-1">
          {t('reviewsModule.subtitle')}
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-panel rounded-2xl border border-white/10 p-5">
          <p className="text-xs text-text-secondary uppercase tracking-wider">{t('reviewsModule.averageRating')}</p>
          <p className="text-3xl font-heading font-bold text-amber-400 mt-1">
            {average} <span className="text-lg">★</span>
          </p>
        </div>
        <div className="glass-panel rounded-2xl border border-white/10 p-5">
          <p className="text-xs text-text-secondary uppercase tracking-wider">{t('reviewsModule.totalReviews')}</p>
          <p className="text-3xl font-heading font-bold text-foreground mt-1">{reviews.length}</p>
        </div>
        <div className="glass-panel rounded-2xl border border-white/10 p-5">
          <p className="text-xs text-text-secondary uppercase tracking-wider">{t('reviewsModule.verifiedCustomers')}</p>
          <p className="text-3xl font-heading font-bold text-emerald-400 mt-1">{verifiedCount}</p>
        </div>
      </div>

      {loading ? (
        <div className="py-14 text-center text-sm text-text-secondary">{t('reviewsModule.loading')}</div>
      ) : reviews.length === 0 ? (
        <div className="glass-panel rounded-2xl border border-white/5 p-12 text-center space-y-2">
          <p className="text-foreground font-semibold">{t('reviewsModule.noReviews')}</p>
          <p className="text-xs text-text-secondary max-w-md mx-auto">
            {t('reviewsModule.noReviewsDesc')}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className="glass-panel rounded-2xl border border-white/10 p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-semibold text-sm text-foreground">{rev.authorName}</span>
                  {rev.isVerifiedCustomer && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      {t('reviewsModule.verifiedBadge')}
                    </span>
                  )}
                  {rev.serviceOrProductAcquired && (
                    <span className="text-xs text-text-secondary">
                      • {rev.serviceOrProductAcquired}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-amber-400 font-bold text-sm">
                    {"★".repeat(rev.rating)}
                    <span className="text-white/20">{"★".repeat(Math.max(0, 5 - rev.rating))}</span>
                  </span>
                  {rev.createdAt && (
                    <span className="text-xs text-text-secondary">
                      {rev.createdAt.toLocaleDateString(dateLocale)}
                    </span>
                  )}
                </div>
              </div>

              <p className="text-sm text-foreground/90 leading-relaxed">{rev.comment}</p>

              {rev.tags && rev.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {rev.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/5 text-text-secondary border border-white/5"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {rev.ownerReply ? (
                <div className="mt-2 p-3.5 rounded-xl bg-primary/5 border border-primary/20 space-y-1">
                  <p className="text-[11px] font-bold text-primary uppercase tracking-wider">
                    {language === 'en' ? 'Your Public Response' : 'Tu Respuesta Pública'}
                  </p>
                  <p className="text-xs text-foreground/90">{rev.ownerReply}</p>
                </div>
              ) : replyingId === rev.id ? (
                <div className="pt-2 space-y-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={t('reviewsModule.replyPlaceholder')}
                    className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-foreground resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingId(null);
                        setReplyText("");
                      }}
                      className="px-3 py-1.5 text-xs text-text-secondary hover:text-foreground cursor-pointer"
                    >
                      {t('reviewsModule.cancelReply')}
                    </button>
                    <button
                      type="button"
                      disabled={submitting || !replyText.trim()}
                      onClick={() => handleReplySubmit(rev.id)}
                      className="px-4 py-1.5 rounded-lg bg-primary text-background text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? t('reviewsModule.publishing') : t('reviewsModule.publishReply')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingId(rev.id);
                      setReplyText("");
                    }}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    {t('reviewsModule.replyBtn')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
