"use client";

import React, { useEffect, useState } from "react";
import {
  AIConfig,
  AIKnowledgeEntry,
  AIUsageRecord,
  CustomerToolName,
  KnowledgeCategory,
  SupportedGeminiModel,
} from "@maat/types";
import { ALL_CUSTOMER_TOOLS, SUPPORTED_GEMINI_MODELS } from "@maat/core";
import {
  deleteAIKnowledgeEntry,
  getAIConfig,
  getAIKnowledgeEntries,
  saveAIConfig,
  subscribeToAIUsage,
  upsertAIKnowledgeEntry,
} from "@/lib/ai-chat";
import { getPlanEntitlements, PlanLimits, PlanType } from "@/lib/subscriptions";
import { hasPermission, Role } from "@/lib/rbac";
import { useTranslation } from "@/context/LanguageContext";
import { CustomSelect } from "@/components/ui/CustomSelect";

interface AISettingsPanelProps {
  businessId: string;
  userUid: string;
  userRole: Role;
  activeConversationsCount: number;
}

const getToolLabels = (isEn: boolean): Record<
  CustomerToolName,
  { label: string; description: string }
> => ({
  searchProducts: {
    label: isEn ? "Product search" : "Búsqueda de productos",
    description: isEn ? "Searches name, SKU, category and attributes in catalog." : "Consulta nombre, SKU, categoría y atributos en el catálogo.",
  },
  getProductDetails: {
    label: isEn ? "Product details" : "Detalles de producto",
    description: isEn ? "Displays public specifications of a product." : "Muestra especificaciones públicas de un producto.",
  },
  checkStock: {
    label: isEn ? "Real-time stock check" : "Verificación de stock en tiempo real",
    description: isEn ? "Verifies live quantities before confirming availability." : "Consulta existencias reales antes de confirmar disponibilidad.",
  },
  getProductPrice: {
    label: isEn ? "Current price lookup" : "Consulta de precios actuales",
    description: isEn ? "Fetches the current price directly from Firestore." : "Obtiene el precio vigente directamente de Firestore.",
  },
  checkCompatibility: {
    label: isEn ? "Compatibility check" : "Verificación de compatibilidad",
    description: isEn ? "Validates registered compatibility between parts and devices." : "Comprueba compatibilidad registrada entre piezas y modelos.",
  },
  searchServices: {
    label: isEn ? "Services search" : "Búsqueda de servicios",
    description: isEn ? "Lists active repair services offered by the business." : "Lista los servicios activos que ofrece el negocio.",
  },
  checkServiceAvailability: {
    label: isEn ? "Service availability" : "Disponibilidad de servicios",
    description: isEn ? "Checks validity and turnaround time for a service." : "Verifica vigencia y tiempos estimados de un servicio.",
  },
  getBusinessInfo: {
    label: isEn ? "Business information" : "Información del negocio",
    description: isEn ? "Provides address, hours, phones, and warranty policies." : "Proporciona dirección, horarios, teléfonos y políticas.",
  },
  requestHumanAssistance: {
    label: isEn ? "Escalate to human support" : "Escalamiento a soporte humano",
    description: isEn ? "Transfers the conversation to an administrator when needed." : "Transfiere la conversación a un administrador cuando se requiere.",
  },
});

const getKnowledgeCategories = (isEn: boolean): Array<{ value: KnowledgeCategory; label: string }> => [
  { value: "policy", label: isEn ? "Commercial policy" : "Política comercial" },
  { value: "warranty", label: isEn ? "Warranties" : "Garantías" },
  { value: "faq", label: isEn ? "Frequently Asked Question (FAQ)" : "Pregunta frecuente (FAQ)" },
  { value: "payment_methods", label: isEn ? "Payment methods" : "Métodos de pago" },
  { value: "shipping", label: isEn ? "Shipping and deliveries" : "Envíos y entregas" },
  { value: "compatibility_guide", label: isEn ? "Compatibility guide" : "Guía de compatibilidad" },
  { value: "promotion", label: isEn ? "Active promotion" : "Promoción vigente" },
  { value: "general", label: isEn ? "General information" : "Información general" },
];

export function AISettingsPanel({
  businessId,
  userUid,
  userRole,
  activeConversationsCount,
}: AISettingsPanelProps) {
  const { t, language } = useTranslation();
  const isEn = language === "en";
  const toolLabels = getToolLabels(isEn);
  const knowledgeCategories = getKnowledgeCategories(isEn);

  const canEdit = hasPermission(userRole, "MANAGE_AI_SETTINGS");

  const [config, setConfig] = useState<AIConfig | null>(null);
  const [knowledge, setKnowledge] = useState<AIKnowledgeEntry[]>([]);
  const [usage, setUsage] = useState<AIUsageRecord | null>(null);
  const [planInfo, setPlanInfo] = useState<{
    plan: PlanType;
    limits: PlanLimits;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Knowledge entry form state
  const [editingKnowledgeId, setEditingKnowledgeId] = useState<string | null>(
    null
  );
  const [kTitle, setKTitle] = useState("");
  const [kCategory, setKCategory] = useState<KnowledgeCategory>("policy");
  const [kContent, setKContent] = useState("");
  const [kTags, setKTags] = useState("");
  const [savingKnowledge, setSavingKnowledge] = useState(false);

  useEffect(() => {
    if (!businessId) return;
    let mounted = true;
    setLoading(true);

    Promise.all([
      getAIConfig(businessId),
      getAIKnowledgeEntries(businessId),
      getPlanEntitlements(businessId),
    ])
      .then(([cfg, kList, pInfo]) => {
        if (!mounted) return;
        setConfig(cfg);
        setKnowledge(kList);
        setPlanInfo(pInfo);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setFeedback({
          type: "error",
          message:
            err?.message || (isEn ? "Unable to load AI configuration." : "No fue posible cargar la configuración de IA."),
        });
        setLoading(false);
      });

    const unsubUsage = subscribeToAIUsage(businessId, (u) => {
      if (mounted) setUsage(u);
    });

    return () => {
      mounted = false;
      unsubUsage();
    };
  }, [businessId, isEn]);

  const handleToggleTool = (tool: CustomerToolName) => {
    if (!config || !canEdit) return;
    const exists = config.enabledTools.includes(tool);
    const updatedTools = exists
      ? config.enabledTools.filter((t) => t !== tool)
      : [...config.enabledTools, tool];
    setConfig({ ...config, enabledTools: updatedTools });
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || !canEdit || savingConfig) return;
    setSavingConfig(true);
    setFeedback(null);

    try {
      const saved = await saveAIConfig(businessId, config, userUid);
      setConfig(saved);
      setFeedback({
        type: "success",
        message: t("chat.savedSuccess"),
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || (isEn ? "Error saving AI settings." : "Error al guardar la configuración de IA."),
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !kTitle.trim() || !kContent.trim() || savingKnowledge) return;
    setSavingKnowledge(true);
    setFeedback(null);

    try {
      const tagsArray = kTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      await upsertAIKnowledgeEntry({
        businessId,
        knowledgeId: editingKnowledgeId || undefined,
        title: kTitle.trim(),
        category: kCategory,
        content: kContent.trim(),
        tags: tagsArray,
        isActive: true,
        actorUid: userUid,
      });

      const refreshed = await getAIKnowledgeEntries(businessId);
      setKnowledge(refreshed);
      setEditingKnowledgeId(null);
      setKTitle("");
      setKContent("");
      setKTags("");
      setFeedback({
        type: "success",
        message: t("chat.knowledgeSavedSuccess"),
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || (isEn ? "Error saving knowledge entry." : "Error al guardar entrada de conocimiento."),
      });
    } finally {
      setSavingKnowledge(false);
    }
  };

  const handleDeleteKnowledge = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteAIKnowledgeEntry(businessId, id);
      setKnowledge((prev) => prev.filter((item) => item.id !== id));
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || (isEn ? "Could not delete entry." : "No se pudo eliminar la entrada."),
      });
    }
  };

  if (loading || !config) {
    return (
      <div className="p-8 text-center text-sm text-text-secondary">
        {isEn
          ? "Loading Firebase AI Logic configuration and business metrics..."
          : "Cargando configuración de Firebase AI Logic y métricas del negocio..."}
      </div>
    );
  }

  const avgResponseTimeSec =
    usage && usage.responseCountForAvg > 0
      ? (usage.totalResponseTimeMs / usage.responseCountForAvg / 1000).toFixed(1)
      : "0.0";

  return (
    <div className="space-y-8 pb-10">
      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-2xl border text-sm flex items-center justify-between ${
            feedback.type === "success"
              ? "bg-primary/10 border-primary/30 text-primary"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline ml-4"
          >
            {t("common.close")}
          </button>
        </div>
      )}

      {/* Usage & Plan Quota Section */}
      <section className="glass-panel rounded-3xl p-6 border border-white/10 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-heading font-bold text-foreground">
              {t("chat.aiUsageSectionTitle", { plan: planInfo?.plan || "FREE" })}
            </h2>
            <p className="text-xs text-text-secondary">
              {t("chat.aiUsageMetricsDesc", { period: usage?.period || (isEn ? "Current month" : "Mes actual") })}
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-primary/15 border border-primary/30 text-primary text-xs font-bold self-start sm:self-auto">
            {t("chat.firebaseAiActiveBadge")}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
            <p className="text-xs text-text-secondary">
              {t("chat.aiRepliesThisMonth")}
            </p>
            <p className="text-2xl font-heading font-bold text-foreground mt-1">
              {usage?.totalAiReplies || 0}{" "}
              <span className="text-xs font-normal text-text-secondary">
                / {planInfo?.limits.monthlyAiReplies || 100}
              </span>
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
            <p className="text-xs text-text-secondary">
              {t("chat.copilotAdminQueries")}
            </p>
            <p className="text-2xl font-heading font-bold text-foreground mt-1">
              {usage?.totalCopilotRequests || 0}{" "}
              <span className="text-xs font-normal text-text-secondary">
                / {planInfo?.limits.monthlyCopilotRequests || 50}
              </span>
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
            <p className="text-xs text-text-secondary">
              {t("chat.toolsExecutedHandoffs")}
            </p>
            <p className="text-2xl font-heading font-bold text-foreground mt-1">
              {usage?.toolExecutionCount || 0}{" "}
              <span className="text-xs font-normal text-text-secondary">
                {t("chat.humanTakeoversCount", { count: usage?.humanTakeoverCount || 0 })}
              </span>
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
            <p className="text-xs text-text-secondary">
              {t("chat.realTokensAndCost")}
            </p>
            <p className="text-2xl font-heading font-bold text-primary mt-1">
              ${(usage?.estimatedCostUsd || 0).toFixed(4)} USD
            </p>
            <p className="text-[11px] text-text-secondary mt-0.5">
              {t("chat.tokensSummaryMeta", {
                tokens: usage?.totalTokens || 0,
                avg: avgResponseTimeSec,
                active: activeConversationsCount,
              })}
            </p>
          </div>
        </div>
      </section>

      {/* Main AI Assistant Settings Form */}
      <form
        onSubmit={handleSaveConfig}
        className="glass-panel rounded-3xl p-6 border border-white/10 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="text-lg font-heading font-bold text-foreground">
              {t("chat.geminiAssistantHeading")}
            </h2>
            <p className="text-xs text-text-secondary">
              {t("chat.geminiAssistantDesc")}
            </p>
          </div>

          <label className="inline-flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enabled}
              disabled={!canEdit}
              onChange={(e) =>
                setConfig({ ...config, enabled: e.target.checked })
              }
              className="w-5 h-5 accent-[#00FFC2] rounded"
            />
            <span className="text-sm font-semibold text-foreground">
              {config.enabled ? t("chat.assistantEnabled") : t("chat.assistantPaused")}
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label
              className="block text-xs font-medium text-text-secondary mb-2"
            >
              {t("chat.modelLabel")} (Firebase AI Logic)
            </label>
            <CustomSelect
              value={config.model}
              disabled={!canEdit}
              onChange={(val) =>
                setConfig({
                  ...config,
                  model: val as SupportedGeminiModel,
                })
              }
              options={SUPPORTED_GEMINI_MODELS.map((m) => ({
                value: m,
                label: m,
              }))}
            />
          </div>

          <div>
            <label
              className="block text-xs font-medium text-text-secondary mb-2"
            >
              {t("chat.primaryLanguageLabel")}
            </label>
            <CustomSelect
              value={config.language}
              disabled={!canEdit}
              onChange={(val) =>
                setConfig({
                  ...config,
                  language: val as "es" | "en",
                })
              }
              options={[
                { value: "es", label: "Español (es)" },
                { value: "en", label: "English (en)" },
              ]}
            />
          </div>

          <div>
            <label
              htmlFor="ai-temperature-input"
              className="block text-xs font-medium text-text-secondary mb-2"
            >
              {t("chat.tempLabel", { temp: config.temperature })}
            </label>
            <input
              id="ai-temperature-input"
              type="range"
              min="0"
              max="1"
              step="0.05"
              disabled={!canEdit}
              value={config.temperature}
              onChange={(e) =>
                setConfig({
                  ...config,
                  temperature: parseFloat(e.target.value),
                })
              }
              className="w-full h-11 accent-[#00FFC2] cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-4 rounded-2xl bg-white/5 border border-white/10 cursor-pointer">
            <input
              type="checkbox"
              checked={config.automaticReplies}
              disabled={!canEdit}
              onChange={(e) =>
                setConfig({ ...config, automaticReplies: e.target.checked })
              }
              className="mt-1 w-4 h-4 accent-[#00FFC2]"
            />
            <div>
              <span className="block text-sm font-semibold text-foreground">
                {t("chat.autoRepliesLabel")}
              </span>
              <span className="block text-xs text-text-secondary mt-0.5">
                {t("chat.autoRepliesDesc")}
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-4 rounded-2xl bg-white/5 border border-white/10 cursor-pointer">
            <input
              type="checkbox"
              checked={
                config.humanIntervention?.autoEscalateOnUncertainty !== false
              }
              disabled={!canEdit}
              onChange={(e) =>
                setConfig({
                  ...config,
                  humanIntervention: {
                    ...config.humanIntervention,
                    autoEscalateOnUncertainty: e.target.checked,
                  },
                })
              }
              className="mt-1 w-4 h-4 accent-[#00FFC2]"
            />
            <div>
              <span className="block text-sm font-semibold text-foreground">
                {t("chat.autoEscalateLabel")}
              </span>
              <span className="block text-xs text-text-secondary mt-0.5">
                {t("chat.autoEscalateDesc")}
              </span>
            </div>
          </label>
        </div>

        <div>
          <label
            htmlFor="ai-business-instructions"
            className="block text-xs font-medium text-text-secondary mb-2"
          >
            {t("chat.businessInstructionsHeading")}
          </label>
          <textarea
            id="ai-business-instructions"
            rows={4}
            disabled={!canEdit}
            value={config.businessInstructions}
            onChange={(e) =>
              setConfig({ ...config, businessInstructions: e.target.value })
            }
            placeholder={t("chat.instructionsPlaceholder")}
            className="w-full bg-input border border-white/10 rounded-2xl p-4 text-sm text-foreground focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>

        <div>
          <h3 className="text-sm font-heading font-semibold text-foreground mb-3">
            {t("chat.authorizedToolsHeading")}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ALL_CUSTOMER_TOOLS.map((toolName) => {
              const info = toolLabels[toolName];
              const isChecked = config.enabledTools.includes(toolName);
              return (
                <label
                  key={toolName}
                  className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-colors ${
                    isChecked
                      ? "bg-primary/10 border-primary/30"
                      : "bg-white/5 border-white/10"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={!canEdit}
                    onChange={() => handleToggleTool(toolName)}
                    className="mt-1 w-4 h-4 accent-[#00FFC2]"
                  />
                  <div>
                    <span className="block text-xs font-semibold text-foreground">
                      {info.label}
                    </span>
                    <span className="block text-[11px] text-text-secondary mt-0.5">
                      {info.description}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {canEdit && (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingConfig}
              className="w-full sm:w-auto sm:min-w-[220px] h-11 px-6 rounded-xl bg-primary text-[#0B0E14] font-bold text-sm hover:opacity-95 transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white flex items-center justify-center text-center shrink-0 cursor-pointer"
            >
              <span className="truncate">
                {savingConfig
                  ? t("chat.savingConfigBtn")
                  : t("chat.saveAiConfig")}
              </span>
            </button>
          </div>
        )}
      </form>

      {/* Dynamic Business Knowledge Base */}
      <section className="glass-panel rounded-3xl p-6 border border-white/10 space-y-6">
        <div>
          <h2 className="text-lg font-heading font-bold text-foreground">
            {t("chat.knowledgeBaseHeading")}
          </h2>
          <p className="text-xs text-text-secondary">
            {t("chat.knowledgeBaseDesc")}
          </p>
        </div>

        {canEdit && (
          <form
            onSubmit={handleSaveKnowledge}
            className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="k-title"
                  className="block text-xs font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center"
                >
                  {t("chat.knowledgeTitleField")}
                </label>
                <input
                  id="k-title"
                  type="text"
                  value={kTitle}
                  onChange={(e) => setKTitle(e.target.value)}
                  placeholder={t("chat.knowledgeTitleHint")}
                  className="w-full min-h-[44px] bg-input border border-white/10 rounded-xl px-3 py-2 text-xs text-foreground focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div>
                <label
                  className="block text-xs font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center"
                >
                  {t("chat.knowledgeCategoryField")}
                </label>
                <CustomSelect
                  value={kCategory}
                  onChange={(val) =>
                    setKCategory(val as KnowledgeCategory)
                  }
                  options={knowledgeCategories.map((cat) => ({
                    value: cat.value,
                    label: cat.label,
                  }))}
                  size="sm"
                />
              </div>

              <div>
                <label
                  htmlFor="k-tags"
                  className="block text-xs font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center"
                >
                  {t("chat.knowledgeTagsField")}
                </label>
                <input
                  id="k-tags"
                  type="text"
                  value={kTags}
                  onChange={(e) => setKTags(e.target.value)}
                  placeholder={t("chat.knowledgeTagsHint")}
                  className="w-full min-h-[44px] bg-input border border-white/10 rounded-xl px-3 py-2 text-xs text-foreground focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="k-content"
                className="block text-xs font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center"
              >
                {t("chat.knowledgeContentField")}
              </label>
              <textarea
                id="k-content"
                rows={3}
                value={kContent}
                onChange={(e) => setKContent(e.target.value)}
                placeholder={t("chat.knowledgeContentHint")}
                className="w-full bg-input border border-white/10 rounded-xl p-3 text-xs text-foreground focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
              {editingKnowledgeId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingKnowledgeId(null);
                    setKTitle("");
                    setKContent("");
                    setKTags("");
                  }}
                  className="w-full sm:w-auto sm:min-w-[120px] h-11 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-foreground flex items-center justify-center text-center shrink-0 transition-colors cursor-pointer"
                >
                  <span className="truncate">{t("chat.cancelEditingBtn")}</span>
                </button>
              )}
              <button
                type="submit"
                disabled={
                  savingKnowledge || !kTitle.trim() || !kContent.trim()
                }
                className="w-full sm:w-auto sm:min-w-[220px] h-11 px-5 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs hover:opacity-95 transition-all disabled:opacity-50 flex items-center justify-center text-center shrink-0 cursor-pointer"
              >
                <span className="truncate">
                  {savingKnowledge
                    ? t("chat.saving")
                    : editingKnowledgeId
                    ? t("chat.updateEntryBtn")
                    : t("chat.addToKnowledgeBtn")}
                </span>
              </button>
            </div>
          </form>
        )}

        {knowledge.length === 0 ? (
          <div className="p-6 rounded-2xl border border-dashed border-white/10 text-center">
            <p className="text-sm font-medium text-foreground">
              {t("chat.noKnowledgeTitle")}
            </p>
            <p className="text-xs text-text-secondary mt-1">
              {t("chat.noKnowledgeSubtitle")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {knowledge.map((entry) => (
              <div
                key={entry.id}
                className="p-4 rounded-2xl bg-white/5 border border-white/10 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-primary/15 text-primary text-[11px] font-semibold uppercase">
                      {entry.category}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKnowledgeId(entry.id);
                            setKTitle(entry.title);
                            setKCategory(entry.category);
                            setKContent(entry.content);
                            setKTags((entry.tags || []).join(", "));
                          }}
                          className="text-xs text-text-secondary hover:text-foreground underline"
                        >
                          {t("chat.editAction")}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteKnowledge(entry.id)}
                          className="text-xs text-red-400 hover:text-red-300 underline"
                        >
                          {t("chat.deleteAction")}
                        </button>
                      </div>
                    )}
                  </div>
                  <h4 className="text-sm font-semibold text-foreground mt-2">
                    {entry.title}
                  </h4>
                  <p className="text-xs text-text-secondary mt-1 whitespace-pre-wrap">
                    {entry.content}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
