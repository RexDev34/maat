"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AdminCopilotMessage,
  AIConversation,
  AIMessage,
} from "@maat/types";
import {
  executePrivateAdminCopilotAction,
  getCopilotMessages,
} from "@/lib/ai-chat";
import { useTranslation } from "@/context/LanguageContext";

interface AdminCopilotPanelProps {
  businessId: string;
  businessName: string;
  conversation: AIConversation | null;
  conversationMessages: AIMessage[];
  adminId: string;
  adminName: string;
  onCopyToComposer: (text: string) => void;
}

export function AdminCopilotPanel({
  businessId,
  businessName,
  conversation,
  conversationMessages,
  adminId,
  adminName,
  onCopyToComposer,
}: AdminCopilotPanelProps) {
  const { t, language } = useTranslation();
  const [copilotMessages, setCopilotMessages] = useState<AdminCopilotMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  const sessionId = conversation
    ? `copilot_${conversation.id}_${adminId}`
    : "";

  useEffect(() => {
    if (!businessId || !sessionId) {
      setCopilotMessages([]);
      setLoadingHistory(false);
      return;
    }

    let active = true;
    setLoadingHistory(true);
    setErrorMsg(null);

    getCopilotMessages(businessId, sessionId)
      .then((msgs) => {
        if (active) {
          setCopilotMessages(msgs);
          setLoadingHistory(false);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err?.message || t("chat.copilotLoadError"));
          setLoadingHistory(false);
        }
      });

    return () => {
      active = false;
    };
  }, [businessId, sessionId, t]);

  useLayoutEffect(() => {
    const el = messagesContainerRef.current;
    if (!el || loadingHistory) return;
    el.scrollTop = el.scrollHeight;
  }, [sessionId, loadingHistory, copilotMessages.length]);

  const handleRunAction = async (
    actionType: "summary" | "suggest_response" | "analyze_request" | "custom_prompt",
    promptOverride?: string
  ) => {
    if (!conversation || runningAction) return;
    setRunningAction(actionType);
    setErrorMsg(null);

    try {
      const result = await executePrivateAdminCopilotAction({
        businessId,
        businessName,
        conversation,
        messages: conversationMessages,
        adminId,
        adminName,
        actionType,
        customPrompt: promptOverride,
      });
      setCopilotMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const next = [...prev];
        if (!seen.has(result.adminMessage.id)) next.push(result.adminMessage);
        if (!seen.has(result.copilotMessage.id)) next.push(result.copilotMessage);
        return next;
      });
      if (actionType === "custom_prompt") {
        setCustomPrompt("");
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          t("chat.copilotActionError")
      );
    } finally {
      setRunningAction(null);
    }
  };

  if (!conversation) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center bg-card/60 border-l border-white/10">
        <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-text-secondary mb-3">
          <svg
            className="w-6 h-6"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.75}
              d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
            />
          </svg>
        </div>
        <h3 className="text-base font-heading font-semibold text-foreground">
          {t("chat.copilotStandbyTitle")}
        </h3>
        <p className="text-xs text-text-secondary mt-1 max-w-xs">
          {t("chat.copilotStandbyDesc")}
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-card/80">
      <div className="p-4 border-b border-white/10 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-secondary shrink-0" />
            <h3 className="text-sm font-heading font-bold text-foreground truncate">
              {t("chat.copilotTitle")} Admin
            </h3>
          </div>
          <span className="min-w-[85px] text-center px-2 py-0.5 rounded-md bg-secondary/15 border border-secondary/30 text-[11px] font-semibold text-secondary shrink-0">
            {t("chat.copilotPrivateBadge")}
          </span>
        </div>
        <p className="text-xs text-text-secondary mt-1">
          {t("chat.copilotPrivateDesc")}
        </p>

        <div className="grid grid-cols-1 gap-2 mt-3">
          <button
            type="button"
            disabled={Boolean(runningAction)}
            onClick={() => handleRunAction("summary")}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left text-xs font-medium text-foreground transition-all flex items-center justify-between gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <span className="truncate flex-1 min-w-0">{t("chat.actionSummary")}</span>
            <span className="min-w-[70px] text-right text-[11px] text-primary font-bold shrink-0">
              {runningAction === "summary" ? t("chat.btnProcess") : t("chat.btnExecute")}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(runningAction)}
            onClick={() => handleRunAction("suggest_response")}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left text-xs font-medium text-foreground transition-all flex items-center justify-between gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <span className="truncate flex-1 min-w-0">{t("chat.actionSuggestReply")}</span>
            <span className="min-w-[70px] text-right text-[11px] text-primary font-bold shrink-0">
              {runningAction === "suggest_response"
                ? t("chat.btnProcess")
                : t("chat.btnSuggest")}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(runningAction)}
            onClick={() => handleRunAction("analyze_request")}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left text-xs font-medium text-foreground transition-all flex items-center justify-between gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <span className="truncate flex-1 min-w-0">{t("chat.actionAnalyzeRequest")}</span>
            <span className="min-w-[70px] text-right text-[11px] text-primary font-bold shrink-0">
              {runningAction === "analyze_request"
                ? t("chat.btnProcess")
                : t("chat.btnAnalyze")}
            </span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mx-4 mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center justify-between gap-2"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="px-2 py-1 rounded bg-red-500/20 text-red-200 hover:bg-red-500/30 font-semibold"
          >
            {t("common.close")}
          </button>
        </div>
      )}

      <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
        {loadingHistory ? (
          <div className="py-8 text-center text-xs text-text-secondary">
            {t("chat.loadingCopilotSession")}
          </div>
        ) : copilotMessages.length === 0 ? (
          <div className="py-8 px-4 text-center rounded-2xl border border-dashed border-white/10">
            <p className="text-xs font-medium text-foreground">
              {t("chat.noCopilotMessagesTitle")}
            </p>
            <p className="text-xs text-text-secondary mt-1">
              {t("chat.noCopilotMessagesDesc")}
            </p>
          </div>
        ) : (
          copilotMessages.map((msg) => {
            const isCopilot = msg.senderType === "COPILOT";
            const copyTargetText = msg.suggestedCustomerReply || msg.content;
            return (
              <div
                key={msg.id}
                className={`p-3 rounded-2xl text-xs space-y-2 ${
                  isCopilot
                    ? "bg-secondary/10 border border-secondary/25 text-foreground"
                    : "bg-white/5 border border-white/10 text-text-secondary"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[11px] uppercase tracking-wider text-secondary">
                    {isCopilot ? t("chat.geminiCopilotSender") : t("chat.yourPrivateQuery")}
                  </span>
                  <span className="text-[10px] text-text-secondary">
                    {msg.createdAt instanceof Date
                      ? msg.createdAt.toLocaleTimeString(language === "en" ? "en-US" : "es-MX", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : ""}
                  </span>
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">
                  {msg.content}
                </p>
                {isCopilot && (
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => onCopyToComposer(copyTargetText)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 border border-primary/30 text-primary font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {t("chat.copyToCustomerComposer")}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!customPrompt.trim()) return;
          handleRunAction("custom_prompt", customPrompt.trim());
        }}
        className="p-3 border-t border-white/10 bg-background/60 shrink-0 space-y-2"
      >
        <label
          htmlFor="copilot-private-input"
          className="block text-[11px] font-medium text-text-secondary"
        >
          {t("chat.privateInstructionLabel")}
        </label>
        <div className="flex gap-2">
          <input
            id="copilot-private-input"
            type="text"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder={t("chat.privateInstructionPlaceholder")}
            className="flex-1 min-h-[44px] bg-input border border-white/10 rounded-xl px-3 py-2 text-xs text-foreground placeholder:text-text-secondary/60 focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
          <button
            type="submit"
            disabled={Boolean(runningAction)}
            className="min-w-[90px] h-11 px-4 rounded-xl bg-secondary text-white font-semibold text-xs hover:bg-secondary/90 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary flex items-center justify-center text-center shrink-0 cursor-pointer"
          >
            <span className="truncate">
              {runningAction === "custom_prompt" ? "..." : t("chat.askCopilot")}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
