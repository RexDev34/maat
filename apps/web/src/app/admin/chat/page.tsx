"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslation } from "@/context/LanguageContext";
import {
  AIConversation,
  AIMessage,
  ControlMode,
  ConversationStatus,
} from "@maat/types";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasPermission, Role } from "@/lib/rbac";
import { Employee, getEmployees } from "@/lib/staff";
import {
  assignConversationToStaff,
  changeConversationControlMode,
  createCustomerConversation,
  discardPendingAISuggestion,
  markConversationReadByAdmin,
  sendAdminReply,
  submitCustomerMessageAndTriggerAI,
  subscribeToConversationMessages,
  subscribeToConversations,
  updateConversationLifecycleStatus,
} from "@/lib/ai-chat";
import { AdminCopilotPanel } from "@/components/chat/AdminCopilotPanel";
import { AISettingsPanel } from "@/components/chat/AISettingsPanel";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { CustomSelect } from "@/components/ui/CustomSelect";

type InboxFilter =
  | "all"
  | "open"
  | "pending"
  | "ai_active"
  | "human_active"
  | "ai_assisted"
  | "assigned_me";

export default function AdminChatSupportPage() {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const router = useRouter();

  const businessId = user?.currentBusinessId || user?.businessId || "";
  const businessName =
    user?.memberships?.find((m) => m.businessId === businessId)?.businessName ||
    "Mi Negocio";
  const userRole = (user?.role as Role) || "CASHIER";
  const adminName =
    user?.displayName || user?.email?.split("@")[0] || "Administrador";

  const [activeView, setActiveView] = useState<"inbox" | "settings">("inbox");
  const [mobilePane, setMobilePane] = useState<
    "list" | "workspace" | "copilot"
  >("list");
  const [showCopilotDesktop, setShowCopilotDesktop] = useState(true);

  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [inboxError, setInboxError] = useState<string | null>(null);

  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [staffList, setStaffList] = useState<Employee[]>([]);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Composer state
  const [composerMode, setComposerMode] = useState<"ADMIN" | "SIMULATE_CUSTOMER">(
    "ADMIN"
  );
  const [composerText, setComposerText] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [updatingControl, setUpdatingControl] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);

  // New conversation modal state
  const [isNewConvModalOpen, setIsNewConvModalOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newInitialMessage, setNewInitialMessage] = useState("");
  const [creatingConv, setCreatingConv] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    if (!hasPermission(userRole, "MANAGE_CHAT")) {
      router.push("/admin");
    }
  }, [user, userRole, router]);

  useEffect(() => {
    if (!businessId) {
      setLoadingConversations(false);
      return;
    }

    setLoadingConversations(true);
    setInboxError(null);

    const unsub = subscribeToConversations(
      businessId,
      (list) => {
        setConversations(list);
        setLoadingConversations(false);
        setSelectedConversationId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list.length > 0 ? list[0].id : null;
        });
      },
      (err) => {
        setInboxError(
          err.message ||
            "No fue posible sincronizar las conversaciones en tiempo real."
        );
        setLoadingConversations(false);
      }
    );

    getEmployees(businessId)
      .then((emps) => setStaffList(emps.filter((e) => e.isActive !== false)))
      .catch(() => setStaffList([]));

    return () => unsub();
  }, [businessId]);

  const selectedConversation = useMemo(
    () =>
      conversations.find((c) => c.id === selectedConversationId) || null,
    [conversations, selectedConversationId]
  );

  useEffect(() => {
    if (!businessId || !selectedConversationId) {
      setMessages([]);
      return;
    }

    setLoadingMessages(true);
    markConversationReadByAdmin(businessId, selectedConversationId);

    const unsub = subscribeToConversationMessages(
      businessId,
      selectedConversationId,
      (msgs) => {
        setMessages(msgs);
        setLoadingMessages(false);
      },
      () => {
        setLoadingMessages(false);
      }
    );

    return () => unsub();
  }, [businessId, selectedConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedConversation?.pendingSuggestion]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === "open" && c.status !== "open") return false;
      if (filter === "pending" && c.status !== "pending") return false;
      if (filter === "ai_active" && c.controlMode !== "AI_ACTIVE") return false;
      if (filter === "human_active" && c.controlMode !== "HUMAN_ACTIVE")
        return false;
      if (filter === "ai_assisted" && c.controlMode !== "AI_ASSISTED")
        return false;
      if (filter === "assigned_me" && c.assignedAdminId !== user?.uid)
        return false;

      if (!q) return true;
      const haystack = `${c.customerName} ${c.customerEmail || ""} ${
        c.customerPhone || ""
      } ${c.lastMessage}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [conversations, filter, searchQuery, user?.uid]);

  const handleControlModeChange = async (targetMode: ControlMode) => {
    if (!selectedConversation || !user || updatingControl) return;
    setUpdatingControl(true);
    setActionBanner(null);

    try {
      const res = await changeConversationControlMode({
        businessId,
        conversationId: selectedConversation.id,
        targetControlMode: targetMode,
        adminId: user.uid,
        adminName,
      });
      setActionBanner({
        type: "info",
        text: `Modo actualizado a ${res.controlMode} (controlVersion v${res.controlVersion}). Cualquier respuesta previa de IA en vuelo queda invalidada.`,
      });
    } catch (err: any) {
      setActionBanner({
        type: "error",
        text: err?.message || "No se pudo cambiar el modo de control.",
      });
    } finally {
      setUpdatingControl(false);
    }
  };

  const handleAssignStaff = async (targetUid: string) => {
    if (!selectedConversation || !user) return;
    const targetEmp = staffList.find((s) => s.uid === targetUid);
    const targetAdminId = targetUid === "UNASSIGNED" ? null : targetUid;
    const targetAdminName =
      targetUid === "UNASSIGNED"
        ? null
        : targetUid === user.uid
        ? adminName
        : targetEmp?.displayName || "Staff";

    try {
      await assignConversationToStaff({
        businessId,
        conversationId: selectedConversation.id,
        targetAdminId,
        targetAdminName,
        actorUid: user.uid,
        actorName: adminName,
      });
    } catch (err: any) {
      setActionBanner({
        type: "error",
        text: err?.message || "No se pudo actualizar la asignacion.",
      });
    }
  };

  const handleStatusChange = async (nextStatus: ConversationStatus) => {
    if (!selectedConversation || !user) return;
    try {
      await updateConversationLifecycleStatus({
        businessId,
        conversationId: selectedConversation.id,
        targetStatus: nextStatus,
        actorUid: user.uid,
        actorName: adminName,
      });
    } catch (err: any) {
      setActionBanner({
        type: "error",
        text: err?.message || "No se pudo actualizar el estado.",
      });
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedConversation ||
      !user ||
      !composerText.trim() ||
      sendingMessage
    )
      return;

    const text = composerText.trim();
    setSendingMessage(true);
    setActionBanner(null);

    try {
      if (composerMode === "ADMIN") {
        await sendAdminReply({
          businessId,
          conversationId: selectedConversation.id,
          adminId: user.uid,
          adminName,
          content: text,
          takeControl: selectedConversation.controlMode === "AI_ACTIVE",
        });
        setComposerText("");
      } else {
        setComposerText("");
        const res = await submitCustomerMessageAndTriggerAI({
          businessId,
          conversationId: selectedConversation.id,
          customerId: selectedConversation.customerId || user.uid,
          customerName: selectedConversation.customerName,
          content: text,
        });
        if (
          res.aiResponseCommitted &&
          res.aiResponseCommitted.modeResult === "REJECTED_STALE_VERSION"
        ) {
          setActionBanner({
            type: "info",
            text: "Respuesta de IA descartada automaticamente porque la version de control cambio durante la generacion.",
          });
        }
      }
    } catch (err: any) {
      setActionBanner({
        type: "error",
        text: err?.message || "Error al enviar el mensaje.",
      });
    } finally {
      setSendingMessage(false);
    }
  };

  const handleApproveSuggestion = async () => {
    if (
      !selectedConversation?.pendingSuggestion ||
      !user ||
      sendingMessage
    )
      return;
    setSendingMessage(true);
    try {
      await sendAdminReply({
        businessId,
        conversationId: selectedConversation.id,
        adminId: user.uid,
        adminName,
        content: selectedConversation.pendingSuggestion.content,
        fromSuggestionRequestId:
          selectedConversation.pendingSuggestion.requestId,
      });
    } catch (err: any) {
      setActionBanner({
        type: "error",
        text: err?.message || "Error al aprobar y enviar la sugerencia.",
      });
    } finally {
      setSendingMessage(false);
    }
  };

  const handleCreateSimulatedConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !businessId || !newCustomerName.trim() || creatingConv) return;
    setCreatingConv(true);
    setActionBanner(null);

    try {
      const created = await createCustomerConversation({
        businessId,
        customerId: user.uid,
        customerName: newCustomerName.trim(),
        customerPhone: newCustomerPhone.trim(),
        channel: "web",
        initialMessage: newInitialMessage.trim() || undefined,
      });
      setSelectedConversationId(created.id);
      setIsNewConvModalOpen(false);
      setNewCustomerName("");
      setNewCustomerPhone("");
      setNewInitialMessage("");
      setMobilePane("workspace");
    } catch (err: any) {
      setActionBanner({
        type: "error",
        text: err?.message || "No se pudo iniciar la conversacion.",
      });
    } finally {
      setCreatingConv(false);
    }
  };

  const filterButtons: Array<{ id: InboxFilter; label: string }> = [
    { id: "all", label: t('chat.filterAll') },
    { id: "open", label: t('chat.filterOpen') },
    { id: "pending", label: t('chat.filterPending') },
    { id: "ai_active", label: t('chat.filterAiActive') },
    { id: "human_active", label: t('chat.filterHumanActive') },
    { id: "ai_assisted", label: t('chat.filterAiAssisted') },
    { id: "assigned_me", label: t('chat.filterAssignedMe') },
  ];

  return (
    <div className="h-[calc(100vh-7.5rem)] flex flex-col gap-4">
      {/* Top Bar: Title, View Switcher, New Test Conversation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-foreground truncate">
            {t('nav.chatSupport')}
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary truncate mt-0.5">
            {t('chat.copilotSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl bg-white/5 p-1 border border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView("inbox")}
              className={`min-w-[155px] h-10 px-4 rounded-lg text-xs font-semibold transition-all flex items-center justify-center text-center truncate ${
                activeView === "inbox"
                  ? "bg-primary text-[#0B0E14] shadow-sm font-bold"
                  : "text-text-secondary hover:text-foreground hover:bg-white/5"
              }`}
            >
              {t('chat.inbox')} ({conversations.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveView("settings")}
              className={`min-w-[195px] h-10 px-4 rounded-lg text-xs font-semibold transition-all flex items-center justify-center text-center truncate ${
                activeView === "settings"
                  ? "bg-primary text-[#0B0E14] shadow-sm font-bold"
                  : "text-text-secondary hover:text-foreground hover:bg-white/5"
              }`}
            >
              {t('chat.settingsTab')}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsNewConvModalOpen(true)}
            className="min-w-[170px] h-10 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-foreground transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <span>+</span>
            <span className="truncate">{t('chat.newConversation')}</span>
          </button>
        </div>
      </div>

      {actionBanner && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between shrink-0 ${
            actionBanner.type === "error"
              ? "bg-red-500/10 border-red-500/30 text-red-300"
              : "bg-primary/10 border-primary/30 text-primary"
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="ml-3 font-semibold underline"
          >
            {t('common.close')}
          </button>
        </div>
      )}

      {activeView === "settings" ? (
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-1">
          <AISettingsPanel
            businessId={businessId}
            userUid={user?.uid || ""}
            userRole={userRole}
            activeConversationsCount={
              conversations.filter((c) => c.status !== "closed").length
            }
          />
        </div>
      ) : (
        <>
          {/* Mobile Pane Switcher (< lg) */}
          <div className="flex lg:hidden rounded-xl bg-white/5 p-1 border border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setMobilePane("list")}
              className={`flex-1 min-h-[44px] rounded-lg text-xs font-semibold ${
                mobilePane === "list"
                  ? "bg-primary text-[#0B0E14]"
                  : "text-text-secondary"
              }`}
            >
              Bandeja ({filteredConversations.length})
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("workspace")}
              className={`flex-1 min-h-[44px] rounded-lg text-xs font-semibold ${
                mobilePane === "workspace"
                  ? "bg-primary text-[#0B0E14]"
                  : "text-text-secondary"
              }`}
            >
              Chat Activo
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("copilot")}
              className={`flex-1 min-h-[44px] rounded-lg text-xs font-semibold ${
                mobilePane === "copilot"
                  ? "bg-secondary text-white"
                  : "text-text-secondary"
              }`}
            >
              Copiloto Privado
            </button>
          </div>

          {/* 3-Column Responsive Workbench */}
          <div className="flex-1 min-h-0 flex rounded-3xl glass-panel border border-white/10 overflow-hidden">
            {/* Column 1: Conversation Inbox */}
            <div
              className={`w-full lg:w-[340px] xl:w-[360px] shrink-0 border-r border-white/10 flex flex-col bg-background/40 ${
                mobilePane === "list" ? "flex" : "hidden lg:flex"
              }`}
            >
              <div className="p-3.5 border-b border-white/10 space-y-3 shrink-0">
                <div>
                  <label htmlFor="inbox-search" className="sr-only">
                    Buscar conversacion
                  </label>
                  <input
                    id="inbox-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('chat.searchPlaceholder')}
                    className="w-full min-h-[44px] bg-input border border-white/10 rounded-xl px-3.5 py-2 text-xs text-foreground placeholder:text-text-secondary/60 focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  {/* Row 1: 4 equal columns */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {filterButtons.slice(0, 4).map((fb) => (
                      <button
                        key={fb.id}
                        type="button"
                        onClick={() => setFilter(fb.id)}
                        className={`h-8 px-1 rounded-lg text-[11px] font-semibold transition-all flex items-center justify-center text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          filter === fb.id
                            ? "bg-primary text-[#0B0E14] font-bold shadow-sm"
                            : "bg-white/5 text-text-secondary hover:text-foreground hover:bg-white/10"
                        }`}
                        title={fb.label}
                      >
                        <span className="truncate">{fb.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Row 2: 3 equal columns */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {filterButtons.slice(4).map((fb) => (
                      <button
                        key={fb.id}
                        type="button"
                        onClick={() => setFilter(fb.id)}
                        className={`h-8 px-1 rounded-lg text-[11px] font-semibold transition-all flex items-center justify-center text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          filter === fb.id
                            ? "bg-primary text-[#0B0E14] font-bold shadow-sm"
                            : "bg-white/5 text-text-secondary hover:text-foreground hover:bg-white/10"
                        }`}
                        title={fb.label}
                      >
                        <span className="truncate">{fb.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-white/5 custom-scrollbar">
                {loadingConversations ? (
                  <div className="p-6 text-center text-xs text-text-secondary">
                    Sincronizando conversaciones de Firestore...
                  </div>
                ) : inboxError ? (
                  <div className="p-6 text-center space-y-2">
                    <p className="text-xs text-red-300">{inboxError}</p>
                    <p className="text-[11px] text-text-secondary">
                      Verifica tu conexion o permisos de miembro del negocio.
                    </p>
                  </div>
                ) : filteredConversations.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-sm font-medium text-foreground">
                      No hay conversaciones en esta vista
                    </p>
                    <p className="text-xs text-text-secondary">
                      Inicia una conversacion de prueba con el boton superior
                      para verificar las respuestas de Gemini con tu catalogo.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsNewConvModalOpen(true)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs"
                    >
                      Crear Conversacion de Prueba
                    </button>
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const isSelected = conv.id === selectedConversationId;
                    const modeBadge =
                      conv.controlMode === "AI_ACTIVE"
                        ? {
                            label: "IA Activa",
                            cls: "bg-primary/15 text-primary border-primary/30",
                          }
                        : conv.controlMode === "HUMAN_ACTIVE"
                        ? {
                            label: "Humano",
                            cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
                          }
                        : {
                            label: "IA Asistida",
                            cls: "bg-secondary/15 text-secondary border-secondary/30",
                          };

                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => {
                          setSelectedConversationId(conv.id);
                          setMobilePane("workspace");
                        }}
                        className={`w-full text-left p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
                          isSelected
                            ? "bg-primary/10"
                            : "hover:bg-white/5"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm text-foreground truncate">
                                {conv.customerName}
                              </span>
                              {conv.unreadByAdmin > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-primary text-[#0B0E14] font-bold text-[10px]">
                                  {conv.unreadByAdmin}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-text-secondary truncate mt-1">
                              {conv.lastMessage || "Sin mensajes"}
                            </p>
                          </div>

                          <span className="text-[10px] text-text-secondary shrink-0">
                            {conv.lastMessageAt instanceof Date
                              ? conv.lastMessageAt.toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : ""}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${modeBadge.cls}`}
                          >
                            {modeBadge.label} (v{conv.controlVersion})
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-text-secondary uppercase">
                            {conv.status}
                          </span>
                          {conv.assignedAdminName && (
                            <span className="px-2 py-0.5 rounded-md bg-white/5 text-[10px] text-text-secondary truncate max-w-[120px]">
                              Asignado: {conv.assignedAdminName}
                            </span>
                          )}
                          {conv.pendingSuggestion && (
                            <span className="px-2 py-0.5 rounded-md bg-secondary/20 text-secondary text-[10px] font-semibold">
                              Sugerencia pendiente
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Column 2: Active Conversation Workspace */}
            <div
              className={`flex-1 min-w-0 flex flex-col bg-background/20 ${
                mobilePane === "workspace" ? "flex" : "hidden lg:flex"
              }`}
            >
              {!selectedConversation ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <h2 className="text-lg font-heading font-semibold text-foreground">
                    Selecciona o inicia una conversacion
                  </h2>
                  <p className="text-xs text-text-secondary mt-1 max-w-md">
                    Elige una conversacion de la bandeja izquierda para ver el
                    historial en tiempo real, controlar el modo de IA o
                    intervenir manualmente.
                  </p>
                </div>
              ) : (
                <>
                  {/* Workspace Control Header */}
                  <div className="p-4 border-b border-white/10 bg-card/70 space-y-3 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <h2 className="text-base font-heading font-bold text-foreground">
                            {selectedConversation.customerName}
                          </h2>
                          <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[11px] text-text-secondary">
                            v{selectedConversation.controlVersion}
                          </span>
                        </div>
                        <p className="text-xs text-text-secondary">
                          {selectedConversation.customerPhone ||
                            selectedConversation.customerEmail ||
                            `Canal: ${selectedConversation.channel}`}
                        </p>
                      </div>

                      {/* AI / Human Intervention Mode Controls */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={
                            updatingControl ||
                            selectedConversation.controlMode === "HUMAN_ACTIVE"
                          }
                          onClick={() =>
                            handleControlModeChange("HUMAN_ACTIVE")
                          }
                          className={`min-w-[155px] h-9 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            selectedConversation.controlMode === "HUMAN_ACTIVE"
                              ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                              : "bg-white/5 hover:bg-white/10 border-white/10 text-foreground"
                          }`}
                        >
                          <span className="truncate">{t('chat.takeControl')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={
                            updatingControl ||
                            selectedConversation.controlMode === "AI_ASSISTED"
                          }
                          onClick={() => handleControlModeChange("AI_ASSISTED")}
                          className={`min-w-[110px] h-9 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            selectedConversation.controlMode === "AI_ASSISTED"
                              ? "bg-secondary/20 border-secondary/40 text-secondary"
                              : "bg-white/5 hover:bg-white/10 border-white/10 text-foreground"
                          }`}
                        >
                          <span className="truncate">{t('chat.aiAssisted')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={
                            updatingControl ||
                            selectedConversation.controlMode === "AI_ACTIVE"
                          }
                          onClick={() => handleControlModeChange("AI_ACTIVE")}
                          className={`min-w-[165px] h-9 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            selectedConversation.controlMode === "AI_ACTIVE"
                              ? "bg-primary/20 border-primary/40 text-primary"
                              : "bg-white/5 hover:bg-white/10 border-white/10 text-foreground"
                          }`}
                        >
                          <span className="truncate">{t('chat.resumeAutoAi')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setShowCopilotDesktop(!showCopilotDesktop)
                          }
                          className="hidden xl:inline-flex min-w-[125px] h-9 px-3 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-text-secondary hover:text-foreground transition-all items-center justify-center text-center truncate cursor-pointer"
                        >
                          <span className="truncate">
                            {showCopilotDesktop
                              ? t('chat.hideCopilot')
                              : t('chat.showCopilot')}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Staff Assignment & Status Row */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-white/5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-text-secondary min-w-[75px] shrink-0">
                          {t('chat.assignee')}
                        </span>
                        <div className="w-48 sm:w-56 shrink-0">
                          <CustomSelect
                            value={
                              selectedConversation.assignedAdminId || "UNASSIGNED"
                            }
                            onChange={(val) => handleAssignStaff(val)}
                            size="sm"
                            options={[
                              {
                                value: "UNASSIGNED",
                                label: t('chat.unassigned'),
                              },
                              ...(user?.uid
                                ? [
                                    {
                                      value: user.uid,
                                      label: t('chat.assignToMe', { name: adminName }),
                                    },
                                  ]
                                : []),
                              ...staffList
                                .filter((s) => s.uid !== user?.uid)
                                .map((s) => ({
                                  value: s.uid,
                                  label: `${s.displayName} (${s.role})`,
                                })),
                            ]}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-text-secondary min-w-[50px] shrink-0">
                          {t('chat.statusLabel')}
                        </span>
                        <div className="w-36 sm:w-44 shrink-0">
                          <CustomSelect
                            value={selectedConversation.status}
                            onChange={(val) =>
                              handleStatusChange(val as ConversationStatus)
                            }
                            size="sm"
                            options={[
                              { value: "open", label: t('chat.statusOpenVal') },
                              { value: "pending", label: t('chat.statusPending') },
                              { value: "resolved", label: t('chat.statusResolvedVal') },
                              { value: "closed", label: t('chat.statusClosed') },
                            ]}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Message Stream */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
                    {loadingMessages ? (
                      <div className="py-12 text-center text-xs text-text-secondary">
                        {t('chat.loadingMessagesHistory')}
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="py-12 text-center text-xs text-text-secondary">
                        {t('chat.noMessagesInConv')}
                      </div>
                    ) : (
                      messages.map((msg) => {
                        if (msg.contentType === "service_order_card") {
                          const meta = msg.metadata || {};
                          return (
                            <div key={msg.id} className="flex justify-center my-3 w-full">
                              <div className="max-w-md w-full rounded-2xl bg-gradient-to-b from-card to-card/90 border border-primary/30 p-4 shadow-xl space-y-3">
                                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                                  <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
                                    <span className="font-heading font-bold text-xs text-primary">
                                      {meta.orderFolio ? `Orden ${meta.orderFolio}` : "Orden de Servicio"}
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-foreground font-semibold">
                                    {meta.orderStatus || "RECIBIDO"}
                                  </span>
                                </div>

                                {meta.itemSummary && (
                                  <div className="text-xs font-semibold text-foreground">
                                    {meta.itemSummary}
                                  </div>
                                )}

                                <p className="text-xs text-text-secondary leading-relaxed whitespace-pre-wrap">
                                  {msg.content}
                                </p>

                                <div className="flex items-center justify-between pt-2 border-t border-white/5 flex-wrap gap-2">
                                  {meta.orderId && (
                                    <Link
                                      href={`/admin/service-orders/${meta.orderId}`}
                                      className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
                                    >
                                      Ver orden en administración →
                                    </Link>
                                  )}
                                  {meta.trackingToken && (
                                    <a
                                      href={`/track/${meta.trackingToken}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-3 py-1.5 rounded-xl bg-primary text-black font-bold text-xs hover:brightness-110 transition shadow-sm"
                                    >
                                      Ver Nota y Firma
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        }

                        if (msg.senderType === "SYSTEM") {
                          return (
                            <div
                              key={msg.id}
                              className="flex justify-center my-2"
                            >
                              <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] text-text-secondary">
                                {msg.content}
                              </span>
                            </div>
                          );
                        }

                        const isCustomer = msg.senderType === "CUSTOMER";
                        const isAI = msg.senderType === "AI";

                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${
                              isCustomer ? "items-start" : "items-end"
                            }`}
                          >
                            <div
                              className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-3.5 text-xs sm:text-sm space-y-1.5 ${
                                isCustomer
                                  ? "bg-white/10 border border-white/15 text-foreground"
                                  : isAI
                                  ? "bg-primary/15 border border-primary/30 text-foreground"
                                  : "bg-secondary/20 border border-secondary/35 text-foreground"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3 text-[11px]">
                                <span
                                  className={`font-bold ${
                                    isCustomer
                                      ? "text-white"
                                      : isAI
                                      ? "text-primary"
                                      : "text-secondary"
                                  }`}
                                >
                                  {isCustomer
                                    ? msg.senderName || "Cliente"
                                    : isAI
                                    ? `Gemini IA (${
                                        msg.metadata?.model ||
                                        "gemini-2.5-flash"
                                      })`
                                    : `${
                                        msg.senderName || "Admin"
                                      } (Soporte Humano)`}
                                </span>
                                <span className="text-text-secondary">
                                  {msg.createdAt instanceof Date
                                    ? msg.createdAt.toLocaleTimeString([], {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })
                                    : ""}
                                </span>
                              </div>

                              <p className="whitespace-pre-wrap leading-relaxed">
                                {msg.content}
                              </p>

                              {msg.metadata?.toolsUsed &&
                                msg.metadata.toolsUsed.length > 0 && (
                                  <div className="pt-1.5 flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] text-text-secondary">
                                      {t('chat.toolsConsulted')}
                                    </span>
                                    {msg.metadata.toolsUsed.map((tool) => (
                                      <span
                                        key={tool}
                                        className="px-1.5 py-0.5 rounded bg-background/60 border border-white/10 text-[10px] text-primary font-mono"
                                      >
                                        {tool}
                                      </span>
                                    ))}
                                  </div>
                                )}
                            </div>
                          </div>
                        );
                      })
                    )}

                    {/* Pending AI Suggestion Approval Card (AI_ASSISTED mode) */}
                    {selectedConversation.pendingSuggestion && (
                      <div className="p-4 rounded-2xl bg-secondary/15 border border-secondary/40 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-secondary uppercase tracking-wider">
                            {t('chat.aiSuggestionPending')}
                          </span>
                          <span className="text-[11px] text-text-secondary">
                            v
                            {
                              selectedConversation.pendingSuggestion
                                .controlVersion
                            }
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-foreground whitespace-pre-wrap">
                          {selectedConversation.pendingSuggestion.content}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={sendingMessage}
                            onClick={handleApproveSuggestion}
                            className="min-w-[180px] h-9 px-4 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs flex items-center justify-center text-center truncate"
                          >
                            <span className="truncate">{t('chat.approveAndSend')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setComposerMode("ADMIN");
                              setComposerText(
                                selectedConversation.pendingSuggestion
                                  ?.content || ""
                              );
                            }}
                            className="min-w-[140px] h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-foreground flex items-center justify-center text-center truncate"
                          >
                            <span className="truncate">{t('chat.editInComposer')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              discardPendingAISuggestion(
                                businessId,
                                selectedConversation.id
                              )
                            }
                            className="min-w-[90px] h-9 px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold text-red-300 flex items-center justify-center text-center truncate"
                          >
                            <span className="truncate">{t('chat.discardSuggestion')}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>

                  {/* Message Composer */}
                  <form
                    onSubmit={handleSendMessage}
                    className="p-3.5 border-t border-white/10 bg-card/80 space-y-2.5 shrink-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex rounded-lg bg-white/5 p-0.5 border border-white/10 shrink-0">
                        <button
                          type="button"
                          onClick={() => setComposerMode("ADMIN")}
                          className={`w-36 sm:w-40 h-8 rounded-md text-[11px] font-semibold transition-colors flex items-center justify-center text-center truncate ${
                            composerMode === "ADMIN"
                              ? "bg-primary text-[#0B0E14]"
                              : "text-text-secondary hover:text-foreground"
                          }`}
                        >
                          <span className="truncate">{t('chat.adminMode')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setComposerMode("SIMULATE_CUSTOMER")}
                          className={`w-36 sm:w-40 h-8 rounded-md text-[11px] font-semibold transition-colors flex items-center justify-center text-center truncate ${
                            composerMode === "SIMULATE_CUSTOMER"
                              ? "bg-white/20 text-white"
                              : "text-text-secondary hover:text-foreground"
                          }`}
                        >
                          <span className="truncate">{t('chat.simulateCustomerMode')}</span>
                        </button>
                      </div>

                      <span className="text-[11px] text-text-secondary hidden sm:inline truncate max-w-sm">
                        {composerMode === "ADMIN"
                          ? t('chat.adminOfficialHint')
                          : t('chat.simulateTriggerHint', { mode: selectedConversation.controlMode })}
                      </span>
                    </div>

                    <div className="flex gap-2">
                      <label htmlFor="chat-composer-input" className="sr-only">
                        Escribir mensaje
                      </label>
                      <input
                        id="chat-composer-input"
                        type="text"
                        value={composerText}
                        onChange={(e) => setComposerText(e.target.value)}
                        disabled={selectedConversation.status === "closed"}
                        placeholder={
                          selectedConversation.status === "closed"
                            ? t('chat.reopenToMessage')
                            : composerMode === "ADMIN"
                            ? t('chat.composerPlaceholderAdmin')
                            : t('chat.composerPlaceholderSimulate')
                        }
                        className="flex-1 min-h-[44px] bg-input border border-white/10 rounded-xl px-4 py-2 text-sm text-foreground placeholder:text-text-secondary/60 focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={
                          sendingMessage ||
                          !composerText.trim() ||
                          selectedConversation.status === "closed"
                        }
                        className="min-w-[100px] h-11 px-5 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs sm:text-sm hover:opacity-95 transition-opacity disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white flex items-center justify-center text-center shrink-0 cursor-pointer"
                      >
                        <span className="truncate">
                          {sendingMessage
                            ? t('common.processing')
                            : composerMode === "ADMIN"
                            ? t('chat.sendReply')
                            : t('chat.simulateTurn')}
                        </span>
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>

            {/* Column 3: Private Administrator Copilot */}
            <div
              className={`w-full xl:w-[350px] shrink-0 ${
                mobilePane === "copilot"
                  ? "flex flex-col"
                  : showCopilotDesktop
                  ? "hidden xl:flex xl:flex-col"
                  : "hidden"
              }`}
            >
              <AdminCopilotPanel
                businessId={businessId}
                businessName={businessName}
                conversation={selectedConversation}
                conversationMessages={messages}
                adminId={user?.uid || ""}
                adminName={adminName}
                onCopyToComposer={(text) => {
                  setComposerMode("ADMIN");
                  setComposerText(text);
                  setMobilePane("workspace");
                }}
              />
            </div>
          </div>
        </>
      )}

      {/* Modal: Start or Simulate Customer Conversation */}
      {isNewConvModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-conv-modal-title"
          onKeyDown={(e) => {
            if (e.key === "Escape") setIsNewConvModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl glass-panel border border-white/15 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2
                id="new-conv-modal-title"
                className="text-lg font-heading font-bold text-foreground truncate pr-4"
              >
                {t('chat.newConversationModalTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setIsNewConvModalOpen(false)}
                aria-label="Cerrar modal"
                className="p-1.5 rounded-xl text-text-secondary hover:text-foreground hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0 cursor-pointer"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <p className="text-xs text-text-secondary">
              {t('chat.newConversationModalDesc')}
            </p>

            <form
              onSubmit={handleCreateSimulatedConversation}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="new-cust-name"
                  className="block text-xs font-medium text-text-secondary mb-1 min-h-[22px] flex items-center"
                >
                  {t('chat.customerNameField')}
                </label>
                <input
                  id="new-cust-name"
                  type="text"
                  required
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder={t('chat.customerNameField')}
                  className="w-full min-h-[44px] bg-input border border-white/10 rounded-xl px-3.5 py-2 text-sm text-foreground focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div>
                <label
                  htmlFor="new-cust-phone"
                  className="block text-xs font-medium text-text-secondary mb-1 min-h-[22px] flex items-center"
                >
                  {t('chat.customerPhoneField')}
                </label>
                <PhoneInput
                  id="new-cust-phone"
                  value={newCustomerPhone}
                  onChange={setNewCustomerPhone}
                  placeholder="55 0000 0000"
                />
              </div>

              <div>
                <label
                  htmlFor="new-cust-msg"
                  className="block text-xs font-medium text-text-secondary mb-1 min-h-[22px] flex items-center"
                >
                  {t('chat.initialMessageField')}
                </label>
                <textarea
                  id="new-cust-msg"
                  rows={3}
                  value={newInitialMessage}
                  onChange={(e) => setNewInitialMessage(e.target.value)}
                  placeholder={t('chat.initialMessagePlaceholder')}
                  className="w-full bg-input border border-white/10 rounded-xl p-3 text-sm text-foreground focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewConvModalOpen(false)}
                  className="min-w-[110px] h-11 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-foreground flex items-center justify-center text-center shrink-0 transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creatingConv || !newCustomerName.trim()}
                  className="min-w-[170px] h-11 px-5 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs disabled:opacity-50 flex items-center justify-center text-center shrink-0 transition-opacity"
                >
                  {creatingConv ? t('chat.creatingConversationBtn') : t('chat.createConversationBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
