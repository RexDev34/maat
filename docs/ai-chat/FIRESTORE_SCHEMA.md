# Firestore Data Architecture - MAAT AI Chat & Support

This document describes the implemented Firestore data architecture for the multi-tenant AI Chat, Human Intervention, Private Administrator Copilot, and AI Usage Tracking modules.

---

## 1. Hierarchy Overview

All business-scoped entities extend the existing `businesses/{businessId}` hierarchy:

```text
businesses/{businessId}/
  aiConfig/assistant
  aiKnowledge/{knowledgeId}
  conversations/{conversationId}
    messages/{messageId}
  adminSessions/{sessionId}
    messages/{messageId}
  aiUsage/{usageId}
  auditLogs/{logId}

businessMembers/{businessId}_{uid}
supportAssignments/{assignmentId}
users/{uid}/deviceTokens/{tokenId}
rateLimits/{businessId}_{uid}_{bucket}
```

---

## 2. Collection Schemas

### 2.1 AI Configuration (`businesses/{businessId}/aiConfig/assistant`)

Stores the tenant-specific Gemini assistant configuration. Validated server-side by `updateAIConfig` and protected by Firestore Security Rules so customers can never read or modify it.

| Field | Type | Description |
|---|---|---|
| `businessId` | `string` | Owning business identifier |
| `enabled` | `boolean` | Master toggle for the AI assistant |
| `model` | `string` | `'gemini-2.5-flash' \| 'gemini-2.5-pro' \| 'gemini-2.5-flash-lite' \| 'gemini-2.0-flash'` |
| `language` | `string` | `'es' \| 'en'` |
| `temperature` | `number` | Generation temperature (`0.0` to `1.0`) |
| `maxOutputTokens` | `number` | Max response tokens (`64` to `4096`) |
| `automaticReplies` | `boolean` | Whether `AI_ACTIVE` delivers replies automatically |
| `humanIntervention` | `map` | `{ autoEscalateOnUncertainty, autoEscalateOnComplaint, notifyAdminsOnHandoff }` |
| `dynamicKnowledge` | `boolean` | Whether `aiKnowledge` entries are injected into grounding |
| `enabledTools` | `string[]` | Authorized customer tool names enabled for this business |
| `businessInstructions` | `string` | Custom business instructions (up to 3,000 chars) |
| `greetingMessage` | `string` | Initial greeting message |
| `fallbackMessage` | `string` | Message used when escalating to human support |
| `createdAt` | `Timestamp` | Creation timestamp |
| `updatedAt` | `Timestamp` | Last update timestamp |
| `updatedBy` | `string` | UID of the administrator who last updated the config |

### 2.2 Dynamic Commercial Knowledge (`businesses/{businessId}/aiKnowledge/{knowledgeId}`)

Stores verified policies, FAQs, warranty terms, payment methods, shipping rules, and compatibility guides.

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Document ID |
| `businessId` | `string` | Owning business ID |
| `title` | `string` | Short title |
| `category` | `string` | `'policy' \| 'faq' \| 'warranty' \| 'shipping' \| 'payment_methods' \| 'promotion' \| 'compatibility_guide' \| 'general'` |
| `content` | `string` | Verified commercial knowledge content |
| `tags` | `string[]` | Search tags |
| `isActive` | `boolean` | Whether active for AI grounding |
| `createdAt` | `Timestamp` | Creation timestamp |
| `updatedAt` | `Timestamp` | Last update timestamp |
| `updatedBy` | `string` | Administrator UID |

### 2.3 Conversation Document (`businesses/{businessId}/conversations/{conversationId}`)

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Conversation ID (`conv_{requestId}`) |
| `businessId` | `string` | Business tenant ID |
| `customerId` | `string` | Authenticated customer UID |
| `customerName` | `string` | Customer display name |
| `customerEmail` | `string` | Optional customer email |
| `customerPhone` | `string` | Optional customer phone |
| `channel` | `string` | `'web' \| 'mobile' \| 'storefront'` |
| `status` | `string` | `'open' \| 'pending' \| 'resolved' \| 'closed'` |
| `controlMode` | `string` | `'AI_ACTIVE' \| 'HUMAN_ACTIVE' \| 'AI_ASSISTED'` |
| `controlVersion` | `number` | Monotonically increasing concurrency counter (starts at `1`) |
| `assignedAdminId` | `string \| null` | UID of assigned staff member |
| `assignedAdminName` | `string \| null` | Name of assigned staff member |
| `lastMessage` | `string` | Preview of latest message |
| `lastMessageAt` | `Timestamp` | Timestamp of latest message |
| `lastMessageSenderType` | `string` | `'CUSTOMER' \| 'AI' \| 'ADMIN' \| 'SYSTEM'` |
| `unreadByAdmin` | `number` | Unread customer messages count for staff |
| `unreadByCustomer` | `number` | Unread replies count for customer |
| `handoffReason` | `string \| null` | Reason recorded when escalated to human support |
| `pendingSuggestion` | `map \| null` | Pending AI suggestion when in `AI_ASSISTED` mode |
| `summary` | `string \| null` | Latest executive summary |
| `createdAt` | `Timestamp` | Creation timestamp |
| `updatedAt` | `Timestamp` | Last update timestamp |

### 2.4 Message Document (`businesses/{businessId}/conversations/{conversationId}/messages/{messageId}`)

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Message ID |
| `conversationId` | `string` | Parent conversation ID |
| `businessId` | `string` | Business tenant ID |
| `senderId` | `string` | UID of sender or `'gemini-assistant'` / `'system'` |
| `senderName` | `string` | Display name of sender |
| `senderType` | `string` | `'CUSTOMER' \| 'AI' \| 'ADMIN' \| 'SYSTEM'` |
| `content` | `string` | Message text content (never contains private system instructions) |
| `contentType` | `string` | `'text' \| 'product_card' \| 'service_card' \| 'system_event' \| 'handoff_request'` |
| `createdAt` | `Timestamp` | Creation timestamp |
| `status` | `string` | `'sending' \| 'sent' \| 'delivered' \| 'read' \| 'failed' \| 'rejected_stale'` |
| `metadata` | `map` | `{ model, toolsUsed, requestId, controlVersion, promptTokens, completionTokens, totalTokens, latencyMs }` |
| `replyTo` | `string \| null` | Optional referenced message ID |
| `requestId` | `string` | Idempotency key |

### 2.5 Private Administrator Sessions (`businesses/{businessId}/adminSessions/{sessionId}`)

Completely separated from customer conversations. Customers have zero read/write access in Firestore Security Rules.

- Session document fields: `id`, `businessId`, `adminId`, `adminName`, `conversationId`, `title`, `createdAt`, `updatedAt`.
- Subcollection `messages/{messageId}` fields: `id`, `sessionId`, `businessId`, `senderId`, `senderType` (`'ADMIN' | 'COPILOT'`), `actionType` (`'summary' | 'suggest_response' | 'analyze_request' | 'custom_prompt'`), `content`, `suggestedCustomerReply`, `metadata`, `createdAt`.

### 2.6 AI Usage (`businesses/{businessId}/aiUsage/{usageId}`)

Document ID is the period key (e.g. `month:2026-11`). Read-only for business staff; written exclusively by backend transactions.

- Tracks `totalConversations`, `humanTakeoverCount`, `totalCustomerMessages`, `totalAiReplies`, `totalAdminReplies`, `totalCopilotRequests`, `toolExecutionCount`, `unansweredQuestionsCount`, `totalResponseTimeMs`, `responseCountForAvg`, `promptTokens`, `completionTokens`, `totalTokens`, `estimatedCostUsd`, and `byModel` breakdown.

---

## 3. Composite Indexes (`firestore/firestore.indexes.json`)

Composite indexes are configured in `firestore/firestore.indexes.json` for:
- `conversations`: `(status ASC, lastMessageAt DESC)`
- `conversations`: `(controlMode ASC, lastMessageAt DESC)`
- `conversations`: `(assignedAdminId ASC, lastMessageAt DESC)`
- `conversations`: `(customerId ASC, lastMessageAt DESC)`
- `messages`: `(requestId ASC, createdAt ASC)`
- `adminSessions`: `(adminId ASC, updatedAt DESC)`
- `aiKnowledge`: `(isActive ASC, category ASC, updatedAt DESC)`
