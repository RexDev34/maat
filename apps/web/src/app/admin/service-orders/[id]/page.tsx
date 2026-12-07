"use client";

import { useState, useEffect, useTransition } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/auth/AuthProvider';
import { auth } from '@/lib/firebase';
import { useTranslation } from '@/context/LanguageContext';
import {
  getServiceOrderById,
  assignTechnician,
  addPartToOrder,
  removePartFromOrder,
  addOrderPayment,
  updateServiceOrderStatus,
  cancelServiceOrder,
  recordWhatsAppNoticeOpened,
  regeneratePublicTrackingToken,
  getOrderFinancials,
} from '@/lib/service-orders';
import { getProducts, Product } from '@/lib/inventory';
import { getEmployees, Employee } from '@/lib/staff';
import {
  ServiceOrder,
  ServiceOrderStatus,
  OrderFinancials,
  ServiceOrderPaymentMethod,
} from '@maat/types';
import {
  canDeliverOrder,
  buildWhatsAppNotificationMessage,
  generateWhatsAppLink,
  calculatePickupWaitingPeriod,
} from '@maat/core';
import { motion, AnimatePresence } from 'framer-motion';
import { useAlertModal } from '@/context/AlertModalContext';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { OrderPickupNotificationModal } from '@/components/services/OrderPickupNotificationModal';
import { TermsAndPoliciesModal } from '@/components/legal/TermsAndPoliciesModal';
import { ServiceOrderTicketModal } from '@/components/tickets/ServiceOrderTicketModal';

export default function ServiceOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const { showAlert, showConfirm } = useAlertModal();
  const router = useRouter();

  const [order, setOrder] = useState<ServiceOrder | null>(null);
  const [financials, setFinancials] = useState<OrderFinancials | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Modals
  const [isPartModalOpen, setIsPartModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [isPickupNoticeModalOpen, setIsPickupNoticeModalOpen] = useState(false);
  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);

  // Form states inside modals
  const [selectedProductId, setSelectedProductId] = useState('');
  const [partQuantity, setPartQuantity] = useState(1);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ServiceOrderPaymentMethod>('CASH');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [returnPartsOnCancel, setReturnPartsOnCancel] = useState(true);

  const isOwnerOrAdmin = ['OWNER', 'ADMIN', 'owner', 'admin'].includes(user?.role || '');
  const hasManageStaffPermission = isOwnerOrAdmin;

  const loadOrderData = async () => {
    if (!user?.currentBusinessId || !id) return;
    setLoading(true);
    setError(null);
    try {
      const bid = user.currentBusinessId;
      const [orderData, emps, finData] = await Promise.all([
        getServiceOrderById(bid, id),
        getEmployees(bid),
        isOwnerOrAdmin ? getOrderFinancials(bid, id, user.role || '').catch(() => null) : Promise.resolve(null),
      ]);
      if (!orderData) {
        setError('La orden de servicio no existe.');
        return;
      }
      setOrder(orderData);
      setEmployees(emps);
      if (finData) {
        setFinancials(finData);
      }
    } catch (err: any) {
      console.error('Error fetching order details:', err);
      setError(err.message || 'Error al cargar la orden.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrderData();
  }, [user?.currentBusinessId, id]);

  useEffect(() => {
    if (!isPartModalOpen || !user?.currentBusinessId || products.length > 0) return;
    getProducts(user.currentBusinessId)
      .then(setProducts)
      .catch(() => {});
  }, [isPartModalOpen, user?.currentBusinessId, products.length]);

  if (loading) {
    return (
      <div className="p-8 max-w-6xl mx-auto space-y-6 animate-pulse">
        <div className="h-8 bg-white/10 rounded w-1/4"></div>
        <div className="h-28 bg-card rounded-2xl border border-border"></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 h-96 bg-card rounded-2xl border border-border"></div>
          <div className="h-96 bg-card rounded-2xl border border-border"></div>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="p-6 rounded-2xl bg-card border border-rose-500/30 text-rose-400">
          <p className="font-medium">{error || 'Orden no encontrada'}</p>
        </div>
        <Link
          href="/admin/service-orders"
          className="inline-block px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-foreground transition text-sm"
        >
          Volver a Órdenes de Servicio
        </Link>
      </div>
    );
  }

  // Tracking link URL
  const publicTrackingUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/track/${order.publicTrackingToken}`
      : `/track/${order.publicTrackingToken}`;

  const handleCopyLink = () => {
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(publicTrackingUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleRegenerateToken = async () => {
    if (!user?.currentBusinessId || !order) return;
    const confirmed = await showConfirm({
      title: 'Regenerar Enlace',
      message: '¿Deseas generar un nuevo enlace de seguimiento público? El enlace anterior dejará de funcionar.',
      confirmText: 'Regenerar',
    });
    if (!confirmed) {
      return;
    }
    setActionLoading(true);
    try {
      await regeneratePublicTrackingToken(
        user.currentBusinessId,
        order.id,
        user.uid,
        user.displayName || user.email || 'Admin'
      );
      await loadOrderData();
    } catch (err: any) {
      await showAlert({
        type: 'error',
        message: err.message || 'Error al regenerar token.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Technician Assignment
  const handleAssignTech = async (targetId: string | null, targetName: string | null) => {
    if (!user?.currentBusinessId || !order) return;
    setActionLoading(true);
    try {
      await assignTechnician(
        user.currentBusinessId,
        order.id,
        targetId,
        targetName,
        user.uid,
        user.displayName || user.email || 'Usuario',
        user.role || '',
        hasManageStaffPermission,
        true,
        false
      );
      await loadOrderData();
    } catch (err: any) {
      await showAlert({
        type: 'error',
        message: err.message || 'Error al asignar técnico.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Status progression
  const handleStatusChange = async (nextStatus: ServiceOrderStatus, notes?: string) => {
    if (!user?.currentBusinessId || !order) return;

    if (nextStatus === 'ENTREGADO') {
      const check = canDeliverOrder(order.balanceDue);
      if (!check.allowed) {
        await showAlert({
          type: 'warning',
          title: 'No se puede entregar',
          message: check.reason || 'Saldo pendiente'
        });
        return;
      }
      const confirmed = await showConfirm({
        title: 'Confirmar Entrega',
        message: '¿Confirmas la entrega del equipo al cliente? La garantía de 30 días comenzará hoy.',
        confirmText: 'Confirmar Entrega',
      });
      if (!confirmed) {
        return;
      }
    }

    setActionLoading(true);
    try {
      await updateServiceOrderStatus(
        user.currentBusinessId,
        order.id,
        nextStatus,
        user.uid,
        user.displayName || user.email || 'Personal',
        notes
      );
      await loadOrderData();
    } catch (err: any) {
      await showAlert({
        type: 'error',
        message: err.message || 'Error al actualizar estado.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Add inventory part
  const handleAddPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId || !order || !selectedProductId) return;
    setActionLoading(true);
    try {
      await addPartToOrder(
        user.currentBusinessId,
        order.id,
        selectedProductId,
        partQuantity,
        user.uid,
        user.displayName || user.email || 'Técnico'
      );
      setIsPartModalOpen(false);
      setSelectedProductId('');
      setPartQuantity(1);
      await loadOrderData();
    } catch (err: any) {
      await showAlert({
        type: 'error',
        message: err.message || 'Error al agregar refacción.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Remove inventory part
  const handleRemovePart = async (productId: string, qty: number) => {
    if (!user?.currentBusinessId || !order) return;
    const confirmed = await showConfirm({
      title: 'Devolver Refacción',
      message: '¿Deseas devolver esta pieza al inventario del taller?',
      confirmText: 'Devolver',
      isDestructive: false
    });
    if (!confirmed) return;
    setActionLoading(true);
    try {
      await removePartFromOrder(
        user.currentBusinessId,
        order.id,
        productId,
        qty,
        user.uid,
        user.displayName || user.email || 'Técnico'
      );
      await loadOrderData();
    } catch (err: any) {
      await showAlert({
        type: 'error',
        message: err.message || 'Error al remover refacción.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Add payment (abono)
  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId || !order) return;
    const amountNum = parseFloat(paymentAmount);
    if (!amountNum || amountNum <= 0) {
      await showAlert({
        type: 'warning',
        message: 'Ingresa un monto válido.'
      });
      return;
    }
    setActionLoading(true);
    try {
      await addOrderPayment(
        user.currentBusinessId,
        order.id,
        amountNum,
        paymentMethod,
        user.uid,
        user.displayName || user.email || 'Cajero',
        paymentNotes || undefined
      );
      setIsPaymentModalOpen(false);
      setPaymentAmount('');
      setPaymentNotes('');
      await loadOrderData();
    } catch (err: any) {
      await showAlert({
        type: 'error',
        message: err.message || 'Error al registrar abono.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Cancel order
  const handleCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId || !order) return;
    if (!cancelReason.trim()) {
      await showAlert({
        type: 'warning',
        message: 'El motivo de cancelación es obligatorio.'
      });
      return;
    }
    setActionLoading(true);
    try {
      await cancelServiceOrder(
        user.currentBusinessId,
        order.id,
        cancelReason.trim(),
        user.uid,
        user.displayName || user.email || 'Admin',
        returnPartsOnCancel
      );
      setIsCancelModalOpen(false);
      await loadOrderData();
    } catch (err: any) {
      await showAlert({
        type: 'error',
        message: err.message || 'Error al cancelar la orden.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  // WhatsApp assisted notice
  const handleOpenWhatsAppNotice = async () => {
    if (!user?.currentBusinessId || !order) return;
    if (!order.customerPhone) {
      await showAlert({
        type: 'warning',
        message: 'El cliente no tiene número de teléfono registrado.'
      });
      return;
    }

    const businessName = user?.memberships?.[0]?.businessName || 'Taller de Reparación';
    const message = buildWhatsAppNotificationMessage({
      businessName,
      customerName: order.customerName,
      brand: order.device.brand,
      model: order.device.model,
      folio: order.folio,
      balanceDue: order.balanceDue,
    });

    const waLink = generateWhatsAppLink(order.customerPhone, message);

    // Open link in new tab safely
    if (typeof window !== 'undefined') {
      window.open(waLink, '_blank', 'noopener,noreferrer');
    }

    // Record in immutable history
    await recordWhatsAppNoticeOpened(
      user.currentBusinessId,
      order.id,
      user.uid,
      user.displayName || user.email || 'Personal'
    );
    setIsWhatsAppModalOpen(false);
    await loadOrderData();
  };

  const isClosed = order.status === 'ENTREGADO' || order.status === 'CANCELADO';
  const hasPendingBalance = order.balanceDue > 0;

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      {/* Top Breadcrumb & Status */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-text-secondary">
            <Link href="/admin/service-orders" className="hover:text-foreground transition">
              {t('nav.serviceOrders')}
            </Link>
            <span>/</span>
            <span className="font-mono text-primary font-medium">{order.folio}</span>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl md:text-3xl font-heading font-bold text-foreground">
              {order.device.brand} {order.device.model}
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/5 border border-border text-primary font-mono">
              {order.folio}
            </span>
          </div>
        </div>

        {/* Public Tracking Pill */}
        <div className="flex items-center gap-2 bg-card border border-border/80 px-3.5 py-2 rounded-xl text-xs">
          <span className="text-text-secondary">{t('tracking.portalTitle')}:</span>
          <button
            onClick={handleCopyLink}
            className="flex items-center gap-1.5 text-primary hover:underline font-mono"
            title={t('serviceOrders.copyTrackingLink')}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
            </svg>
            {copiedLink ? t('serviceOrders.linkCopied') : t('serviceOrders.copyTrackingLink')}
          </button>
          <button
            onClick={handleRegenerateToken}
            disabled={actionLoading}
            className="text-text-secondary hover:text-foreground ml-1"
            title="Regenerar token de seguridad"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>

        {/* Thermal Ticket Print Button */}
        <button
          type="button"
          onClick={() => setIsTicketModalOpen(true)}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold text-background bg-primary hover:bg-primary/90 transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          title="Ver e imprimir ticket térmico de Nota de Servicio"
        >
          <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
          </svg>
          Imprimir Ticket
        </button>

        {/* PDF Download Button */}
        <button
          onClick={async () => {
            try {
              const token = await auth.currentUser?.getIdToken();
              if (!token) return;
              const url = `/api/service-orders/${encodeURIComponent(order.id)}/pdf?businessId=${encodeURIComponent(order.businessId)}`;
              const res = await fetch(url, {
                method: 'GET',
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              });
              if (!res.ok) {
                throw new Error('No fue posible descargar el PDF.');
              }
              const blob = await res.blob();
              const objectUrl = URL.createObjectURL(blob);
              window.open(objectUrl, '_blank', 'noopener,noreferrer');
              setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
            } catch (err) {
              console.error('Error generating PDF:', err);
            }
          }}
          className="px-3.5 py-2 rounded-xl text-xs font-medium text-foreground bg-white/5 hover:bg-white/10 border border-border transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          title="Descargar o imprimir Nota de Remisión en PDF"
        >
          <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Nota PDF
        </button>
      </div>

      {/* LIFECYCLE PROGRESS BAR & ACTIONS */}
      <div className="p-6 rounded-2xl bg-card border border-border space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="space-y-1">
            <span className="text-xs font-semibold tracking-wider uppercase text-text-secondary">
              {language === 'en' ? 'Service Progress' : 'Progreso del Servicio'}
            </span>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="text-lg font-bold text-foreground">
                {language === 'en' ? 'Current status: ' : 'Estado actual: '}
                <span className="text-primary uppercase tracking-wide">{order.status}</span>
              </div>
              {order.status === 'LISTO' && (
                <span
                  className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold flex items-center gap-1 border ${
                    calculatePickupWaitingPeriod(order.readyAt).isExpired
                      ? 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
                      : calculatePickupWaitingPeriod(order.readyAt).urgencyLevel === 'URGENT'
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-white/5 border-white/10 text-primary'
                  }`}
                >
                  ⏳ {calculatePickupWaitingPeriod(order.readyAt).badgeLabel}
                </span>
              )}
            </div>
          </div>

          {/* Contextual Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {order.status === 'RECIBIDO' && (
              <button
                onClick={() => handleStatusChange('EN_PROCESO')}
                disabled={actionLoading}
                className="px-4 py-2 rounded-xl text-xs font-medium text-black bg-primary hover:bg-primary/90 transition shadow-sm shadow-primary/20"
              >
                {language === 'en' ? 'Start Repair' : 'Iniciar Reparación'}
              </button>
            )}

            {order.status === 'EN_PROCESO' && (
              <button
                onClick={() => handleStatusChange('LISTO')}
                disabled={actionLoading}
                className="px-4 py-2 rounded-xl text-xs font-medium text-black bg-primary hover:bg-primary/90 transition shadow-sm shadow-primary/20"
              >
                {language === 'en' ? 'Mark as Ready' : 'Marcar como Listo'}
              </button>
            )}

            {order.status === 'LISTO' && (
              <>
                <button
                  onClick={() => setIsPickupNoticeModalOpen(true)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 transition flex items-center gap-1.5 shadow-sm"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0012.04 2z" />
                  </svg>
                  Notificar Cliente (Avisos 30 Días)
                </button>

                <button
                  onClick={() => handleStatusChange('ENTREGADO')}
                  disabled={actionLoading || hasPendingBalance}
                  className={`px-4 py-2 rounded-xl text-xs font-medium transition ${
                    hasPendingBalance
                      ? 'bg-white/5 border border-border text-text-secondary cursor-not-allowed'
                      : 'bg-emerald-500 hover:bg-emerald-600 text-black shadow-lg shadow-emerald-500/20 font-semibold'
                  }`}
                  title={
                    hasPendingBalance
                      ? `No se puede entregar: Saldo pendiente de $${order.balanceDue.toFixed(2)}`
                      : 'Entregar equipo y activar garantía'
                  }
                >
                  {language === 'en' ? 'Deliver Device' : 'Entregar Equipo'}
                </button>
              </>
            )}

            {!isClosed && (
              <button
                onClick={() => setIsCancelModalOpen(true)}
                disabled={actionLoading}
                className="px-3.5 py-2 rounded-xl text-xs text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition"
              >
                {t('serviceOrders.cancelOrder')}
              </button>
            )}
          </div>
        </div>

        {/* Balance Warning Banner if LISTO with balance */}
        {order.status === 'LISTO' && hasPendingBalance && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-center justify-between gap-3">
            <span>
              <strong>{language === 'en' ? 'Attention:' : 'Atención:'}</strong> {language === 'en' ? 'To deliver the device to the customer, the remaining balance must be settled: ' : 'Para entregar el equipo al cliente, se debe liquidar el saldo pendiente de '}
              <strong>${order.balanceDue.toFixed(2)}</strong>.
            </span>
            <button
              onClick={() => setIsPaymentModalOpen(true)}
              className="px-3 py-1 rounded-lg bg-amber-400 text-black font-semibold text-xs whitespace-nowrap hover:bg-amber-300 transition"
            >
              {t('serviceOrders.registerPayment')}
            </button>
          </div>
        )}

        {/* 30-Day Expired Abandonment Banner if LISTO */}
        {order.status === 'LISTO' && calculatePickupWaitingPeriod(order.readyAt).isExpired && (
          <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">⚠️</span>
              <div>
                <strong className="text-white block font-heading text-sm">
                  Plazo de Resguardo de 30 Días Vencido ({calculatePickupWaitingPeriod(order.readyAt).daysWaiting} días en taller)
                </strong>
                El equipo ha causado abandono voluntario conforme a las Políticas y Términos aceptados al ingresar. El taller está facultado para vender este bien mueble para recuperar refacciones y almacenaje.
              </div>
            </div>
            <button
              onClick={() => setIsPickupNoticeModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition shadow-lg shadow-rose-600/30 shrink-0"
            >
              Gestionar Venta por Abandono
            </button>
          </div>
        )}

        {/* Abandoned Notice Banner */}
        {order.status === 'ABANDONADO' && (
          <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs space-y-1">
            <div className="flex items-center gap-2 font-bold text-sm text-rose-300">
              <span>🏛️</span>
              <span>Equipo Declarado en Abandono Legal para Venta (Recuperación de Ganancias)</span>
            </div>
            <p className="leading-relaxed opacity-90">
              {order.abandonReason ||
                'Vencimiento de 30 días naturales de espera sin recolección ni liquidación del bien. El establecimiento está plenamente facultado para enajenar este equipo o aprovechar sus componentes a fin de cubrir los costos incurridos.'}
            </p>
          </div>
        )}

        {/* Step indicator */}
        <div className="grid grid-cols-4 gap-2 pt-2">
          {(['RECIBIDO', 'EN_PROCESO', 'LISTO', 'ENTREGADO'] as ServiceOrderStatus[]).map(
            (stepStatus, idx) => {
              const stepIndex = ['RECIBIDO', 'EN_PROCESO', 'LISTO', 'ENTREGADO'].indexOf(order.status);
              const isPast = stepIndex >= idx && order.status !== 'CANCELADO';
              const isCurrent = order.status === stepStatus;

              return (
                <div key={stepStatus} className="space-y-1.5">
                  <div
                    className={`h-2 rounded-full transition ${
                      order.status === 'CANCELADO'
                        ? 'bg-rose-500/30'
                        : isCurrent
                        ? 'bg-primary shadow-sm shadow-primary/50'
                        : isPast
                        ? 'bg-primary/50'
                        : 'bg-white/10'
                    }`}
                  />
                  <span
                    className={`text-[11px] block text-center font-medium ${
                      isCurrent
                        ? 'text-primary'
                        : isPast
                        ? 'text-foreground'
                        : 'text-text-secondary/60'
                    }`}
                  >
                    {stepStatus === 'RECIBIDO' && `1. ${t('serviceOrders.statusReceived')}`}
                    {stepStatus === 'EN_PROCESO' && `2. ${t('serviceOrders.statusInProgress')}`}
                    {stepStatus === 'LISTO' && `3. ${t('serviceOrders.statusReady')}`}
                    {stepStatus === 'ENTREGADO' && `4. ${t('serviceOrders.statusDelivered')}`}
                  </span>
                </div>
              );
            }
          )}
        </div>
      </div>

      {/* 2-COLUMN MAIN CONTENT */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN (2/3) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Tarjeta de Bien o Equipo y Recepción */}
          <div className="p-6 rounded-2xl bg-card border border-border space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-2">
                <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                {order.device.type ? `${order.device.type} en Servicio` : t('serviceOrders.deviceDetails')}
              </h3>
              {order.customerSignature ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  Firmado digitalmente
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                  Firma digital pendiente
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <span className="text-text-secondary block">Bien / Tipo:</span>
                <span className="font-medium text-foreground">
                  {order.device.type || 'Equipo general'}
                </span>
              </div>
              <div>
                <span className="text-text-secondary block">Marca / Modelo:</span>
                <span className="font-medium text-foreground">
                  {order.device.brand} {order.device.model}
                </span>
              </div>
              <div>
                <span className="text-text-secondary block">Color:</span>
                <span className="font-medium text-foreground">{order.device.color}</span>
              </div>
              <div>
                <span className="text-text-secondary block">{order.device.identifierLabel || 'IMEI / Serie / ID'}:</span>
                <span className="font-mono font-medium text-foreground">{order.device.imeiOrSerial}</span>
              </div>
              <div>
                <span className="text-text-secondary block">Accesorios entregados:</span>
                <span className="font-medium text-foreground">{order.device.accessories}</span>
              </div>
              <div>
                <span className="text-text-secondary block">Garantía:</span>
                <span className="font-medium text-primary">{order.warrantyDays} días desde entrega</span>
              </div>
              {order.deliveredAt && (
                <div>
                  <span className="text-text-secondary block">Fecha de entrega:</span>
                  <span className="font-medium text-emerald-400">
                    {order.deliveredAt.toLocaleDateString?.() || String(order.deliveredAt)}
                  </span>
                </div>
              )}
            </div>

            {order.customerSignature && order.customerSignature.startsWith('data:image/') && (
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between text-xs">
                <div>
                  <span className="text-text-secondary block text-[11px]">Firma de conformidad del cliente:</span>
                  <strong className="text-foreground">{order.signedByUserName || order.customerName}</strong>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={order.customerSignature}
                  alt="Firma del cliente"
                  className="h-9 max-w-[120px] object-contain filter invert"
                />
              </div>
            )}

            <div className="border-t border-border/50 pt-3 space-y-2 text-xs">
              <div>
                <span className="text-text-secondary block">Condición física al recibir:</span>
                <p className="text-foreground mt-0.5">{order.device.condition}</p>
              </div>
              <div>
                <span className="text-text-secondary block">Falla reportada:</span>
                <p className="text-foreground mt-0.5 font-medium">{order.device.problemDescription}</p>
              </div>
              {order.device.observations && (
                <div>
                  <span className="text-text-secondary block">Observaciones internas:</span>
                  <p className="text-text-secondary/90 mt-0.5 italic">{order.device.observations}</p>
                </div>
              )}
            </div>
          </div>

          {/* Piezas del Inventario (Refacciones Usadas) */}
          <div className="p-6 rounded-2xl bg-card border border-border space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-2">
                  <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                  </svg>
                  {t('serviceOrders.partsUsed')}
                </h3>
                <p className="text-xs text-text-secondary mt-0.5">
                  Piezas consumidas en la reparación (descuentan stock automáticamente).
                </p>
              </div>

              {!isClosed && (
                <button
                  onClick={() => setIsPartModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-black bg-primary hover:bg-primary/90 transition shadow-sm"
                >
                  + Agregar Pieza
                </button>
              )}
            </div>

            {order.parts && order.parts.length > 0 ? (
              <div className="divide-y divide-border/50">
                {order.parts.map((p) => {
                  const costItem = financials?.partsCost?.find((c) => c.productId === p.productId);

                  return (
                    <div key={p.productId} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-medium text-foreground">{p.productName}</div>
                        <div className="text-text-secondary text-[11px]">
                          Cantidad: <strong className="text-foreground">{p.quantity}</strong> | Por:{' '}
                          {p.addedByName}
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        {isOwnerOrAdmin && costItem && (
                          <div className="text-right">
                            <span className="text-text-secondary text-[10px] block">Costo interno:</span>
                            <span className="font-mono text-text-secondary font-medium">
                              ${costItem.totalCost.toFixed(2)}
                            </span>
                          </div>
                        )}

                        {!isClosed && (
                          <button
                            onClick={() => handleRemovePart(p.productId, p.quantity)}
                            disabled={actionLoading}
                            className="p-1.5 rounded-lg text-text-secondary hover:text-rose-400 hover:bg-rose-500/10 transition"
                            title="Devolver al inventario"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-background border border-border/50 text-center text-xs text-text-secondary">
                {t('serviceOrders.noPartsUsed')}
              </div>
            )}

            {/* Admin Financial Metric (Confidential) */}
            {isOwnerOrAdmin && financials && financials.totalPartsCost > 0 && (
              <div className="p-3.5 rounded-xl bg-white/5 border border-border flex items-center justify-between text-xs">
                <div>
                  <span className="text-text-secondary block">Costo total de piezas:</span>
                  <span className="font-mono font-medium text-foreground">
                    ${financials.totalPartsCost.toFixed(2)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-text-secondary block">Utilidad neta estimada:</span>
                  <span className="font-mono font-bold text-emerald-400">
                    ${financials.netProfit.toFixed(2)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Historial Inmutable de Auditoría */}
          <div className="p-6 rounded-2xl bg-card border border-border space-y-4">
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-2">
              <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Historial de Eventos (Inmutable)
            </h3>

            <div className="space-y-3 relative before:absolute before:inset-0 before:left-3 before:w-0.5 before:bg-border/60">
              {order.history &&
                order.history.map((evt) => {
                  const dateStr =
                    evt.timestamp?.toDate?.()?.toLocaleString() ||
                    (evt.timestamp instanceof Date ? evt.timestamp.toLocaleString() : '');

                  return (
                    <div key={evt.id} className="flex items-start gap-4 text-xs relative pl-6">
                      <div className="absolute left-1.5 top-1 w-3 h-3 rounded-full bg-card border-2 border-primary"></div>
                      <div className="flex-1 space-y-0.5">
                        <div className="font-medium text-foreground">{evt.description}</div>
                        <div className="text-text-secondary text-[11px]">
                          Por: {evt.byUserName} {dateStr ? `• ${dateStr}` : ''}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (1/3) */}
        <div className="space-y-6">
          {/* Asignación de Técnico */}
          <div className="p-5 rounded-2xl bg-card border border-border space-y-3">
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
              Técnico Asignado
            </h3>

            <div className="flex items-center justify-between">
              <div>
                <span className="font-medium text-foreground text-sm block">
                  {order.assignedTechName || 'Sin técnico asignado'}
                </span>
                <span className="text-[11px] text-text-secondary">
                  {order.assignedTechName ? 'Responsable del diagnóstico' : 'Pendiente de tomar'}
                </span>
              </div>

              {!isClosed && (
                <div>
                  {order.assignedTechId === user?.uid ? (
                    <button
                      onClick={() => handleAssignTech(null, null)}
                      disabled={actionLoading}
                      className="px-2.5 py-1 text-xs text-text-secondary hover:text-rose-400 border border-border rounded-lg transition"
                    >
                      Soltar
                    </button>
                  ) : (
                    <button
                      onClick={() =>
                        handleAssignTech(
                          user?.uid || '',
                          user?.displayName || user?.email || 'Técnico'
                        )
                      }
                      disabled={actionLoading}
                      className="px-2.5 py-1 text-xs text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 rounded-lg transition"
                    >
                      Tomar orden
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Admin Select to reassign */}
            {!isClosed && hasManageStaffPermission && employees.length > 0 && (
              <div className="pt-2 border-t border-border/50">
                <label className="block text-[11px] text-text-secondary mb-1.5">
                  {language === 'en' ? 'Reassign to member:' : 'Reasignar a otro miembro:'}
                </label>
                <CustomSelect
                  value={order.assignedTechId || ''}
                  onChange={(techId) => {
                    const techEmp = employees.find((emp) => emp.uid === techId);
                    handleAssignTech(techId || null, techEmp?.displayName || null);
                  }}
                  placeholder={language === 'en' ? '-- Unassigned --' : '-- Sin asignar --'}
                  options={[
                    { value: '', label: language === 'en' ? '-- Unassigned --' : '-- Sin asignar --' },
                    ...employees
                      .filter((e) => e.isActive)
                      .map((emp) => ({
                        value: emp.uid,
                        label: `${emp.displayName} (${emp.role})`
                      }))
                  ]}
                  size="sm"
                />
              </div>
            )}
          </div>

          {/* Cliente */}
          <div className="p-5 rounded-2xl bg-card border border-border space-y-3">
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
              Cliente
            </h3>
            <div className="space-y-1.5 text-xs">
              <div className="font-semibold text-foreground text-sm">{order.customerName}</div>
              {order.customerPhone && (
                <div className="text-text-secondary flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                  {order.customerPhone}
                </div>
              )}
              {order.customerEmail && (
                <div className="text-text-secondary flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  {order.customerEmail}
                </div>
              )}
              <div className="pt-1">
                {order.consentWhatsApp ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                    ✓ Notificaciones automáticas activas (WhatsApp, Chat y App)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-text-secondary">
                    Sin consentimiento de notificaciones
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Resumen Financiero y Abonos */}
          <div className="p-5 rounded-2xl bg-card border border-border space-y-4">
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
              {t('serviceOrders.financialSummary')}
            </h3>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-text-secondary">{t('serviceOrders.totalQuotedLabel')}</span>
                <span className="font-mono font-semibold text-foreground">
                  ${order.totalQuoted?.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-secondary">{t('serviceOrders.totalPaidLabel')}</span>
                <span className="font-mono font-medium text-emerald-400">
                  ${order.amountPaid?.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-border/50 text-sm">
                <span className="font-medium text-foreground">{t('serviceOrders.balanceDueLabel')}</span>
                <span
                  className={`font-mono font-bold ${
                    hasPendingBalance ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  ${order.balanceDue?.toFixed(2)}
                </span>
              </div>
            </div>

            {!isClosed && hasPendingBalance && (
              <button
                onClick={() => setIsPaymentModalOpen(true)}
                className="w-full py-2.5 rounded-xl text-xs font-semibold text-black bg-primary hover:bg-primary/90 transition shadow-sm"
              >
                + {t('serviceOrders.registerPayment')}
              </button>
            )}

            {/* Lista de Pagos / Anticipos */}
            <div className="pt-2 border-t border-border/50 space-y-2">
              <span className="text-[11px] font-medium text-text-secondary block">
                {t('serviceOrders.paymentsHistory')}
              </span>
              {order.payments && order.payments.length > 0 ? (
                <div className="space-y-1.5 divide-y divide-border/30">
                  {order.payments.map((pay) => (
                    <div key={pay.id} className="pt-1.5 flex justify-between items-center text-xs">
                      <div>
                        <span className="font-medium text-foreground block">
                          {pay.type === 'DEPOSIT' && 'Anticipo'}
                          {pay.type === 'PAYMENT' && 'Abono'}
                          {pay.type === 'REFUND' && 'Reembolso'} ({pay.paymentMethod})
                        </span>
                        <span className="text-[10px] text-text-secondary">Por: {pay.registeredByName}</span>
                      </div>
                      <span
                        className={`font-mono font-semibold ${
                          pay.type === 'REFUND' ? 'text-rose-400' : 'text-foreground'
                        }`}
                      >
                        {pay.type === 'REFUND' ? '-' : '+'}${pay.amount.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-text-secondary/60 italic">Sin pagos registrados</span>
              )}
            </div>
          </div>

          {/* Marco Legal y Cláusula de Abandono */}
          <div className="p-5 rounded-2xl bg-card border border-border space-y-2.5">
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider flex items-center justify-between">
              <span>Marco Legal y Póliza</span>
              <span className="text-[10px] font-mono text-primary font-bold">
                v{order.termsVersion || '2026.1'}
              </span>
            </h3>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                <span>✓</span>
                <span>Términos y Cláusula de Abandono (30 días)</span>
              </div>
              <p className="text-[11px] text-text-secondary leading-snug">
                El cliente aceptó la Póliza de Garantía de 30 días y la Cláusula de Retención/Venta en caso de no retirar el equipo transcurridos 30 días naturales.
              </p>
              <button
                type="button"
                onClick={() => setIsTermsModalOpen(true)}
                className="text-xs text-primary hover:underline font-semibold pt-1 block"
              >
                Consultar términos y políticas completas ↗
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL: AGREGAR PIEZA DE INVENTARIO */}
      {isPartModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border p-5 sm:p-6 rounded-2xl max-w-md w-full space-y-4 max-h-[90dvh] overflow-y-auto custom-scrollbar">
            <h3 className="text-lg font-heading font-semibold text-foreground">
              Agregar Pieza de Inventario
            </h3>
            <p className="text-xs text-text-secondary">
              Selecciona una refacción activa para descontar stock y asignarla al servicio.
            </p>

            <form onSubmit={handleAddPart} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {language === 'en' ? 'Product / Spare Part *' : 'Producto / Refacción *'}
                </label>
                <CustomSelect
                  value={selectedProductId}
                  onChange={setSelectedProductId}
                  placeholder={language === 'en' ? '-- Select a part --' : '-- Selecciona una pieza --'}
                  options={[
                    { value: '', label: language === 'en' ? '-- Select a part --' : '-- Selecciona una pieza --' },
                    ...products
                      .filter((p) => p.isActive && p.stock > 0)
                      .map((p) => ({
                        value: p.id!,
                        label: `${p.name} (Stock: ${p.stock}) - $${p.price.toFixed(2)}`
                      }))
                  ]}
                  searchable
                  searchPlaceholder={language === 'en' ? 'Search spare part...' : 'Buscar refacción...'}
                  size="sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">
                  Cantidad a utilizar *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={partQuantity}
                  onChange={(e) => setPartQuantity(parseInt(e.target.value) || 1)}
                  className="w-full px-3 py-2 bg-background border border-border rounded-xl text-foreground font-mono text-xs focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPartModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs text-text-secondary hover:text-foreground"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !selectedProductId}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-black bg-primary hover:bg-primary/90 disabled:opacity-50"
                >
                  Agregar y Descontar Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRAR ABONO */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border p-5 sm:p-6 rounded-2xl max-w-md w-full space-y-4 max-h-[90dvh] overflow-y-auto custom-scrollbar">
            <h3 className="text-lg font-heading font-semibold text-foreground">
              Registrar Abono
            </h3>
            <p className="text-xs text-text-secondary">
              Saldo pendiente actual: <strong>${order.balanceDue?.toFixed(2)}</strong>. Se sumará al turno de caja abierto.
            </p>

            <form onSubmit={handleAddPayment} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">
                  Monto del abono ($) *
                </label>
                <input
                  type="number"
                  step="0.50"
                  min="0.50"
                  max={order.balanceDue}
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 bg-background border border-border rounded-xl text-foreground font-mono text-sm focus:outline-none focus:border-primary font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">
                  Método de pago
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['CASH', 'CARD', 'TRANSFER'] as ServiceOrderPaymentMethod[]).map((m) => (
                    <button
                      type="button"
                      key={m}
                      onClick={() => setPaymentMethod(m)}
                      className={`py-2 rounded-xl text-xs font-medium border ${
                        paymentMethod === m
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-background border-border text-text-secondary'
                      }`}
                    >
                      {m === 'CASH' ? 'Efectivo' : m === 'CARD' ? 'Tarjeta' : 'Transf.'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">
                  Nota del abono (opcional)
                </label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Ej. Pago con billete de 500"
                  className="w-full px-3 py-2 bg-background border border-border rounded-xl text-foreground text-xs focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs text-text-secondary hover:text-foreground"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !paymentAmount}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-black bg-primary hover:bg-primary/90 disabled:opacity-50"
                >
                  Confirmar Cobro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: AVISO ASISTIDO WHATSAPP */}
      {isWhatsAppModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border p-5 sm:p-6 rounded-2xl max-w-md w-full space-y-4 max-h-[90dvh] overflow-y-auto custom-scrollbar">
            <h3 className="text-lg font-heading font-semibold text-foreground flex items-center gap-2">
              <span className="text-emerald-400">Aviso por WhatsApp</span>
            </h3>

            {!order.customerPhone ? (
              <p className="text-xs text-rose-400">
                El cliente no cuenta con número de teléfono registrado para enviar aviso.
              </p>
            ) : !order.consentWhatsApp ? (
              <p className="text-xs text-amber-400">
                El cliente no otorgó consentimiento de aviso por WhatsApp al momento de la recepción.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-text-secondary">
                  Se abrirá WhatsApp con el mensaje predefinido para{' '}
                  <strong className="text-foreground">{order.customerName}</strong> ({order.customerPhone}).
                </p>

                <div className="p-3.5 rounded-xl bg-background border border-border text-xs text-foreground italic space-y-1">
                  &quot;
                  {buildWhatsAppNotificationMessage({
                    businessName: user?.memberships?.[0]?.businessName || 'Taller',
                    customerName: order.customerName,
                    brand: order.device.brand,
                    model: order.device.model,
                    folio: order.folio,
                    balanceDue: order.balanceDue,
                  })}
                  &quot;
                </div>

                <p className="text-[11px] text-text-secondary/80">
                  Nota: Esta acción registrará en el historial inmutable que el aviso fue abierto por el personal. No realiza envío robotizado automático.
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsWhatsAppModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs text-text-secondary hover:text-foreground"
              >
                Cerrar
              </button>
              {order.customerPhone && order.consentWhatsApp && (
                <button
                  type="button"
                  onClick={handleOpenWhatsAppNotice}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-black bg-emerald-400 hover:bg-emerald-300 transition shadow-sm"
                >
                  Abrir WhatsApp y Registrar
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CANCELACIÓN DE ORDEN */}
      {isCancelModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-rose-500/40 p-5 sm:p-6 rounded-2xl max-w-md w-full space-y-4 max-h-[90dvh] overflow-y-auto custom-scrollbar">
            <h3 className="text-lg font-heading font-semibold text-rose-400">
              Cancelar Orden de Servicio
            </h3>
            <p className="text-xs text-text-secondary">
              Esta acción es definitiva. Lo cobrado hasta el momento (${order.amountPaid.toFixed(2)}) se devolverá al turno de caja.
            </p>

            <form onSubmit={handleCancelOrder} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">
                  Motivo de cancelación * (obligatorio)
                </label>
                <textarea
                  required
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ej. El cliente decidió no reparar, costo de refacción inviable, etc."
                  className="w-full px-3 py-2 bg-background border border-border rounded-xl text-foreground text-xs focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>

              {order.parts && order.parts.length > 0 && (
                <label className="flex items-start gap-2.5 text-xs text-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={returnPartsOnCancel}
                    onChange={(e) => setReturnPartsOnCancel(e.target.checked)}
                    className="mt-0.5 rounded text-primary focus:ring-0 bg-background border-border"
                  />
                  <span>Regresar automáticamente las refacciones usadas al inventario disponible.</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCancelModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs text-text-secondary hover:text-foreground"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !cancelReason.trim()}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50"
                >
                  Confirmar Cancelación
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NOTIFICACIÓN Y CONTROL DE 30 DÍAS DE RESGUARDO */}
      {isPickupNoticeModalOpen && (
        <OrderPickupNotificationModal
          isOpen={isPickupNoticeModalOpen}
          onClose={() => setIsPickupNoticeModalOpen(false)}
          order={order}
          businessName={user?.memberships?.[0]?.businessName || 'Taller'}
          userId={user?.uid || ''}
          userName={user?.displayName || user?.email || 'Personal de taller'}
          onOrderUpdated={loadOrderData}
        />
      )}

      {/* MODAL: TÉRMINOS Y POLÍTICAS LEGALES */}
      <TermsAndPoliciesModal
        isOpen={isTermsModalOpen}
        onClose={() => setIsTermsModalOpen(false)}
        initialSectionId="abandonment-clause"
      />

      {/* MODAL: TICKET TÉRMICO NOTA DE SERVICIO */}
      <ServiceOrderTicketModal
        isOpen={isTicketModalOpen}
        onClose={() => setIsTicketModalOpen(false)}
        order={order}
        businessName={
          user?.memberships?.find((m) => m.businessId === order.businessId)?.businessName ||
          user?.memberships?.[0]?.businessName ||
          'MAAT'
        }
      />
    </div>
  );
}
