# Private Administrator AI Copilot - MAAT Web

This document describes the architecture and security boundaries of the Private Administrator Copilot implemented in `functions/src/admin-copilot/`, `apps/web/src/lib/ai-chat.ts`, and `apps/web/src/components/chat/AdminCopilotPanel.tsx`.

---

## 1. Separation from Customer-Facing AI

| Dimension | Customer-Facing AI Assistant | Private Administrator Copilot |
|---|---|---|
| Target User | Customer | Authenticated Business Staff (`OWNER`, `ADMIN`, `MANAGER`, `CASHIER`) |
| Firestore Storage | `businesses/{businessId}/conversations/{conversationId}/messages` | `businesses/{businessId}/adminSessions/{sessionId}/messages` |
| System Instruction | `buildCustomerSystemInstruction` | `buildAdminCopilotSystemInstruction` |
| Tool Declarations | `CUSTOMER_TOOL_DECLARATIONS` (filtered by `aiConfig.enabledTools`) | `ADMIN_COPILOT_TOOL_DECLARATIONS` |
| Delivery Behavior | Automatic in `AI_ACTIVE`; Pending suggestion in `AI_ASSISTED`; Blocked in `HUMAN_ACTIVE` | Always private to admin; "Copy to Customer Composer" never sends automatically |
| Push Notifications | Can notify customer on `DELIVERED_TO_CUSTOMER` | Never triggers customer push notifications |

---

## 2. Copilot Capabilities

1. **Executive Conversation Summary (`summarizeConversation`)**:
   - Synthesizes customer intent, conversation status, control mode version, message counts, and escalation reason.
   - Persists in `adminSessions/{sessionId}/messages` and caches a concise preview on `conversation.summary`.
2. **Professional Response Suggestion (`suggestResponse`)**:
   - Cross-references the customer's latest message against verified products and services in Firestore.
   - Prepares a draft response that the administrator can copy into the customer composer with one click and edit before sending.
3. **Customer Request & Catalog Analysis (`analyzeCustomerRequest`)**:
   - Analyzes customer needs, lists matching products with SKUs, prices, and real stock quantities, and recommends the next operational step.
   - Supports freeform private administrator prompts.

---

## 3. Hard Restrictions

The Private Administrator Copilot cannot:
- Send messages directly to customers.
- Modify product prices or inventory stock.
- Modify business settings or AI configuration.
- Execute POS sales or confirm transactions.
- Change conversation ownership or `controlMode` independently.
