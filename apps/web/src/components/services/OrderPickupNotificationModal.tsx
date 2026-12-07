"use client";

import { useState, useMemo } from 'react';
import { ServiceOrder } from '@maat/types';
import {
  calculatePickupWaitingPeriod,
  buildPickupNotificationMessage,
  generateWhatsAppLink,
  NotificationMilestone,
} from '@maat/core';
import { recordOrderPickupNotice, declareOrderAbandoned, sendServiceOrderChatNotification } from '@/lib/service-orders';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { useTranslation } from '@/context/LanguageContext';

interface OrderPickupNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: ServiceOrder;
  businessName: string;
  userId: string;
  userName: string;
  onOrderUpdated?: () => void;
}

export function OrderPickupNotificationModal({
  isOpen,
  onClose,
  order,
  businessName,
  userId,
  userName,
  onOrderUpdated,
}: OrderPickupNotificationModalProps) {
  const { t } = useTranslation();
  const [selectedMilestone, setSelectedMilestone] = useState<NotificationMilestone>('INITIAL');
  const [customNote, setCustomNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmAbandonment, setConfirmAbandonment] = useState(false);

  // Compute 30-day waiting period
  const waitingInfo = useMemo(() => {
    return calculatePickupWaitingPeriod(order.readyAt);
  }, [order.readyAt]);

  // Set default milestone based on waiting days
  useMemo(() => {
    if (waitingInfo.isExpired) {
      setSelectedMilestone('ABANDONMENT_30');
    } else if (waitingInfo.daysWaiting >= 25) {
      setSelectedMilestone('URGENT_25');
    } else if (waitingInfo.daysWaiting >= 15) {
      setSelectedMilestone('REMINDER_15');
    } else {
      setSelectedMilestone('INITIAL');
    }
  }, [waitingInfo.daysWaiting, waitingInfo.isExpired]);

  // Build active message
  const generatedMessage = useMemo(() => {
    return buildPickupNotificationMessage({
      businessName,
      customerName: order.customerName,
      brand: order.device.brand,
      model: order.device.model,
      folio: order.folio,
      balanceDue: order.balanceDue,
      milestone: selectedMilestone,
      customNote: customNote.trim() || undefined,
      daysWaiting: waitingInfo.daysWaiting,
      remainingDays: waitingInfo.remainingDays,
    });
  }, [
    businessName,
    order.customerName,
    order.device.brand,
    order.device.model,
    order.folio,
    order.balanceDue,
    selectedMilestone,
    customNote,
    waitingInfo.daysWaiting,
    waitingInfo.remainingDays,
  ]);

  if (!isOpen) return null;

  const handleSendWhatsApp = async () => {
    if (!order.customerPhone) {
      setStatusMessage('El cliente no tiene un teléfono o WhatsApp registrado.');
      return;
    }

    setLoading(true);
    setStatusMessage(null);

    try {
      await recordOrderPickupNotice(
        order.businessId,
        order.id,
        selectedMilestone,
        'whatsapp',
        userId,
        userName,
        generatedMessage
      );

      const url = generateWhatsAppLink(order.customerPhone, generatedMessage);
      window.open(url, '_blank', 'noopener,noreferrer');
      onOrderUpdated?.();
      setStatusMessage('Aviso registrado y WhatsApp abierto exitosamente.');
    } catch (err: any) {
      setStatusMessage(err.message || 'Error al registrar el aviso.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendInternalChat = async () => {
    setLoading(true);
    setStatusMessage(null);

    try {
      await sendServiceOrderChatNotification({
        businessId: order.businessId,
        order,
        actionRequired: selectedMilestone === 'ABANDONMENT_30' ? 'ABANDONMENT_ALERT' : 'PICKUP_READY',
        milestone: selectedMilestone,
        customNote: customNote.trim() || undefined,
        daysWaiting: waitingInfo.daysWaiting,
        remainingDays: waitingInfo.remainingDays,
        businessName,
      });

      await recordOrderPickupNotice(
        order.businessId,
        order.id,
        selectedMilestone,
        'chat',
        userId,
        userName,
        generatedMessage
      );

      onOrderUpdated?.();
      setStatusMessage('Notificación interactiva enviada al chat interno del cliente.');
    } catch (err: any) {
      setStatusMessage(err.message || 'Error al enviar notificación por chat interno.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(generatedMessage);
      await recordOrderPickupNotice(
        order.businessId,
        order.id,
        selectedMilestone,
        'sms',
        userId,
        userName,
        generatedMessage
      );
      onOrderUpdated?.();
      setStatusMessage('Mensaje copiado al portapapeles y registrado en el historial.');
    } catch (err: any) {
      setStatusMessage('Error al copiar el mensaje.');
    }
  };

  const handleDeclareAbandoned = async () => {
    setLoading(true);
    setStatusMessage(null);

    try {
      await declareOrderAbandoned(
        order.businessId,
        order.id,
        userId,
        userName,
        `Vencimiento de ${waitingInfo.daysWaiting} días de espera. Se declara formalmente en abandono para venta y recuperación de costos.`
      );
      onOrderUpdated?.();
      setConfirmAbandonment(false);
      onClose();
    } catch (err: any) {
      setStatusMessage(err.message || 'Error al declarar abandono.');
    } finally {
      setLoading(false);
    }
  };

  const progressPercent = Math.min(100, Math.round((waitingInfo.daysWaiting / 30) * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pickup-modal-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-[#0E131A] border border-white/10 rounded-3xl shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-white/10 flex items-center justify-between gap-3 bg-white/[0.02] shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono font-bold text-primary">{order.folio}</span>
              <span className="text-xs text-text-secondary">• {order.device.brand} {order.device.model}</span>
            </div>
            <h2 id="pickup-modal-title" className="text-base sm:text-lg font-heading font-bold text-foreground mt-0.5">
              {t('pickupNotif.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('pickupNotif.closeModal')}
            className="p-2 text-text-secondary hover:text-foreground hover:bg-white/10 rounded-full transition-colors shrink-0 cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable Body */}
        <ScrollIndicatorArea
          direction="vertical"
          className="flex-1 min-h-0"
          contentClassName="p-4 sm:p-6 space-y-5"
          fadeFromClass="from-[#0E131A]/90"
        >
          {/* 30-Day Waiting Period Counter Card */}
          <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-3 h-3 rounded-full ${
                    waitingInfo.isExpired
                      ? 'bg-rose-500 animate-pulse'
                      : waitingInfo.urgencyLevel === 'URGENT'
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-emerald-500'
                  }`}
                />
                <span className="text-sm font-semibold text-foreground">
                  {waitingInfo.badgeLabel}
                </span>
              </div>
              <span className="text-xs font-mono text-text-secondary">
                {t('pickupNotif.remainingDaysBadge', { days: waitingInfo.remainingDays })}
              </span>
            </div>

            {/* Visual Progress Bar */}
            <div className="space-y-1">
              <div className="w-full bg-white/5 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    waitingInfo.isExpired
                      ? 'bg-rose-500'
                      : waitingInfo.urgencyLevel === 'URGENT'
                      ? 'bg-amber-500'
                      : 'bg-primary'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-text-secondary font-mono">
                <span>{t('pickupNotif.dayReady')}</span>
                <span>{t('pickupNotif.dayMid')}</span>
                <span>{t('pickupNotif.dayUrgent')}</span>
                <span className="text-rose-400 font-bold">{t('pickupNotif.daySale')}</span>
              </div>
            </div>

            <p className="text-xs text-text-secondary leading-relaxed">
              {t('pickupNotif.abandonmentExplanation')}
            </p>
          </div>

          {/* Customer & Phone info */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs p-3 rounded-xl bg-black/20 border border-white/5">
            <div>
              <span className="text-text-secondary">{t('pickupNotif.customer')} </span>
              <strong className="text-foreground">{order.customerName}</strong>
            </div>
            <div>
              <span className="text-text-secondary">{t('pickupNotif.phone')} </span>
              <strong className="font-mono text-primary">{order.customerPhone || 'N/A'}</strong>
            </div>
            <div>
              <span className="text-text-secondary">{t('pickupNotif.balance')} </span>
              <strong className="font-mono text-emerald-400">${order.balanceDue.toFixed(2)}</strong>
            </div>
          </div>

          {/* Milestone Selection Tabs */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-text-secondary">
              {t('pickupNotif.selectMilestone')}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setSelectedMilestone('INITIAL')}
                className={`p-2.5 rounded-xl text-left border text-xs transition-all ${
                  selectedMilestone === 'INITIAL'
                    ? 'bg-primary/20 border-primary text-foreground font-semibold shadow-sm'
                    : 'bg-white/5 border-white/5 text-text-secondary hover:text-foreground'
                }`}
              >
                <div className="font-bold">{t('pickupNotif.milestoneInitial')}</div>
                <div className="text-[10px] opacity-70">{t('pickupNotif.milestoneInitialDays')}</div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMilestone('REMINDER_15')}
                className={`p-2.5 rounded-xl text-left border text-xs transition-all ${
                  selectedMilestone === 'REMINDER_15'
                    ? 'bg-primary/20 border-primary text-foreground font-semibold shadow-sm'
                    : 'bg-white/5 border-white/5 text-text-secondary hover:text-foreground'
                }`}
              >
                <div className="font-bold">{t('pickupNotif.milestoneReminder')}</div>
                <div className="text-[10px] opacity-70">{t('pickupNotif.milestoneReminderDays')}</div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMilestone('URGENT_25')}
                className={`p-2.5 rounded-xl text-left border text-xs transition-all ${
                  selectedMilestone === 'URGENT_25'
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200 font-semibold shadow-sm'
                    : 'bg-white/5 border-white/5 text-text-secondary hover:text-foreground'
                }`}
              >
                <div className="font-bold text-amber-300">{t('pickupNotif.milestoneUrgent')}</div>
                <div className="text-[10px] opacity-70">{t('pickupNotif.milestoneUrgentDays')}</div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMilestone('ABANDONMENT_30')}
                className={`p-2.5 rounded-xl text-left border text-xs transition-all ${
                  selectedMilestone === 'ABANDONMENT_30'
                    ? 'bg-rose-500/20 border-rose-500 text-rose-200 font-semibold shadow-sm'
                    : 'bg-white/5 border-white/5 text-text-secondary hover:text-foreground'
                }`}
              >
                <div className="font-bold text-rose-400">{t('pickupNotif.milestoneAbandonment')}</div>
                <div className="text-[10px] opacity-70">{t('pickupNotif.milestoneAbandonmentDays')}</div>
              </button>
            </div>
          </div>

          {/* Editable Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-text-secondary">
                {t('pickupNotif.previewTitle')}
              </label>
              <button
                type="button"
                onClick={() => setSelectedMilestone('CUSTOM')}
                className="text-[11px] text-primary hover:underline"
              >
                {t('pickupNotif.customizeBtn')}
              </button>
            </div>
            {selectedMilestone === 'CUSTOM' ? (
              <textarea
                rows={4}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder={t('pickupNotif.customPlaceholder')}
                className="w-full bg-input border border-white/10 rounded-xl p-3 text-xs text-foreground focus:outline-none focus:border-primary"
              />
            ) : (
              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-foreground/90 font-sans leading-relaxed select-all">
                {generatedMessage}
              </div>
            )}
          </div>

          {/* Status Message */}
          {statusMessage && (
            <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 text-xs text-primary font-medium flex items-center justify-between">
              <span>{statusMessage}</span>
              <button onClick={() => setStatusMessage(null)} className="text-xs hover:text-white">✕</button>
            </div>
          )}

          {/* Abandonment Action Warning Section (if >= 30 days) */}
          {waitingInfo.isExpired && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-3">
              <div className="flex items-center gap-2 text-rose-400 font-bold text-xs">
                <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                {t('pickupNotif.expiredAlertTitle')}
              </div>
              <p className="text-xs text-rose-200/90 leading-relaxed">
                {t('pickupNotif.expiredAlertDesc', { paid: order.amountPaid, balance: order.balanceDue })}
              </p>
              {!confirmAbandonment ? (
                <button
                  type="button"
                  onClick={() => setConfirmAbandonment(true)}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition shadow-lg shadow-rose-600/30"
                >
                  {t('pickupNotif.declareAbandonmentBtn')}
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-black/40 border border-rose-500/40 space-y-2">
                  <p className="text-xs font-semibold text-rose-300">
                    {t('pickupNotif.confirmAbandonmentText')}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDeclareAbandoned}
                      disabled={loading}
                      className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs disabled:opacity-50"
                    >
                      {loading ? t('pickupNotif.processing') : t('pickupNotif.confirmYes')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAbandonment(false)}
                      className="px-3 py-1.5 rounded-lg bg-white/10 text-white text-xs hover:bg-white/20"
                    >
                      {t('pickupNotif.cancelBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </ScrollIndicatorArea>

        {/* Footer */}
        <div className="p-4 sm:p-6 border-t border-white/10 bg-white/[0.02] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="text-[11px] text-text-secondary">
            {t('pickupNotif.noticesCount', { count: order.pickupRemindersSent || 0 })}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleCopyMessage}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-text-secondary hover:text-foreground bg-white/5 hover:bg-white/10 transition-colors"
            >
              {t('pickupNotif.copyTextBtn')}
            </button>
            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={loading || !order.customerPhone}
              className="px-4 py-2 rounded-xl text-xs font-medium text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 transition disabled:opacity-50 flex items-center gap-1.5"
              title="Aviso secundario opcional"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0012.04 2z" />
              </svg>
              WhatsApp
            </button>
            <button
              type="button"
              onClick={handleSendInternalChat}
              disabled={loading}
              className="px-5 py-2 rounded-xl text-xs font-bold text-black bg-primary hover:brightness-110 transition shadow-lg shadow-primary/20 disabled:opacity-50 flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
              {loading ? t('pickupNotif.sendingBtn') : t('pickupNotif.internalChatBtn')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
