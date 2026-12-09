"use client";

import { useState, useEffect, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  requestStoreChatHuman,
  sendStoreChatMessage,
  subscribeToConversationMessages,
} from "@/lib/ai-chat";
import { AIMessage } from "@maat/types";
import { formatAssistantDisplayName } from "@maat/core";
import { useTranslation } from "@/context/LanguageContext";
import { useAuth } from "@/components/auth/AuthProvider";

interface PublicChatWidgetProps {
  businessId: string;
  businessName: string;
}

export function PublicChatWidget({ businessId, businessName }: PublicChatWidgetProps) {
  const { t, language } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const uid = user?.uid ?? null;
  const returnUrl = encodeURIComponent(usePathname() || "/");
  const assistantDisplayName = formatAssistantDisplayName(businessName);
  const [isOpen, setIsOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [isBotTyping, setIsBotTyping] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  // El id se fija antes de enviar para que un reintento no abra otra conversación.
  const newConversationIdRef = useRef<string | null>(null);

  // Cargar la conversación previa de esta cuenta
  useEffect(() => {
    setMessages([]);
    setSendError(null);
    newConversationIdRef.current = null;
    if (!uid) {
      setConversationId(null);
      return;
    }
    const storedName = localStorage.getItem("maat_customer_name");
    if (storedName) {
      setCustomerName(storedName);
      setNameSubmitted(true);
    }
    setConversationId(localStorage.getItem(`maat_chat_${businessId}_${uid}`));
  }, [businessId, uid]);

  // Escuchar mensajes en tiempo real solo cuando el widget está abierto
  useEffect(() => {
    if (!isOpen || !conversationId) return;

    const unsubscribe = subscribeToConversationMessages(
      businessId,
      conversationId,
      (msgs) => {
        setMessages(msgs);
        setIsBotTyping(false);
      },
      (err) => console.warn("Error subscribing to chat:", err)
    );

    return () => unsubscribe();
  }, [isOpen, businessId, conversationId]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [isOpen, conversationId, messages.length, isBotTyping, pendingText, sendError]);

  const customerDisplayName = () => customerName.trim() || (language === "en" ? "Customer" : "Cliente");

  const handleStartChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !customerName.trim()) return;
    localStorage.setItem("maat_customer_name", customerName.trim());
    setNameSubmitted(true);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !inputValue.trim() || isBotTyping) return;

    const textToSend = inputValue.trim();
    const targetId =
      conversationId ??
      (newConversationIdRef.current ??= `conv_web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
    setInputValue("");
    setSendError(null);
    setPendingText(textToSend);
    setIsBotTyping(true);

    try {
      await sendStoreChatMessage({
        businessId,
        conversationId: targetId,
        text: textToSend,
        name: customerDisplayName(),
      });
      // La suscripción empieza aquí: las reglas solo dejan leer una conversación que ya existe.
      setConversationId(targetId);
      localStorage.setItem(`maat_chat_${businessId}_${uid}`, targetId);
    } catch (err: any) {
      console.error("Error sending message:", err);
      setInputValue(textToSend);
      setSendError(
        err?.code === "functions/resource-exhausted" ? err.message : t("publicChat.sendError")
      );
    } finally {
      setPendingText(null);
      setIsBotTyping(false);
    }
  };

  const handleRequestHuman = async () => {
    if (!uid || !conversationId) return;
    setSendError(null);
    try {
      await requestStoreChatHuman({ businessId, conversationId, name: customerDisplayName() });
    } catch (err) {
      console.error("Error requesting a person:", err);
      setSendError(t("publicChat.sendError"));
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="w-[360px] sm:w-[400px] h-[520px] glass-panel rounded-3xl border border-white/10 shadow-2xl flex flex-col overflow-hidden bg-background/95 backdrop-blur-2xl"
          >
            {/* Header */}
            <div className="p-4 border-b border-white/10 bg-card/60 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center text-primary font-bold">
                  🤖
                </div>
                <div>
                  <h4 className="text-sm font-heading font-bold text-foreground line-clamp-1">
                    {assistantDisplayName}
                  </h4>
                  <div className="flex items-center gap-1.5 text-[11px] text-text-secondary">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{t("publicChat.online")}</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-text-secondary hover:text-foreground transition-colors"
                aria-label={t("publicChat.closeChat")}
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Chat Body */}
            <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              {!uid ? (
                authLoading ? null : (
                  <div className="h-full flex flex-col justify-center items-center text-center p-4 space-y-4">
                    <div className="space-y-1">
                      <h5 className="font-heading font-semibold text-base">{t("publicChat.signInTitle")}</h5>
                      <p className="text-xs text-text-secondary">
                        {t("publicChat.signInPrompt", { name: assistantDisplayName })}
                      </p>
                    </div>
                    <Link
                      href={`/login?returnUrl=${returnUrl}`}
                      className="w-full bg-primary text-black font-semibold text-xs py-2.5 rounded-xl hover:bg-primary/90 transition-all"
                    >
                      {t("publicChat.signInButton")}
                    </Link>
                    <Link href={`/register?returnUrl=${returnUrl}`} className="text-xs text-primary hover:underline">
                      {t("publicChat.createAccount")}
                    </Link>
                  </div>
                )
              ) : !nameSubmitted ? (
                <div className="h-full flex flex-col justify-center items-center text-center p-4 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-2xl text-primary">
                    👋
                  </div>
                  <div className="space-y-1">
                    <h5 className="font-heading font-semibold text-base">{t("publicChat.greeting")}</h5>
                    <p className="text-xs text-text-secondary">
                      {t("publicChat.enterNamePrompt", { name: assistantDisplayName })}
                    </p>
                  </div>

                  <form onSubmit={handleStartChat} className="w-full space-y-3">
                    <input
                      type="text"
                      required
                      placeholder={t("publicChat.namePlaceholder")}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full bg-input/40 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-all text-center"
                    />
                    <button
                      type="submit"
                      disabled={!customerName.trim()}
                      className="w-full bg-primary text-black font-semibold text-xs py-2.5 rounded-xl hover:bg-primary/90 transition-all disabled:opacity-50 cursor-pointer shadow-md shadow-primary/20"
                    >
                      {t("publicChat.startChat")}
                    </button>
                  </form>
                </div>
              ) : (
                <>
                  {/* Mensaje de bienvenida del sistema */}
                  <div className="flex items-start gap-2">
                    <div className="w-7 h-7 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center text-xs text-primary shrink-0">
                      🤖
                    </div>
                    <div className="max-w-[80%] bg-white/5 border border-white/10 rounded-2xl rounded-tl-none p-3 text-xs leading-relaxed text-foreground">
                      <p className="text-[10px] font-bold text-primary mb-1">
                        {assistantDisplayName}
                      </p>
                      {t("publicChat.welcomeMessage", { name: customerName, assistant: assistantDisplayName })}
                    </div>
                  </div>

                  {/* Mensajes del hilo */}
                  {messages.map((m) => {
                    const isCustomer = m.senderType === "CUSTOMER";
                    const isStaff = m.senderType === "ADMIN";

                    return (
                      <div
                        key={m.id}
                        className={`flex items-start gap-2 ${
                          isCustomer ? "justify-end" : "justify-start"
                        }`}
                      >
                        {!isCustomer && (
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs shrink-0 ${
                            isStaff ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" : "bg-primary/20 text-primary border border-primary/30"
                          }`}>
                            {isStaff ? "👨‍💼" : "🤖"}
                          </div>
                        )}

                        <div
                          className={`max-w-[80%] rounded-2xl p-3 text-xs leading-relaxed ${
                            isCustomer
                              ? "bg-primary text-black font-medium rounded-tr-none shadow-md shadow-primary/10"
                              : isStaff
                              ? "bg-amber-500/10 border border-amber-500/30 text-foreground rounded-tl-none"
                              : "bg-white/5 border border-white/10 text-foreground rounded-tl-none"
                          }`}
                        >
                          {!isCustomer && (
                            <p
                              className={`text-[10px] font-bold mb-1 ${
                                isStaff ? "text-amber-400 uppercase tracking-wider" : "text-primary"
                              }`}
                            >
                              {isStaff ? t("publicChat.humanAdvisor") : assistantDisplayName}
                            </p>
                          )}
                          <p className="whitespace-pre-wrap">{m.content}</p>
                          <span className={`text-[9px] block text-right mt-1 opacity-60 ${
                            isCustomer ? "text-black/80" : "text-text-secondary"
                          }`}>
                            {new Date(m.createdAt).toLocaleTimeString(language === "en" ? "en-US" : "es-MX", { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {/* Primer mensaje mientras se crea la conversación */}
                  {pendingText && !conversationId && (
                    <div className="flex justify-end">
                      <div className="max-w-[80%] rounded-2xl rounded-tr-none p-3 text-xs leading-relaxed bg-primary text-black font-medium opacity-70">
                        <p className="whitespace-pre-wrap">{pendingText}</p>
                      </div>
                    </div>
                  )}

                  {sendError && (
                    <p role="alert" className="text-xs text-amber-400 text-center px-2">{sendError}</p>
                  )}

                  {/* Indicador de escritura */}
                  {isBotTyping && (
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center text-xs text-primary shrink-0">
                        🤖
                      </div>
                      <div className="bg-white/5 border border-white/10 rounded-2xl rounded-tl-none px-3 py-2 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" />
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:0.4s]" />
                      </div>
                    </div>
                  )}

                </>
              )}
            </div>

            {uid && nameSubmitted && conversationId && (
              <button
                type="button"
                onClick={handleRequestHuman}
                className="py-1.5 text-[11px] text-text-secondary hover:text-primary border-t border-white/10 cursor-pointer"
              >
                {t("publicChat.talkToPerson")}
              </button>
            )}

            {/* Input Bar */}
            {uid && nameSubmitted && (
              <form onSubmit={handleSendMessage} className="p-3 border-t border-white/10 bg-card/40 flex gap-2">
                <input
                  type="text"
                  placeholder={t("publicChat.inputPlaceholder")}
                  maxLength={4000}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  className="flex-1 bg-input/40 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-primary transition-all placeholder:text-text-secondary/60"
                />
                <button
                  type="submit"
                  disabled={!inputValue.trim() || isBotTyping}
                  className="bg-primary text-black font-semibold p-2 rounded-xl hover:bg-primary/90 transition-all disabled:opacity-40 shrink-0 cursor-pointer"
                  aria-label={t("publicChat.sendMessage")}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                </button>
              </form>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Launcher Button */}
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => setIsOpen(!isOpen)}
        className="w-14 h-14 rounded-full bg-primary text-black shadow-xl shadow-primary/30 flex items-center justify-center cursor-pointer border-2 border-white/20 relative"
        aria-label={t("publicChat.openChat")}
      >
        <span className="text-2xl">{isOpen ? "✕" : "💬"}</span>
        {!isOpen && (
          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-background animate-pulse" />
        )}
      </motion.button>
    </div>
  );
}
