"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasPermission, Role } from "@/lib/rbac";
import {
  getSuppliers,
  addSupplier,
  updateSupplier,
  deleteSupplier,
  Supplier,
} from "@/lib/suppliers";
import { useAlertModal } from "@/context/AlertModalContext";
import { useTranslation } from "@/context/LanguageContext";

export default function SuppliersPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { showAlert, showConfirm } = useAlertModal();
  const { t, language } = useTranslation();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    contactName: "",
    phone: "",
    email: "",
    address: "",
    category: "Refacciones",
    leadTimeDays: 3,
    notes: "",
  });

  const loadSuppliers = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    try {
      const list = await getSuppliers(user.currentBusinessId);
      setSuppliers(list);
    } catch (err) {
      console.error("Error loading suppliers:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    if (!hasPermission(user.role as Role, 'MANAGE_INVENTORY') && user.role !== 'OWNER') {
      router.push('/admin/pos');
      return;
    }
    loadSuppliers();
  }, [user?.currentBusinessId, user?.role, router]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: "",
      contactName: "",
      phone: "",
      email: "",
      address: "",
      category: language === 'en' ? "Parts" : "Refacciones",
      leadTimeDays: 3,
      notes: "",
    });
    setIsModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setForm({
      name: s.name || "",
      contactName: s.contactName || "",
      phone: s.phone || "",
      email: s.email || "",
      address: s.address || "",
      category: s.category || (language === 'en' ? "Parts" : "Refacciones"),
      leadTimeDays: s.leadTimeDays || 3,
      notes: s.notes || "",
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId || !form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        contactName: form.contactName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        category: form.category.trim(),
        leadTimeDays: Number(form.leadTimeDays) || 1,
        notes: form.notes.trim(),
      };

      if (editing) {
        await updateSupplier(user.currentBusinessId, editing.id, payload);
      } else {
        await addSupplier(user.currentBusinessId, payload);
      }
      setIsModalOpen(false);
      await loadSuppliers();
      await showAlert({
        type: "success",
        message: t('suppliersModule.saveSuccess'),
      });
    } catch (err: any) {
      await showAlert({
        type: "error",
        message: err?.message || t('suppliersModule.saveError'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (supplier: Supplier) => {
    if (!user?.currentBusinessId) return;
    const ok = await showConfirm({
      message: t('suppliersModule.deleteConfirm', { name: supplier.name }),
      isDestructive: true,
    });
    if (!ok) return;
    try {
      await deleteSupplier(user.currentBusinessId, supplier.id);
      await loadSuppliers();
    } catch (err) {
      console.error(err);
    }
  };

  const filtered = suppliers.filter((s) => {
    const q = search.toLowerCase();
    return (
      !q ||
      s.name.toLowerCase().includes(q) ||
      (s.contactName || "").toLowerCase().includes(q) ||
      (s.category || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground">
            {t('suppliersModule.title')}
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            {t('suppliersModule.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="w-full sm:w-auto justify-center bg-primary text-background font-semibold px-5 py-2.5 rounded-xl hover:opacity-90 transition-all flex items-center gap-2 cursor-pointer"
        >
          <span>+</span>
          {t('suppliersModule.newSupplier')}
        </button>
      </div>

      <div className="max-w-md">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('suppliersModule.searchPlaceholder')}
          className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
        />
      </div>

      {loading ? (
        <div className="py-16 text-center text-text-secondary text-sm">
          {t('suppliersModule.loading')}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-panel rounded-2xl border border-white/5 p-12 text-center space-y-3">
          <p className="text-foreground font-semibold">
            {t('suppliersModule.noSuppliers')}
          </p>
          <p className="text-xs text-text-secondary max-w-md mx-auto">
            {t('suppliersModule.noSuppliersDesc')}
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-2 px-4 py-2 rounded-xl bg-primary/15 text-primary border border-primary/30 text-xs font-semibold hover:bg-primary/25 cursor-pointer"
          >
            {t('suppliersModule.newSupplier')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((s) => (
            <div
              key={s.id}
              className="glass-panel rounded-2xl border border-white/10 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-heading font-semibold text-base text-foreground">
                      {s.name}
                    </h3>
                    <span className="inline-block mt-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                      {s.category || (language === 'en' ? "General" : "General")}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-text-secondary bg-white/5 px-2 py-1 rounded-lg">
                    {language === 'en' ? `Lead time: ${s.leadTimeDays || 3}d` : `Entrega: ${s.leadTimeDays || 3}d`}
                  </span>
                </div>

                <div className="text-xs text-text-secondary space-y-1 pt-2">
                  {s.contactName && <p>{language === 'en' ? 'Contact:' : 'Contacto:'} <span className="text-foreground">{s.contactName}</span></p>}
                  {s.phone && <p>{language === 'en' ? 'Phone / WhatsApp:' : 'Tel / WhatsApp:'} <span className="text-foreground font-mono">{s.phone}</span></p>}
                  {s.email && <p>{language === 'en' ? 'Email:' : 'Email:'} <span className="text-foreground">{s.email}</span></p>}
                  {s.address && <p className="line-clamp-2">{language === 'en' ? 'Address:' : 'Dirección:'} {s.address}</p>}
                  {s.notes && <p className="italic text-foreground/80 pt-1">{s.notes}</p>}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/5">
                {s.phone ? (
                  <a
                    href={`https://wa.me/${s.phone.replace(/[^0-9]/g, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-emerald-400 hover:underline"
                  >
                    WhatsApp →
                  </a>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(s)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-foreground cursor-pointer"
                  >
                    {t('common.edit') || (language === 'en' ? 'Edit' : 'Editar')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(s)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                  >
                    {t('common.delete') || (language === 'en' ? 'Delete' : 'Eliminar')}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-card border border-white/10 rounded-2xl shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-white/10 flex items-center justify-between shrink-0">
              <h2 className="text-xl font-heading font-bold text-foreground">
                {editing ? t('suppliersModule.modalEditTitle') : t('suppliersModule.modalCreateTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar modal"
                className="w-9 h-9 rounded-full flex items-center justify-center text-text-secondary hover:text-foreground hover:bg-white/10 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form id="supplier-form" onSubmit={handleSave} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {t('suppliersModule.companyName')}
                </label>
                <input
                  required
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={language === 'en' ? "e.g. FixMobile Parts Wholesaler" : "Ej. Distribuidora FixMobile GDL"}
                  className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1.5">
                    {t('suppliersModule.contactPerson')}
                  </label>
                  <input
                    type="text"
                    value={form.contactName}
                    onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                    className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1.5">
                    {t('suppliersModule.phone')}
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="523312345678"
                    className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1.5">
                    {t('suppliersModule.email')}
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1.5">
                    {t('suppliersModule.leadTimeDays')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={form.leadTimeDays}
                    onChange={(e) =>
                      setForm({ ...form, leadTimeDays: parseInt(e.target.value) || 1 })
                    }
                    className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {t('suppliersModule.category')}
                </label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder={language === 'en' ? "e.g. OLED Screens, Batteries, Tools" : "Ej. Pantallas OLED, Baterías, Herramienta"}
                  className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {t('suppliersModule.address')}
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {t('suppliersModule.notes')}
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full bg-input/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-foreground resize-none focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>
            </form>

            <div className="px-5 py-4 sm:px-6 border-t border-white/10 bg-[#0D121A] flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-full sm:w-auto h-11 px-4 rounded-xl text-xs font-semibold text-text-secondary hover:text-foreground hover:bg-white/5 border border-white/10 sm:border-transparent cursor-pointer"
              >
                {t('suppliersModule.cancel')}
              </button>
              <button
                type="submit"
                form="supplier-form"
                disabled={saving}
                className="w-full sm:w-auto h-11 px-6 rounded-xl bg-primary text-background text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {saving ? t('suppliersModule.saving') : t('suppliersModule.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
