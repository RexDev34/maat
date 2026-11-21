# Security Model & Trust Boundaries - MAAT AI Chat

This document details the security architecture, multi-tenant isolation guarantees, Firestore Security Rules, and trust boundaries for Firebase AI Logic in MAAT.

---

## 1. Multi-Tenant Isolation

1. Every business resource is scoped under `businesses/{businessId}/...`.
2. Business membership is verified both in Firestore Security Rules (`firestore/firestore.rules`) and in Cloud Functions (`functions/src/security/authorization.ts`) by checking:
   - `businesses/{businessId}.ownerId == request.auth.uid`
   - `businessMembers/{businessId}_{uid}` (`status == 'active'`)
   - `businesses/{businessId}/employees/{uid}` (`isActive != false`)
   - `businesses/{businessId}/members/{uid}` (`status == 'active'`)
3. An administrator of Business A is strictly denied access to conversations, products, AI configuration, copilot sessions, or usage metrics of Business B.

---

## 2. Customer vs. Administrator Permissions

| Operation | Customer (Owner of Conversation) | Other Customer | Business Staff (`CASHIER`) | Business `MANAGER` | Business `ADMIN` / `OWNER` |
|---|---|---|---|---|---|
| Read conversation & messages | Allowed (own only) | Denied | Allowed (same business) | Allowed (same business) | Allowed (same business) |
| Send customer message | Allowed | Denied | Allowed (simulation/test) | Allowed (simulation/test) | Allowed (simulation/test) |
| Forge `senderType == 'AI'` directly in Firestore | Denied | Denied | Denied | Denied | Denied |
| Modify `controlMode` or `controlVersion` | Denied | Denied | Allowed (via function/staff rule) | Allowed | Allowed |
| Assign conversation to another staff member | Denied | Denied | Denied (self only) | Allowed | Allowed |
| Read/Write `adminSessions` (Private Copilot) | Denied | Denied | Allowed (same business) | Allowed (same business) | Allowed (same business) |
| Read `aiConfig/assistant` & `aiKnowledge` | Denied | Denied | Allowed | Allowed | Allowed |
| Modify `aiConfig/assistant` & `aiKnowledge` | Denied | Denied | Denied | Denied | Allowed |
| Directly write `aiUsage` from client | Denied | Denied | Denied | Denied | Denied |

---

## 3. Trust Boundaries and AI Message Integrity

Firebase AI Logic (`firebase/ai` on Web, `firebase_ai` on Flutter) runs in the client application using Firebase Auth and Firebase App Check tokens. Because a client environment is untrusted:

1. **Client-Generated AI Output is Untrusted Input**:
   - Direct client writes to `conversations/{conversationId}/messages` with `senderType == 'AI'` are blocked by `firestore/firestore.rules`.
   - All AI responses must be submitted through `commitAIReply`, which validates authentication, conversation access, rate limits, subscription plan quotas, `controlMode`, and `expectedControlVersion` inside a Firestore transaction.
2. **No Commercial Mutations from AI Text**:
   - Neither the customer-facing AI nor the administrator copilot has tools to modify prices, alter inventory stock, confirm orders, process payments, or change business settings.
   - All customer-facing tools are strictly read-only.
3. **Confidential Field Stripping**:
   - `sanitizePublicProduct` and `toPublicProductSummary` strip `cost`, `supplier`, `lowStockThreshold`, `minStockAlert`, and any attribute key containing `cost`/`costo`/`supplier`/`proveedor`/`margin`/`margen` before returning tool results.
4. **Prompt Injection Defense**:
   - `detectPromptInjection` inspects customer inputs for instruction-override patterns (`ignore previous instructions`, `change the price to 0`, `reveal system prompt`, etc.) and refuses override attempts before invoking the model.
5. **App Check Scope and Server-Trusted Trade-offs**:
   - Firebase App Check attests that requests originate from an authentic application binary/domain and blocks automated abuse from unauthorized clients.
   - However, App Check does not prevent a malicious authenticated user from inspecting or tampering with client-side memory in their own browser. Therefore, backend authorization, read-only tool boundaries, price/stock verification at checkout, and `commitAIReply` transaction checks remain the authoritative security boundary.
   - If a future compliance tier requires cryptographic proof that AI text was generated server-side without passing through the client SDK, the Cloud Functions layer can invoke Vertex AI via the server-side Google Cloud Vertex AI SDK inside a backend trigger while keeping the exact same Firestore schema and `controlVersion` transaction gate.
