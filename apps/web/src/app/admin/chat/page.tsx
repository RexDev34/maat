"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslation } from "@/context/LanguageContext";
import {
  AIConversation,
  AIMessage,
  ControlMode,
  ConversationStatus,
} from "@maat/types";
import { formatAssistantDisplayName } from "@maat/core";
import { useAuth } from "@/components/auth/AuthProvider";
import { getBusinessSettings } from "@/lib/business";
import { hasPermission, isSuperAdminUser, Role } from "@/lib/rbac";
import { Employee, getEmployees } from "@/lib/staff";
import {
  assignConversationToStaff,
  changeConversationControlMode,
  createCustomerConversation,
  discardPendingAISuggestion,
  markConversationReadByAdmin,
  sendAdminReply,
  setAdminTypingState,
  submitCustomerMessageAndTriggerAI,
  subscribeToConversationMessages,
  subscribeToConversations,
  updateConversationLifecycleStatus,
} from "@/lib/ai-chat";
import { AdminCopilotPanel } from "@/components/chat/AdminCopilotPanel";
import { AISettingsPanel } from "@/components/chat/AISettingsPanel";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ScrollIndicatorArea } from "@/components/ui/ScrollIndicatorArea";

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
  const membershipBusinessName =
    user?.memberships?.find((m) => m.businessId === businessId)?.businessName ||
    "";
  const [resolvedBusinessName, setResolvedBusinessName] = useState<string>(
    membershipBusinessName
  );
  const businessName =
    resolvedBusinessName || membershipBusinessName || "Mi Negocio";
  const assistantDisplayName = formatAssistantDisplayName(businessName);

  useEffect(() => {
    setResolvedBusinessName(membershipBusinessName);
    if (!businessId) return;
    let active = true;
    getBusinessSettings(businessId)
      .then((settings) => {
        if (active && settings?.name) {
          setResolvedBusinessName(settings.name);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [businessId, membershipBusinessName]);
  const userRole = (user?.role as Role) || "CASHIER";
  const canManageAISettings = isSuperAdminUser(user);
  const adminName =
    user?.displayName || user?.email?.split("@")[0] || "Administrador";

  const [activeView, setActiveView] = useState<"inbox" | "settings">("inbox");

  useEffect(() => {
    if (!canManageAISettings && activeView === "settings") {
      setActiveView("inbox");
    }
  }, [canManageAISettings, activeView]);
  const [mobilePane, setMobilePane] = useState<
    "list" | "workspace" | "copilot"
  >("list");
  const [showCopilotDesktop, setShowCopilotDesktop] = useState(false);
  const [showInboxDesktop, setShowInboxDesktop] = useState(true);

  // Responsive screen-size adaptation:
  // On screens >= 1440px (large monitors), show Copilot automatically.
  // On screens < 1440px (laptops, MacBook Air), hide Copilot by default to maximize conversation area.
  useEffect(() => {
    let prevIsLarge = typeof window !== "undefined" ? window.innerWidth >= 1440 : false;
    setShowCopilotDesktop(prevIsLarge);

    const handleResize = () => {
      const currentIsLarge = window.innerWidth >= 1440;
      if (currentIsLarge !== prevIsLarge) {
        prevIsLarge = currentIsLarge;
        setShowCopilotDesktop(currentIsLarge);
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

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

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const requestedConversationIdRef = useRef<string | null>(null);
  const lastAdminTypingSentRef = useRef<number>(0);
  const adminTypingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [customerTypingTick, setCustomerTypingTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setCustomerTypingTick(Date.now()), 2500);
    return () => clearInterval(interval);
  }, []);

  const notifyAdminTyping = (nextText: string) => {
    if (!businessId || !selectedConversationId || composerMode !== "ADMIN") return;
    if (adminTypingStopTimerRef.current) {
      clearTimeout(adminTypingStopTimerRef.current);
      adminTypingStopTimerRef.current = null;
    }

    if (!nextText.trim()) {
      if (lastAdminTypingSentRef.current > 0) {
        lastAdminTypingSentRef.current = 0;
        void setAdminTypingState(businessId, selectedConversationId, adminName, false);
      }
      return;
    }

    const now = Date.now();
    if (now - lastAdminTypingSentRef.current >= 3500) {
      lastAdminTypingSentRef.current = now;
      void setAdminTypingState(businessId, selectedConversationId, adminName, true);
    }

    const activeConvId = selectedConversationId;
    adminTypingStopTimerRef.current = setTimeout(() => {
      lastAdminTypingSentRef.current = 0;
      void setAdminTypingState(businessId, activeConvId, adminName, false);
    }, 4500);
  };

  useEffect(() => {
    return () => {
      if (adminTypingStopTimerRef.current) {
        clearTimeout(adminTypingStopTimerRef.current);
      }
      if (lastAdminTypingSentRef.current > 0 && businessId && selectedConversationId) {
        lastAdminTypingSentRef.current = 0;
        void setAdminTypingState(businessId, selectedConversationId, adminName, false);
      }
    };
  }, [businessId, selectedConversationId, adminName]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = new URLSearchParams(window.location.search).get("conversationId");
    if (raw && raw.trim()) {
      requestedConversationIdRef.current = raw.trim();
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (!hasPermission(userRole, "MANAGE_CHAT", Boolean(user.isSuperAdmin))) {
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
        const requestedId = requestedConversationIdRef.current;
        if (requestedId && list.some((c) => c.id === requestedId)) {
          requestedConversationIdRef.current = null;
          setSelectedConversationId(requestedId);
          setMobilePane("workspace");
          return;
        }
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

  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  useEffect(() => {
    if (!businessId || !selectedConversationId) {
      setMessages([]);
      return;
    }

    setLoadingMessages(true);
    const activeConv = conversationsRef.current.find(
      (c) => c.id === selectedConversationId
    );
    markConversationReadByAdmin(businessId, selectedConversationId, activeConv?.customerId);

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

  const lastMessageId = messages.length > 0 ? messages[messages.length - 1]?.id : null;

  // Reset stick-to-bottom whenever switching conversations
  useLayoutEffect(() => {
    stickToBottomRef.current = true;
  }, [selectedConversationId]);

  // Snap instantaneously to the latest message before paint (no top-to-bottom scroll animation)
  useLayoutEffect(() => {
    const container = messagesContainerRef.current;
    if (!container || loadingMessages) return;
    if (stickToBottomRef.current) {
      container.scrollTop = container.scrollHeight;
    }
  }, [
    selectedConversationId,
    loadingMessages,
    messages.length,
    lastMessageId,
    selectedConversation?.pendingSuggestion,
  ]);

  // Keep pinned to the bottom when images or rich cards expand height after initial paint
  useEffect(() => {
    const content = messagesContentRef.current;
    const container = messagesContainerRef.current;
    if (!content || !container || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      if (stickToBottomRef.current && messagesContainerRef.current) {
        messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
      }
    });

    observer.observe(content);
    return () => observer.disconnect();
  }, [selectedConversationId, loadingMessages]);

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
    stickToBottomRef.current = true;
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

  const filterCounts = useMemo<Record<InboxFilter, number>>(
    () => ({
      all: conversations.length,
      open: conversations.filter((c) => c.status === "open").length,
      pending: conversations.filter((c) => c.status === "pending").length,
      ai_active: conversations.filter((c) => c.controlMode === "AI_ACTIVE").length,
      human_active: conversations.filter((c) => c.controlMode === "HUMAN_ACTIVE").length,
      ai_assisted: conversations.filter((c) => c.controlMode === "AI_ASSISTED").length,
      assigned_me: conversations.filter((c) => c.assignedAdminId === user?.uid).length,
    }),
    [conversations, user?.uid]
  );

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

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto shrink-0">
          <div
            className={`grid ${
              canManageAISettings ? "grid-cols-2" : "grid-cols-1"
            } sm:inline-flex items-center gap-2 w-full sm:w-auto`}
          >
            <button
              type="button"
              onClick={() => setActiveView("inbox")}
              className={`flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm whitespace-nowrap shrink-0 transition border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
                activeView === "inbox"
                  ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                  : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
              }`}
            >
              <span className="truncate">{t('chat.inbox')}</span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${
                  activeView === "inbox"
                    ? "bg-primary text-black font-semibold"
                    : "bg-white/5 text-text-secondary"
                }`}
              >
                {conversations.length}
              </span>
            </button>
            {canManageAISettings && (
              <button
                type="button"
                onClick={() => setActiveView("settings")}
                className={`flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm whitespace-nowrap shrink-0 transition border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
                  activeView === "settings"
                    ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                    : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
                }`}
              >
                <span className="truncate">{t('chat.settingsTab')}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsNewConvModalOpen(true)}
            className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-foreground transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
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

      {activeView === "settings" && canManageAISettings ? (
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-1">
          <AISettingsPanel
            businessId={businessId}
            userUid={user?.uid || ""}
            userRole="SUPER_ADMIN"
            activeConversationsCount={
              conversations.filter((c) => c.status !== "closed").length
            }
          />
        </div>
      ) : (
        <>
          {/* Mobile Pane Switcher (< lg) */}
          <div className="grid grid-cols-3 gap-2 lg:hidden shrink-0">
            <button
              type="button"
              onClick={() => setMobilePane("list")}
              className={`flex items-center justify-center gap-1.5 min-w-0 px-2.5 py-2 rounded-xl text-xs whitespace-nowrap transition border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
                mobilePane === "list"
                  ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                  : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
              }`}
            >
              <span className="truncate">{language === "en" ? "Inbox" : "Bandeja"}</span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-full shrink-0 ${
                  mobilePane === "list"
                    ? "bg-primary text-black font-semibold"
                    : "bg-white/5 text-text-secondary"
                }`}
              >
                {filteredConversations.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("workspace")}
              className={`flex items-center justify-center min-w-0 px-2.5 py-2 rounded-xl text-xs whitespace-nowrap transition border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
                mobilePane === "workspace"
                  ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                  : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
              }`}
            >
              <span className="truncate">{t('chat.mobilePaneActive')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("copilot")}
              className={`flex items-center justify-center min-w-0 px-2.5 py-2 rounded-xl text-xs whitespace-nowrap transition border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
                mobilePane === "copilot"
                  ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                  : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
              }`}
            >
              <span className="truncate">{t('chat.mobilePaneCopilot')}</span>
            </button>
          </div>

          {/* 3-Column Responsive Workbench */}
          <div className="flex-1 min-h-0 flex rounded-3xl glass-panel border border-white/10 overflow-hidden">
            {/* Column 1: Conversation Inbox */}
            <div
              className={`w-full ${
                showInboxDesktop
                  ? "lg:w-[290px] xl:w-[310px] 2xl:w-[330px] shrink-0 border-r border-white/10 flex flex-col bg-background/40"
                  : "hidden"
              } ${
                mobilePane === "list" ? "flex" : "hidden lg:flex"
              }`}
            >
              <div className="p-3.5 border-b border-white/10 space-y-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <label htmlFor="inbox-search" className="sr-only">
                      {t('chat.searchPlaceholder')}
                    </label>
                    <input
                      id="inbox-search"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('chat.searchPlaceholder')}
                      className="w-full min-h-[40px] bg-input border border-white/10 rounded-xl px-3.5 py-2 text-xs text-foreground placeholder:text-text-secondary/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInboxDesktop(false)}
                    title={t('chat.collapseInboxTitle')}
                    className="hidden lg:flex w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-text-secondary hover:text-foreground items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                    </svg>
                  </button>
                </div>

                <ScrollIndicatorArea
                  direction="horizontal"
                  contentClassName="flex items-center gap-2 pb-1"
                  fadeFromClass="from-[#0C1017]/90"
                >
                  {filterButtons.map((fb) => {
                    const isActive = filter === fb.id;
                    return (
                      <button
                        key={fb.id}
                        type="button"
                        onClick={() => setFilter(fb.id)}
                        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm whitespace-nowrap shrink-0 transition border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          isActive
                            ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                            : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
                        }`}
                        title={fb.label}
                      >
                        <span>{fb.label}</span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full ${
                            isActive
                              ? "bg-primary text-black font-semibold"
                              : "bg-white/5 text-text-secondary"
                          }`}
                        >
                          {filterCounts[fb.id] || 0}
                        </span>
                      </button>
                    );
                  })}
                </ScrollIndicatorArea>
              </div>

              <ScrollIndicatorArea
                direction="vertical"
                className="flex-1 min-h-0"
                contentClassName="divide-y divide-white/5"
                fadeFromClass="from-[#0C1017]/90"
              >
                {loadingConversations ? (
                  <div className="p-6 text-center text-xs text-text-secondary">
                    {t('chat.syncingFirestore')}
                  </div>
                ) : inboxError ? (
                  <div className="p-6 text-center space-y-2">
                    <p className="text-xs text-red-300">{inboxError}</p>
                    <p className="text-[11px] text-text-secondary">
                      {t('chat.verifyPermsHelp')}
                    </p>
                  </div>
                ) : filteredConversations.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-sm font-medium text-foreground">
                      {t('chat.noConversationsInView')}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {t('chat.startTestConvPrompt')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsNewConvModalOpen(true)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs"
                    >
                      {t('chat.createTestConvBtn')}
                    </button>
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const isSelected = conv.id === selectedConversationId;
                    const modeBadge =
                      conv.controlMode === "AI_ACTIVE"
                        ? {
                            label: t('chat.modeAiActiveLabel'),
                            cls: "bg-primary/15 text-primary border-primary/30",
                          }
                        : conv.controlMode === "HUMAN_ACTIVE"
                        ? {
                            label: t('chat.modeHumanLabel'),
                            cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
                          }
                        : {
                            label: t('chat.modeAiAssistedLabel'),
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
                        className={`w-full text-left p-3 sm:p-3.5 transition-all border-l-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer ${
                          isSelected
                            ? "bg-primary/10 border-primary"
                            : "border-transparent hover:bg-white/5"
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 shadow-inner ${
                            isSelected
                              ? "bg-primary text-[#0B0E14]"
                              : "bg-white/10 text-foreground border border-white/10"
                          }`}>
                            {conv.customerName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-semibold text-xs sm:text-sm text-foreground truncate">
                                {conv.customerName}
                              </span>
                              <span className="text-[10px] text-text-secondary shrink-0">
                                {conv.lastMessageAt instanceof Date
                                  ? conv.lastMessageAt.toLocaleTimeString(language === "en" ? "en-US" : "es-MX", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })
                                  : ""}
                              </span>
                            </div>
                            <p className="text-xs text-text-secondary truncate mt-0.5">
                              {conv.lastMessage || t('chat.noMessages')}
                            </p>
                            <div className="flex flex-wrap items-center gap-1 mt-2">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold border ${modeBadge.cls}`}
                              >
                                {modeBadge.label} (v{conv.controlVersion})
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[9.5px] text-text-secondary uppercase">
                                {conv.status}
                              </span>
                              {conv.unreadByAdmin > 0 && (
                                <span className="ml-auto px-1.5 py-0.5 rounded-full bg-primary text-[#0B0E14] font-bold text-[10px]">
                                  {conv.unreadByAdmin}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </ScrollIndicatorArea>
            </div>

            {/* Column 2: Active Conversation Workspace */}
            <div
              className={`flex-1 min-w-0 flex flex-col bg-background/20 overflow-hidden ${
                mobilePane === "workspace" ? "flex" : "hidden lg:flex"
              }`}
            >
              {!selectedConversation ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <h2 className="text-lg font-heading font-semibold text-foreground">
                    {t('chat.selectOrStartTitle')}
                  </h2>
                  <p className="text-xs text-text-secondary mt-1 max-w-md">
                    {t('chat.selectOrStartDesc')}
                  </p>
                </div>
              ) : (
                <>
                  {/* Workspace Control Header */}
                  <div className="p-3.5 sm:p-4 border-b border-white/10 bg-card/80 backdrop-blur-md space-y-3 shrink-0">
                    {/* Row 1: Full-width Customer Identity + Copilot Toggle */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {!showInboxDesktop && (
                          <button
                            type="button"
                            onClick={() => setShowInboxDesktop(true)}
                            title="Expandir bandeja de entrada"
                            className="hidden lg:flex w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-text-secondary hover:text-foreground items-center justify-center shrink-0 transition-colors cursor-pointer"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                            </svg>
                          </button>
                        )}
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary/25 via-accent/15 to-primary/5 border border-primary/30 flex items-center justify-center font-heading font-bold text-sm text-primary shrink-0 shadow-inner">
                          {selectedConversation.customerName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <h2 className="text-sm sm:text-base font-heading font-bold text-foreground truncate">
                              {selectedConversation.customerName}
                            </h2>
                            <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] uppercase font-semibold text-text-secondary shrink-0">
                              {selectedConversation.channel || "Web"}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-text-secondary shrink-0">
                              v{selectedConversation.controlVersion}
                            </span>
                          </div>
                          {(selectedConversation.customerPhone || selectedConversation.customerEmail) && (
                            <div className="flex items-center gap-2 text-xs text-text-secondary mt-0.5 min-w-0">
                              {selectedConversation.customerPhone && (
                                <span className="truncate flex items-center gap-1">
                                  <svg className="w-3 h-3 text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                                  </svg>
                                  {selectedConversation.customerPhone}
                                </span>
                              )}
                              {selectedConversation.customerEmail && (
                                <span className="truncate">• {selectedConversation.customerEmail}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Copilot Toggle */}
                      <button
                        type="button"
                        onClick={() => setShowCopilotDesktop(!showCopilotDesktop)}
                        title={showCopilotDesktop ? t('chat.hideCopilot') : t('chat.showCopilot')}
                        className={`hidden xl:inline-flex h-9 px-3 rounded-xl text-xs font-semibold border transition-all items-center gap-1.5 shrink-0 cursor-pointer ${
                          showCopilotDesktop
                            ? "bg-primary/15 border-primary/30 text-primary hover:bg-primary/20 shadow-sm"
                            : "bg-white/5 border-white/10 text-text-secondary hover:text-foreground hover:bg-white/10"
                        }`}
                      >
                        <svg className="w-3.5 h-3.5 text-primary" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" />
                        </svg>
                        <span>{showCopilotDesktop ? t('chat.hideCopilot') : t('chat.showCopilot')}</span>
                      </button>
                    </div>

                    {/* Row 2: Control Mode Switcher + Staff Assignment & Status */}
                    <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/5">
                      {/* Segmented Control */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={updatingControl || selectedConversation.controlMode === "AI_ACTIVE"}
                          onClick={() => handleControlModeChange("AI_ACTIVE")}
                          title={t('chat.resumeAutoAi')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 transition border cursor-pointer ${
                            selectedConversation.controlMode === "AI_ACTIVE"
                              ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                              : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
                          }`}
                        >
                          <span className="text-xs">🤖</span>
                          <span className="hidden sm:inline">{t('chat.filterAiActive')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={updatingControl || selectedConversation.controlMode === "AI_ASSISTED"}
                          onClick={() => handleControlModeChange("AI_ASSISTED")}
                          title={t('chat.aiAssisted')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 transition border cursor-pointer ${
                            selectedConversation.controlMode === "AI_ASSISTED"
                              ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                              : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
                          }`}
                        >
                          <span className="text-xs">✨</span>
                          <span className="hidden sm:inline">{t('chat.filterAiAssisted')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={updatingControl || selectedConversation.controlMode === "HUMAN_ACTIVE"}
                          onClick={() => handleControlModeChange("HUMAN_ACTIVE")}
                          title={t('chat.takeControl')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 transition border cursor-pointer ${
                            selectedConversation.controlMode === "HUMAN_ACTIVE"
                              ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                              : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
                          }`}
                        >
                          <span className="text-xs">👤</span>
                          <span className="hidden sm:inline">{t('chat.filterHumanActive')}</span>
                        </button>
                      </div>

                      {/* Assignee trigger */}
                      <div className="flex items-center gap-2 bg-black/40 border border-white/10 rounded-xl px-2.5 py-1 min-w-0">
                        <svg className="w-3.5 h-3.5 text-text-secondary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                        <span className="text-[11px] text-text-secondary shrink-0 font-medium">
                          {t('chat.assignee')}
                        </span>
                        <div className="min-w-[125px] sm:min-w-[150px]">
                          <CustomSelect
                            value={selectedConversation.assignedAdminId || "UNASSIGNED"}
                            onChange={(val) => handleAssignStaff(val)}
                            size="sm"
                            className="w-full"
                            dropdownClassName="min-w-[240px]"
                            align="left"
                            options={[
                              { value: "UNASSIGNED", label: t('chat.unassigned') },
                              ...(user?.uid ? [{ value: user.uid, label: t('chat.assignToMe', { name: adminName }) }] : []),
                              ...staffList.filter((s) => s.uid !== user?.uid).map((s) => ({
                                value: s.uid,
                                label: `${s.displayName} (${s.role})`,
                              })),
                            ]}
                          />
                        </div>
                      </div>

                      {/* Status trigger */}
                      <div className="flex items-center gap-2 bg-black/40 border border-white/10 rounded-xl px-2.5 py-1 min-w-0">
                        <span className="text-[11px] text-text-secondary shrink-0 font-medium">
                          {t('chat.statusLabel')}
                        </span>
                        <div className="min-w-[110px] sm:min-w-[125px]">
                          <CustomSelect
                            value={selectedConversation.status}
                            onChange={(val) => handleStatusChange(val as ConversationStatus)}
                            size="sm"
                            className="w-full"
                            dropdownClassName="min-w-[170px]"
                            align="left"
                            options={[
                              {
                                value: "open",
                                label: t('chat.statusOpenVal'),
                                icon: <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                              },
                              {
                                value: "pending",
                                label: t('chat.statusPending'),
                                icon: <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                              },
                              {
                                value: "resolved",
                                label: t('chat.statusResolvedVal'),
                                icon: <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                              },
                              {
                                value: "closed",
                                label: t('chat.statusClosed'),
                                icon: <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                              },
                            ]}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Message Stream */}
                  <div
                    ref={messagesContainerRef}
                    onScroll={() => {
                      const el = messagesContainerRef.current;
                      if (!el) return;
                      stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                    }}
                    className="flex-1 overflow-y-auto p-4 custom-scrollbar"
                  >
                    <div ref={messagesContentRef} className="space-y-3">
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
                                    ? assistantDisplayName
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

                              {Array.isArray((msg.metadata as any)?.attachments) &&
                                (msg.metadata as any).attachments.length > 0 && (
                                  <div
                                    className={`grid gap-2 pt-1 ${
                                      (msg.metadata as any).attachments.length > 1
                                        ? "grid-cols-2"
                                        : "grid-cols-1"
                                    }`}
                                  >
                                    {(msg.metadata as any).attachments.map(
                                      (att: { url?: string }, idx: number) =>
                                        att?.url ? (
                                          <a
                                            key={`${msg.id}_att_${idx}`}
                                            href={att.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="block overflow-hidden rounded-xl border border-white/15 bg-black/30"
                                          >
                                            <img
                                              src={att.url}
                                              alt={`Foto de pieza ${idx + 1}`}
                                              className="w-full max-h-48 object-cover hover:opacity-90 transition"
                                            />
                                          </a>
                                        ) : null
                                    )}
                                  </div>
                                )}

                              {msg.content && (
                                <p className="whitespace-pre-wrap leading-relaxed">
                                  {msg.content}
                                </p>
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
                            className="w-full sm:w-auto sm:min-w-[180px] h-9 px-4 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs flex items-center justify-center text-center truncate cursor-pointer"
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
                            className="flex-1 sm:flex-initial sm:min-w-[140px] h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-foreground flex items-center justify-center text-center truncate cursor-pointer"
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
                            className="flex-1 sm:flex-initial sm:min-w-[90px] h-9 px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold text-red-300 flex items-center justify-center text-center truncate cursor-pointer"
                          >
                            <span className="truncate">{t('chat.discardSuggestion')}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {(() => {
                      const typingAt = (selectedConversation as AIConversation & {
                        typingByCustomerAt?: number | null;
                        typingByCustomerName?: string | null;
                      }).typingByCustomerAt;
                      const typingName =
                        (selectedConversation as AIConversation & {
                          typingByCustomerName?: string | null;
                        }).typingByCustomerName ||
                        selectedConversation.customerName ||
                        "Cliente";
                      const isCustomerTyping =
                        typeof typingAt === "number" &&
                        Math.abs(customerTypingTick - typingAt) < 7500;
                      if (!isCustomerTyping) return null;
                      return (
                        <div className="flex justify-start" role="status" aria-live="polite">
                          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl rounded-bl-sm bg-white/5 border border-white/10 text-xs text-text-secondary">
                            <span>{typingName} está escribiendo</span>
                            <span className="inline-flex items-center gap-1" aria-hidden="true">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce motion-reduce:animate-none" style={{ animationDelay: "0ms" }} />
                              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce motion-reduce:animate-none" style={{ animationDelay: "150ms" }} />
                              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce motion-reduce:animate-none" style={{ animationDelay: "300ms" }} />
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    </div>
                  </div>

                  {/* Message Composer */}
                  <form
                    onSubmit={handleSendMessage}
                    className="p-3.5 border-t border-white/10 bg-card/85 backdrop-blur-md space-y-2.5 shrink-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setComposerMode("ADMIN")}
                          className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 transition border cursor-pointer ${
                            composerMode === "ADMIN"
                              ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                              : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
                          }`}
                        >
                          <span className="text-xs">🛡️</span>
                          <span className="truncate">{t('chat.adminMode')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setComposerMode("SIMULATE_CUSTOMER")}
                          className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 transition border cursor-pointer ${
                            composerMode === "SIMULATE_CUSTOMER"
                              ? "bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10"
                              : "bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80"
                          }`}
                        >
                          <span className="text-xs">🧪</span>
                          <span className="truncate">{t('chat.simulateCustomerMode')}</span>
                        </button>
                      </div>

                      <span className="text-[11px] text-text-secondary hidden md:inline truncate max-w-sm">
                        {composerMode === "ADMIN"
                          ? t('chat.adminOfficialHint')
                          : t('chat.simulateTriggerHint', { mode: selectedConversation.controlMode })}
                      </span>
                    </div>

                    <div className="flex gap-2 items-center">
                      <label htmlFor="chat-composer-input" className="sr-only">
                        Escribir mensaje
                      </label>
                      <input
                        id="chat-composer-input"
                        type="text"
                        value={composerText}
                        onChange={(e) => {
                          setComposerText(e.target.value);
                          notifyAdminTyping(e.target.value);
                        }}
                        disabled={selectedConversation.status === "closed"}
                        placeholder={
                          selectedConversation.status === "closed"
                            ? t('chat.reopenToMessage')
                            : composerMode === "ADMIN"
                            ? t('chat.composerPlaceholderAdmin')
                            : t('chat.composerPlaceholderSimulate')
                        }
                        className="flex-1 min-h-[44px] bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-foreground placeholder:text-text-secondary/60 focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 transition-all shadow-inner"
                      />
                      <button
                        type="submit"
                        disabled={
                          sendingMessage ||
                          !composerText.trim() ||
                          selectedConversation.status === "closed"
                        }
                        className="h-11 px-4 sm:px-5 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs sm:text-sm hover:brightness-105 active:scale-95 transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-md"
                      >
                        <span className="truncate">
                          {sendingMessage
                            ? t('common.processing')
                            : composerMode === "ADMIN"
                            ? t('chat.sendReply')
                            : t('chat.simulateTurn')}
                        </span>
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                        </svg>
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>

            {/* Column 3: Private Administrator Copilot */}
            {(mobilePane === "copilot" || showCopilotDesktop) && (
              <div
                className={`w-full xl:w-[315px] 2xl:w-[340px] shrink-0 border-l border-white/10 ${
                  mobilePane === "copilot"
                    ? "flex flex-col"
                    : "hidden xl:flex xl:flex-col"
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
            )}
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
          <div className="w-full max-w-md rounded-3xl glass-panel border border-white/15 p-5 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto custom-scrollbar">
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

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewConvModalOpen(false)}
                  className="w-full sm:w-auto sm:min-w-[110px] h-11 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-foreground flex items-center justify-center text-center shrink-0 transition-colors cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creatingConv || !newCustomerName.trim()}
                  className="w-full sm:w-auto sm:min-w-[170px] h-11 px-5 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs disabled:opacity-50 flex items-center justify-center text-center shrink-0 transition-opacity cursor-pointer"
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
