"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CashShift } from "@maat/types";
import { openCashShift, closeCashShift } from "@/lib/cash-shifts";
import { hasPermission, Role } from "@/lib/rbac";
import { useTranslation } from "@/context/LanguageContext";

interface CashShiftModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeShift: CashShift | null;
  businessId: string;
  cashierId: string;
  cashierName: string;
  userRole?: Role;
  onShiftUpdated: () => void;
}

export default function CashShiftModal({
  isOpen,
  onClose,
  activeShift,
  businessId,
  cashierId,
  cashierName,
  userRole,
  onShiftUpdated,
}: CashShiftModalProps) {
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [initialAmount, setInitialAmount] = useState("500");
  const [countedCash, setCountedCash] = useState("");
  const [closingNotes, setClosingNotes] = useState("");
  const [showMovements, setShowMovements] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const canManageShifts = hasPermission(userRole, 'MANAGE_CASH_SHIFTS');

  if (!isOpen) return null;

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const amount = parseFloat(initialAmount);
    if (isNaN(amount) || amount < 0) {
      setError(isEn ? "Enter a valid initial cash amount." : "Ingresa un monto inicial válido.");
      return;
    }

    setLoading(true);
    try {
      await openCashShift(businessId, cashierId, cashierName, amount);
      onShiftUpdated();
      onClose();
    } catch (err: any) {
      setError(err.message || (isEn ? "Error opening cash shift." : "Error al abrir turno de caja."));
    } finally {
      setLoading(false);
    }
  };

  const handleCloseShift = async () => {
    if (!activeShift?.id) return;
    setError("");
    setLoading(true);
    try {
      const auditNote = countedCash.trim()
        ? `[${isEn ? 'Counted cash' : 'Efectivo contado'}: $${Number(countedCash).toFixed(2)}] ${closingNotes}`.trim()
        : closingNotes;
      await closeCashShift(businessId, activeShift.id, auditNote);
      onShiftUpdated();
      onClose();
    } catch (err: any) {
      setError(err.message || (isEn ? "Error closing cash shift." : "Error al cerrar turno de caja."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="w-full max-w-md glass-panel rounded-3xl border border-white/10 p-5 sm:p-6 space-y-6 shadow-2xl bg-card max-h-[90dvh] overflow-y-auto custom-scrollbar"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-3">
              <span className="text-2xl p-2 rounded-2xl bg-primary/10 border border-primary/20 text-primary">
                💵
              </span>
              <div>
                <h3 className="text-base font-heading font-bold text-foreground">
                  {isEn ? "Cash Register & Shifts" : "Control de Caja & Turnos"}
                </h3>
                <p className="text-xs text-text-secondary">
                  {activeShift
                    ? (isEn ? "Active Shift in Progress" : "Turno Activo en Curso")
                    : (isEn ? "Open New Register Shift" : "Apertura de Nuevo Turno")}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-white/10 text-text-secondary hover:text-foreground transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>

          {error && (
            <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-xs rounded-xl">
              {error}
            </div>
          )}

          {activeShift ? (
            /* Shift Active Info & Close Option */
            <div className="space-y-4">
              <div className="glass-panel rounded-2xl p-4 border border-white/5 space-y-2.5 bg-background/50">
                <div className="flex justify-between text-xs">
                  <span className="text-text-secondary">{isEn ? "Cashier in Charge:" : "Cajero Responsable:"}</span>
                  <span className="font-semibold text-foreground">{activeShift.cashierName}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-text-secondary">{isEn ? "Starting Cash Drawer:" : "Fondo Inicial:"}</span>
                  <span className="font-semibold text-foreground font-mono">
                    ${Number(activeShift.initialAmount || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-text-secondary">{isEn ? "Shift Sales:" : "Ventas en Turno:"}</span>
                  <span className="font-semibold text-primary font-mono">
                    +${Number(activeShift.salesIncome || 0).toFixed(2)}
                  </span>
                </div>
                <div className="pt-2 border-t border-white/5 flex justify-between text-sm font-bold">
                  <span>{isEn ? "Expected Drawer Balance:" : "Balance Teórico en Caja:"}</span>
                  <span className="text-emerald-400 font-mono">
                    $
                    {(
                      Number(activeShift.initialAmount || 0) +
                      Number(activeShift.salesIncome || 0)
                    ).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Role-based Cash Audit (Manager, Admin, Owner) */}
              {canManageShifts && (
                <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      {isEn ? "📊 Cash Drawer Count & Audit" : "📊 Arqueo y Conteo de Efectivo"}
                    </label>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold">
                      {isEn ? "Audit" : "Auditoría"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-text-secondary">$</span>
                    <input
                      type="number"
                      step="any"
                      placeholder={isEn ? "Physically counted amount..." : "Monto contado físicamente..."}
                      value={countedCash}
                      onChange={(e) => setCountedCash(e.target.value)}
                      className="flex-1 bg-input/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none focus:border-primary font-mono"
                    />
                  </div>
                  {!isNaN(parseFloat(countedCash)) && (
                    <div className="flex justify-between items-center text-xs pt-1 border-t border-white/5">
                      <span className="text-text-secondary">{isEn ? "Count difference:" : "Diferencia de arqueo:"}</span>
                      {(() => {
                        const theoretical = Number(activeShift.initialAmount || 0) + Number(activeShift.salesIncome || 0);
                        const diff = parseFloat(countedCash) - theoretical;
                        if (Math.abs(diff) < 0.01) {
                          return <span className="text-emerald-400 font-bold">{isEn ? "Balanced ($0.00)" : "Cuadrada ($0.00)"}</span>;
                        }
                        if (diff > 0) {
                          return <span className="text-cyan-400 font-bold">{isEn ? "Surplus:" : "Sobrante:"} +${diff.toFixed(2)}</span>;
                        }
                        return <span className="text-rose-400 font-bold">{isEn ? "Shortage:" : "Faltante:"} -${Math.abs(diff).toFixed(2)}</span>;
                      })()}
                    </div>
                  )}

                  {activeShift.movements && activeShift.movements.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowMovements(!showMovements)}
                        className="text-[11px] text-text-secondary hover:text-foreground flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        {showMovements
                          ? (isEn ? "▾ Hide transactions" : "▾ Ocultar movimientos")
                          : (isEn ? `▸ View shift transactions (${activeShift.movements.length})` : `▸ Ver movimientos del turno (${activeShift.movements.length})`)}
                      </button>
                      {showMovements && (
                        <div className="mt-2 max-h-32 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar text-[11px]">
                          {activeShift.movements.map((mov, idx) => (
                            <div key={mov.id || idx} className="flex justify-between p-1.5 rounded-lg bg-black/20 border border-white/5">
                              <span className="text-text-secondary truncate max-w-[200px]">{mov.notes || mov.type}</span>
                              <span className="font-mono font-semibold text-foreground">+${Number(mov.amount).toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-semibold text-text-secondary">
                  {isEn ? "Closing Notes / Audit Notes:" : "Observaciones de Cierre / Arqueo:"}
                </label>
                <textarea
                  placeholder={isEn ? "Audit details, bill breakdown, or handover notes..." : "Detalles de arqueo, billetes contados o notas de cierre..."}
                  value={closingNotes}
                  onChange={(e) => setClosingNotes(e.target.value)}
                  className="w-full bg-input/40 border border-white/10 rounded-xl p-3 text-xs text-foreground focus:outline-none focus:border-primary transition-all resize-none h-20"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-xl border border-white/10 text-xs font-semibold hover:bg-white/5 transition-all cursor-pointer"
                >
                  {isEn ? "Keep Shift Open" : "Continuar Turno"}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCloseShift}
                  className="flex-1 bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? (isEn ? "Closing..." : "Cerrando...")
                    : (isEn ? "Close Register & Shift" : "Realizar Corte de Caja")}
                </button>
              </div>
            </div>
          ) : (
            /* Open Shift Form */
            <form onSubmit={handleOpenShift} className="space-y-4">
              <p className="text-xs text-text-secondary leading-relaxed">
                {isEn
                  ? "To start ringing up sales at the point of sale, record the starting cash amount in your register or drawer."
                  : "Para comenzar a cobrar en el punto de venta, registra el fondo inicial de efectivo con el que abres tu gaveta o caja física."}
              </p>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text-secondary">
                  {isEn ? "Starting Drawer Cash:" : "Fondo Inicial de Caja (Efectivo MXN):"}
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-secondary font-mono text-sm">
                    $
                  </span>
                  <input
                    type="number"
                    step="0.50"
                    min="0"
                    required
                    value={initialAmount}
                    onChange={(e) => setInitialAmount(e.target.value)}
                    className="w-full bg-input/40 border border-white/10 rounded-xl pl-8 pr-4 py-3 text-base font-mono font-bold text-foreground focus:outline-none focus:border-primary transition-all"
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div className="p-3 bg-white/5 rounded-xl text-[11px] text-text-secondary space-y-1 border border-white/5">
                <p><strong>{isEn ? "Cashier:" : "Cajero:"}</strong> {cashierName}</p>
                <p>{isEn
                  ? "The system will automatically record cash sales into this drawer for end-of-shift reconciliation."
                  : "El sistema sumará automáticamente cada venta en efectivo a este fondo inicial para el arqueo de cierre."}</p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-xl border border-white/10 text-xs font-semibold hover:bg-white/5 transition-all cursor-pointer"
                >
                  {isEn ? "Cancel" : "Cancelar"}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 bg-primary text-black py-2.5 rounded-xl text-xs font-bold hover:bg-primary/90 transition-all disabled:opacity-50 shadow-md shadow-primary/20 cursor-pointer"
                >
                  {loading
                    ? (isEn ? "Opening..." : "Abriendo...")
                    : (isEn ? "Open Cash Shift" : "Abrir Turno de Caja")}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
