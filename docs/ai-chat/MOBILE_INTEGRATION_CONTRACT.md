# MAAT Mobile (Flutter) Integration Contract - AI Chat, Gemini Assistant & Human Support

Contract Version: `1.0.0`  
Target Platform: MAAT Mobile (Flutter / Dart) & MAAT Web (Next.js / TypeScript)  
Firebase Project: `maat-business-platform`

This document defines the canonical backend, Firestore, Firebase AI Logic (`firebase_ai`), Cloud Functions (`cloud_functions`), and FCM (`firebase_messaging`) contracts implemented in MAAT Web and shared with the future MAAT Mobile Flutter application.

---

## 1. Canonical Firestore Schema

All operational AI Chat data lives inside the tenant's business hierarchy (`businesses/{businessId}/...`), supplemented by top-level canonical membership, assignment, and user device token collections:

```text
businesses/{businessId}/
  aiConfig/assistant
  aiKnowledge/{knowledgeId}
  conversations/{conversationId}
    messages/{messageId}
  adminSessions/{sessionId}
    messages/{messageId}
  aiUsage/{usageId}

businessMembers/{businessId}_{uid}
supportAssignments/{assignmentId}
users/{uid}/deviceTokens/{tokenId}
```

---

## 2. TypeScript Interfaces (`@maat/types`)

The canonical TypeScript interfaces live in `packages/types/src/ai-chat.ts` and are exported from `@maat/types`:

```typescript
export type ConversationStatus = 'open' | 'pending' | 'resolved' | 'closed';
export type ControlMode = 'AI_ACTIVE' | 'HUMAN_ACTIVE' | 'AI_ASSISTED';
export type MessageSenderType = 'CUSTOMER' | 'AI' | 'ADMIN' | 'SYSTEM';
export type MessageContentType = 'text' | 'product_card' | 'service_card' | 'system_event' | 'handoff_request';
export type MessageDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'rejected_stale';
export type SupportedGeminiModel = 'gemini-2.5-flash' | 'gemini-2.5-pro' | 'gemini-2.5-flash-lite' | 'gemini-2.0-flash';
```

---

## 3. Dart-Compatible Model Definitions and JSON Examples

### 3.1 Dart Models (`lib/models/ai_chat_models.dart`)

```dart
import 'package:cloud_firestore/cloud_firestore.dart';

enum ConversationStatus { open, pending, resolved, closed }

enum ControlMode { AI_ACTIVE, HUMAN_ACTIVE, AI_ASSISTED }

enum MessageSenderType { CUSTOMER, AI, ADMIN, SYSTEM }

class AIConversation {
  final String id;
  final String businessId;
  final String customerId;
  final String customerName;
  final String channel;
  final ConversationStatus status;
  final ControlMode controlMode;
  final int controlVersion;
  final String? assignedAdminId;
  final String? assignedAdminName;
  final String lastMessage;
  final DateTime lastMessageAt;
  final int unreadByAdmin;
  final int unreadByCustomer;
  final String? handoffReason;
  final DateTime createdAt;
  final DateTime updatedAt;

  const AIConversation({
    required this.id,
    required this.businessId,
    required this.customerId,
    required this.customerName,
    required this.channel,
    required this.status,
    required this.controlMode,
    required this.controlVersion,
    this.assignedAdminId,
    this.assignedAdminName,
    required this.lastMessage,
    required this.lastMessageAt,
    required this.unreadByAdmin,
    required this.unreadByCustomer,
    this.handoffReason,
    required this.createdAt,
    required this.updatedAt,
  });

  factory AIConversation.fromFirestore(DocumentSnapshot<Map<String, dynamic>> doc) {
    final data = doc.data() ?? <String, dynamic>{};
    return AIConversation(
      id: doc.id,
      businessId: data['businessId'] as String? ?? '',
      customerId: data['customerId'] as String? ?? '',
      customerName: data['customerName'] as String? ?? 'Cliente',
      channel: data['channel'] as String? ?? 'mobile',
      status: ConversationStatus.values.firstWhere(
        (e) => e.name == (data['status'] as String? ?? 'open'),
        orElse: () => ConversationStatus.open,
      ),
      controlMode: ControlMode.values.firstWhere(
        (e) => e.name == (data['controlMode'] as String? ?? 'AI_ACTIVE'),
        orElse: () => ControlMode.AI_ACTIVE,
      ),
      controlVersion: (data['controlVersion'] as num?)?.toInt() ?? 1,
      assignedAdminId: data['assignedAdminId'] as String?,
      assignedAdminName: data['assignedAdminName'] as String?,
      lastMessage: data['lastMessage'] as String? ?? '',
      lastMessageAt: _parseTimestamp(data['lastMessageAt']),
      unreadByAdmin: (data['unreadByAdmin'] as num?)?.toInt() ?? 0,
      unreadByCustomer: (data['unreadByCustomer'] as num?)?.toInt() ?? 0,
      handoffReason: data['handoffReason'] as String?,
      createdAt: _parseTimestamp(data['createdAt']),
      updatedAt: _parseTimestamp(data['updatedAt']),
    );
  }

  static DateTime _parseTimestamp(dynamic value) {
    if (value is Timestamp) return value.toDate();
    if (value is String) return DateTime.tryParse(value) ?? DateTime.now();
    return DateTime.now();
  }
}

class AIMessage {
  final String id;
  final String conversationId;
  final String businessId;
  final String senderId;
  final String? senderName;
  final MessageSenderType senderType;
  final String content;
  final String contentType;
  final DateTime createdAt;
  final String status;
  final Map<String, dynamic> metadata;
  final String? replyTo;
  final String requestId;

  const AIMessage({
    required this.id,
    required this.conversationId,
    required this.businessId,
    required this.senderId,
    this.senderName,
    required this.senderType,
    required this.content,
    required this.contentType,
    required this.createdAt,
    required this.status,
    required this.metadata,
    this.replyTo,
    required this.requestId,
  });

  factory AIMessage.fromFirestore(DocumentSnapshot<Map<String, dynamic>> doc) {
    final data = doc.data() ?? <String, dynamic>{};
    return AIMessage(
      id: doc.id,
      conversationId: data['conversationId'] as String? ?? '',
      businessId: data['businessId'] as String? ?? '',
      senderId: data['senderId'] as String? ?? '',
      senderName: data['senderName'] as String?,
      senderType: MessageSenderType.values.firstWhere(
        (e) => e.name == (data['senderType'] as String? ?? 'CUSTOMER'),
        orElse: () => MessageSenderType.CUSTOMER,
      ),
      content: data['content'] as String? ?? '',
      contentType: data['contentType'] as String? ?? 'text',
      createdAt: AIConversation._parseTimestamp(data['createdAt']),
      status: data['status'] as String? ?? 'sent',
      metadata: Map<String, dynamic>.from(data['metadata'] as Map? ?? {}),
      replyTo: data['replyTo'] as String?,
      requestId: data['requestId'] as String? ?? doc.id,
    );
  }
}
```

### 3.2 Canonical JSON Wire Format Examples

Conversation document (`businesses/{businessId}/conversations/{conversationId}`):
```json
{
  "id": "conv_req_1763560000_ab12cd",
  "businessId": "biz_celulares_01",
  "customerId": "uid_cust_9988",
  "customerName": "Mariana Lopez",
  "customerEmail": "mariana@example.com",
  "customerPhone": "+525512345678",
  "channel": "mobile",
  "status": "open",
  "controlMode": "AI_ACTIVE",
  "controlVersion": 1,
  "assignedAdminId": null,
  "assignedAdminName": null,
  "lastMessage": "Contamos con Display Samsung A55 5G OLED en $590.00 MXN (8 disponibles).",
  "lastMessageAt": "2026-11-19T18:30:00.000Z",
  "lastMessageSenderType": "AI",
  "unreadByAdmin": 0,
  "unreadByCustomer": 1,
  "handoffReason": null,
  "pendingSuggestion": null,
  "createdAt": "2026-11-19T18:29:50.000Z",
  "updatedAt": "2026-11-19T18:30:00.000Z"
}
```

Message document (`businesses/{businessId}/conversations/{conversationId}/messages/{messageId}`):
```json
{
  "id": "msg_ai_aireq_1763560002_xy98",
  "conversationId": "conv_req_1763560000_ab12cd",
  "businessId": "biz_celulares_01",
  "senderId": "gemini-assistant",
  "senderName": "Asistente IA",
  "senderType": "AI",
  "content": "Contamos con Display Samsung A55 5G OLED en $590.00 MXN (8 disponibles).",
  "contentType": "text",
  "createdAt": "2026-11-19T18:30:00.000Z",
  "status": "sent",
  "metadata": {
    "model": "gemini-2.5-flash",
    "toolsUsed": ["searchProducts", "checkStock"],
    "requestId": "aireq_1763560002_xy98",
    "controlVersion": 1,
    "promptTokens": 310,
    "completionTokens": 45,
    "totalTokens": 355,
    "latencyMs": 840
  },
  "replyTo": null,
  "requestId": "aireq_1763560002_xy98"
}
```

---

## 4. Callable Function Names (Region: `us-central1`)

| Function Name | Category | Caller Role |
|---|---|---|
| `createConversation` | Conversation Lifecycle | Customer or Active Business Staff |
| `sendCustomerMessage` | Customer Messaging | Conversation Owner Customer |
| `commitAIReply` | AI Reply Persistence & Concurrency Gate | Conversation Owner Customer or Staff |
| `sendAdminMessage` | Human Support Messaging | Active Business Staff |
| `setControlMode` | Human Intervention Handover | Active Business Staff |
| `assignConversation` | Staff Assignment | Business Manager, Admin, or Owner (or Self) |
| `resolveConversation` | Lifecycle Resolution | Active Business Staff |
| `updateAIConfig` | Business AI Configuration | Business Owner or Admin |
| `manageAIKnowledge` | Commercial Knowledge Base CRUD | Business Owner or Admin |
| `searchProducts` | Read-Only Business Tool | Authorized Conversation Caller |
| `getProductDetails` | Read-Only Business Tool | Authorized Conversation Caller |
| `checkStock` | Read-Only Business Tool | Authorized Conversation Caller |
| `getProductPrice` | Read-Only Business Tool | Authorized Conversation Caller |
| `checkCompatibility` | Read-Only Business Tool | Authorized Conversation Caller |
| `searchServices` | Read-Only Business Tool | Authorized Conversation Caller |
| `checkServiceAvailability` | Read-Only Business Tool | Authorized Conversation Caller |
| `getBusinessInfo` | Read-Only Business Tool | Authorized Conversation Caller |
| `summarizeConversation` | Private Administrator Copilot | Active Business Staff |
| `suggestResponse` | Private Administrator Copilot | Active Business Staff |
| `analyzeCustomerRequest` | Private Administrator Copilot | Active Business Staff |
| `registerDeviceToken` | FCM Push Notifications | Any Authenticated User |

---

## 5. Request Payloads

### `createConversation`
```json
{
  "businessId": "biz_celulares_01",
  "customerName": "Mariana Lopez",
  "customerEmail": "mariana@example.com",
  "customerPhone": "+525512345678",
  "channel": "mobile",
  "initialMessage": "Hola, tienen pantalla para Samsung A55?",
  "requestId": "req_1763560000_ab12cd"
}
```

### `sendCustomerMessage`
```json
{
  "businessId": "biz_celulares_01",
  "conversationId": "conv_req_1763560000_ab12cd",
  "content": "Cual es el precio y cuantas tienen en existencia?",
  "contentType": "text",
  "replyTo": null,
  "requestId": "req_1763560015_ef34gh"
}
```

### `commitAIReply`
```json
{
  "businessId": "biz_celulares_01",
  "conversationId": "conv_req_1763560000_ab12cd",
  "content": "El Display Samsung A55 5G OLED tiene un precio de $590.00 MXN y contamos con 8 unidades disponibles.",
  "requestId": "aireq_1763560017_jk56lm",
  "expectedControlVersion": 1,
  "model": "gemini-2.5-flash",
  "toolsUsed": ["searchProducts", "checkStock", "getProductPrice"],
  "promptTokens": 340,
  "completionTokens": 48,
  "totalTokens": 388,
  "latencyMs": 910,
  "requestHumanHandoff": false
}
```

### `setControlMode`
```json
{
  "businessId": "biz_celulares_01",
  "conversationId": "conv_req_1763560000_ab12cd",
  "targetControlMode": "HUMAN_ACTIVE",
  "reason": "Intervencion solicitada por supervisor de tienda"
}
```

---

## 6. Response Payloads

### `sendCustomerMessage` Response
```json
{
  "message": { "...AIMessage..." },
  "conversation": {
    "id": "conv_req_1763560000_ab12cd",
    "status": "open",
    "controlMode": "AI_ACTIVE",
    "controlVersion": 1,
    "aiShouldRespond": true
  }
}
```

### `commitAIReply` Response
```json
{
  "committed": true,
  "modeResult": "DELIVERED_TO_CUSTOMER",
  "message": { "...AIMessage..." },
  "currentControlVersion": 1,
  "currentControlMode": "AI_ACTIVE"
}
```
Possible `modeResult` values:
- `DELIVERED_TO_CUSTOMER`: Persisted in `messages` subcollection and visible to customer.
- `SAVED_AS_SUGGESTION`: Conversation was in `AI_ASSISTED` mode; saved in `conversation.pendingSuggestion` for admin approval.
- `REJECTED_STALE_VERSION`: `expectedControlVersion !== conversation.controlVersion`; an admin took control while AI was generating.
- `REJECTED_CONTROL_MODE`: Conversation is in `HUMAN_ACTIVE`, `closed`, or AI is disabled.

---

## 7. Error Codes

All callable functions use standard Firebase `HttpsError` codes:
- `unauthenticated`: Missing or expired Firebase Auth token.
- `permission-denied`: Caller does not belong to the business, lacks required role (`OWNER`, `ADMIN`, `MANAGER`, `CASHIER`), or does not own the customer conversation.
- `invalid-argument`: Missing required field, invalid `requestId`, unsupported Gemini model, or message exceeding 4,000 characters.
- `not-found`: Business or conversation document does not exist.
- `failed-precondition`: Attempting to message a `closed` conversation.
- `resource-exhausted`: Rate limit exceeded (15 msg/min) or monthly subscription AI quota reached.

---

## 8. Authentication Requirements

- Every client operation requires an authenticated Firebase user (`FirebaseAuth.instance.currentUser != null`).
- Customers may authenticate via Email/Password, Google, Phone Auth, or Firebase Anonymous Auth upgraded to permanent credentials.
- Staff members must have an active membership record in `businesses/{businessId}/employees/{uid}`, `businesses/{businessId}/members/{uid}`, or `businessMembers/{businessId}_{uid}`.

---

## 9. App Check Requirements

- Flutter must initialize `FirebaseAppCheck.instance.activate(...)` before calling Firestore or Cloud Functions:
  - Android: `AndroidProvider.playIntegrity` (debug provider in local development).
  - iOS: `AppleProvider.appAttestWithDeviceCheckFallback`.
- Cloud Functions honor `enforceAppCheck: process.env.ENFORCE_APP_CHECK === "true"`.

---

## 10. Firestore Collection Paths

| Entity | Canonical Path |
|---|---|
| Business AI Config | `businesses/{businessId}/aiConfig/assistant` |
| Business Knowledge Entry | `businesses/{businessId}/aiKnowledge/{knowledgeId}` |
| Conversation | `businesses/{businessId}/conversations/{conversationId}` |
| Conversation Message | `businesses/{businessId}/conversations/{conversationId}/messages/{messageId}` |
| Admin Copilot Session | `businesses/{businessId}/adminSessions/{sessionId}` |
| Admin Copilot Message | `businesses/{businessId}/adminSessions/{sessionId}/messages/{messageId}` |
| Monthly AI Usage | `businesses/{businessId}/aiUsage/month:{YYYY-MM}` |
| Business Membership | `businessMembers/{businessId}_{uid}` |
| Support Assignment | `supportAssignments/{assignmentId}` |
| User FCM Token | `users/{uid}/deviceTokens/{tokenId}` |

---

## 11. Query Patterns

- **Customer Inbox (Flutter Customer App)**:
  ```dart
  FirebaseFirestore.instance
      .collection('businesses')
      .doc(businessId)
      .collection('conversations')
      .where('customerId', isEqualTo: currentUser.uid)
      .orderBy('lastMessageAt', descending: true)
      .limit(25)
      .snapshots();
  ```
- **Admin Support Inbox (Flutter/Web Admin)**:
  ```dart
  FirebaseFirestore.instance
      .collection('businesses')
      .doc(businessId)
      .collection('conversations')
      .orderBy('lastMessageAt', descending: true)
      .limit(100)
      .snapshots();
  ```
- **Conversation Message Stream**:
  ```dart
  FirebaseFirestore.instance
      .collection('businesses')
      .doc(businessId)
      .collection('conversations')
      .doc(conversationId)
      .collection('messages')
      .orderBy('createdAt', descending: false)
      .limit(200)
      .snapshots();
  ```

---

## 12. Security Permissions

- **Customers**:
  - Can read only conversations where `resource.data.customerId == request.auth.uid`.
  - Cannot read or write `aiConfig`, `aiKnowledge`, `adminSessions`, `aiUsage`, or other customers' conversations.
  - Cannot modify `controlMode`, `controlVersion`, `assignedAdminId`, or `status`.
  - Cannot directly write documents with `senderType == 'AI'` or `senderType == 'ADMIN'`.
- **Business Staff (`CASHIER`, `MANAGER`, `ADMIN`, `OWNER`)**:
  - Can read and respond to conversations in their active `businessId`.
  - Can change `controlMode` and access private `adminSessions`.
  - Only `MANAGER`, `ADMIN`, and `OWNER` can assign conversations to other staff members.
  - Only `ADMIN` and `OWNER` can modify `aiConfig/assistant` and `aiKnowledge`.

---

## 13. Message Types

- `senderType`: `'CUSTOMER' | 'AI' | 'ADMIN' | 'SYSTEM'`
- `contentType`: `'text' | 'product_card' | 'service_card' | 'system_event' | 'handoff_request'`
- `status`: `'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'rejected_stale'`

---

## 14. Conversation Status Definitions

Lifecycle status (`status`) is independent from AI control mode (`controlMode`):
- `open`: Active conversation awaiting or exchanging messages.
- `pending`: Escalated to human support or awaiting specialist follow-up.
- `resolved`: Issue addressed; can be reopened if the customer sends a new message.
- `closed`: Permanently archived conversation; no new messages allowed unless explicitly reopened to `open` by an administrator.

---

## 15. Control Mode Definitions

- `AI_ACTIVE`: Default mode. Gemini automatically responds to customer messages using read-only business tools.
- `HUMAN_ACTIVE`: Administrator controls the conversation. Automatic customer-facing AI responses are blocked. Private Admin Copilot remains available.
- `AI_ASSISTED`: Gemini generates suggested responses stored in `conversation.pendingSuggestion`. An administrator must explicitly approve and send them.

Every transition increments `controlVersion` (`int`), invalidating any in-flight AI generation started under an older version.

---

## 16. Real-Time Subscription Requirements

- Flutter clients must subscribe to both the conversation document (`conversations/{conversationId}`) and the `messages` subcollection (`conversations/{conversationId}/messages`).
- Listening to the conversation document allows the customer UI to display real-time banners when an administrator takes control (`controlMode == 'HUMAN_ACTIVE'`) or resumes AI (`controlMode == 'AI_ACTIVE'`).

---

## 17. Notification Event Definitions

Registered via `registerDeviceToken` callable function. Every FCM payload contains `data`:
```json
{
  "businessId": "biz_celulares_01",
  "conversationId": "conv_req_1763560000_ab12cd",
  "eventType": "CHAT_ADMIN_RESPONSE",
  "clickAction": "/admin/chat?conversationId=conv_req_1763560000_ab12cd"
}
```
Supported `eventType` values:
- `CHAT_NEW_CUSTOMER_MESSAGE`
- `CHAT_HUMAN_ASSISTANCE_REQUESTED`
- `CHAT_CONVERSATION_ASSIGNED`
- `CHAT_ADMIN_RESPONSE`
- `CHAT_AI_RESPONSE`
- `CHAT_CONVERSATION_RESOLVED`

Private administrator copilot messages never trigger customer push notifications.

---

## 18. AI Logic Integration Requirements (`firebase_ai` in Flutter)

- Use the official `firebase_ai` Flutter package (`FirebaseAI.googleAI()` or `FirebaseAI.vertexAI()`).
- Never embed raw Gemini REST API keys in the Flutter binary.
- Customer workflow:
  1. Call `sendCustomerMessage` callable function.
  2. Read `response.conversation.aiShouldRespond` and `expectedControlVersion = response.conversation.controlVersion`.
  3. If `aiShouldRespond == true`, run `GenerativeModel.startChat()` with the customer tool declarations.
  4. When Gemini returns `functionCalls`, invoke the corresponding callable function (`searchProducts`, `checkStock`, `getProductPrice`, `checkCompatibility`, `searchServices`, `checkServiceAvailability`, `getBusinessInfo`) and pass `FunctionResponse` back to the chat session.
  5. Submit the final text and `expectedControlVersion` to `commitAIReply`.

---

## 19. Tool Calling Contracts

Customer-facing read-only tools:
- `searchProducts({ businessId, conversationId, query, category?, onlyInStock? })`
- `getProductDetails({ businessId, conversationId, productId?, sku? })`
- `checkStock({ businessId, conversationId, productId?, productName? })`
- `getProductPrice({ businessId, conversationId, productId?, productName? })`
- `checkCompatibility({ businessId, conversationId, productOrPartQuery, targetModel })`
- `searchServices({ businessId, conversationId, query? })`
- `checkServiceAvailability({ businessId, conversationId, serviceId?, serviceName? })`
- `getBusinessInfo({ businessId, conversationId, topic? })`
- `requestHumanAssistance({ reason })`

All product tool responses strip internal fields (`cost`, `supplier`, `lowStockThreshold`, `minStockAlert`).

---

## 20. Versioning and Compatibility Rules

1. **Additive Schema Evolution**: New optional fields may be added to `AIConversation` or `AIMessage`; existing required fields and enum identifiers (`AI_ACTIVE`, `HUMAN_ACTIVE`, `AI_ASSISTED`, `open`, `pending`, `resolved`, `closed`) must not be renamed without a major contract version bump.
2. **Idempotency**: All write operations require a client-generated `requestId` (`^[a-zA-Z0-9._:-]+$`). Retrying with the same `requestId` returns the existing record without duplicating messages.
3. **Optimistic Concurrency**: `commitAIReply` always requires `expectedControlVersion`. Clients must handle `modeResult == 'REJECTED_STALE_VERSION'` as a normal non-error state when an administrator takes control mid-generation.
