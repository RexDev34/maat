# Firebase AI Logic & Function Calling - MAAT Web

This document describes the Firebase AI Logic (`firebase/ai`) integration implemented in `apps/web/src/lib/ai-logic.ts` and `packages/firebase/src/index.ts`.

---

## 1. SDK & Supported Gemini Models

- **Package**: `firebase` (`11.10.0`), submodule `firebase/ai` (`@firebase/ai@1.4.1`).
- **Backends Supported**:
  - `GoogleAIBackend` (default, Gemini Developer API via Firebase AI Logic)
  - `VertexAIBackend('us-central1')` (configurable via `NEXT_PUBLIC_FIREBASE_AI_BACKEND=VERTEX_AI`)
- **Supported Model Identifiers**:
  - `gemini-2.5-flash` (default)
  - `gemini-2.5-pro`
  - `gemini-2.5-flash-lite`
  - `gemini-2.0-flash`

No external OpenAI, Anthropic, or raw Gemini REST API keys are used or stored in client code.

---

## 2. Strongly Typed Tool Declarations

Customer-facing tools (`CUSTOMER_TOOL_DECLARATIONS` in `apps/web/src/lib/ai-logic.ts`) use `Schema.object`, `Schema.string`, and `Schema.boolean` from `firebase/ai`:

1. `searchProducts`: Searches `businesses/{businessId}/products` by query, category, and stock status.
2. `getProductDetails`: Retrieves public details and dynamic attributes by `productId` or `sku`.
3. `checkStock`: Retrieves real-time `inStock` and `availableQuantity`.
4. `getProductPrice`: Retrieves current `price` and `currency`.
5. `checkCompatibility`: Verifies confirmed compatibility between a product/part and a target model (`CONFIRMED_COMPATIBLE`, `CONFIRMED_INCOMPATIBLE`, or `UNVERIFIED`).
6. `searchServices`: Searches active public services in `businesses/{businessId}/services`.
7. `checkServiceAvailability`: Verifies whether a service is active and not expired.
8. `getBusinessInfo`: Retrieves address, opening hours, contact phones, WhatsApp, email, and active policies from `businesses/{businessId}` and `aiKnowledge`.
9. `requestHumanAssistance`: Signals human escalation when the customer requests a human agent, submits a complaint, or asks a question that cannot be verified from Firestore.

---

## 3. Bounded Tool Execution & Anti-Hallucination Rules

- **Max tool calls per turn**: Bounded at `4` (`AI_CHAT_LIMITS.MAX_TOOL_CALLS_PER_TURN`).
- **Duplicate call protection**: Identical `(toolName, args)` calls within the same turn are blocked by `validateToolExecutionBounds`.
- **Disabled tool protection**: Both the client runner and the backend Cloud Functions check `aiConfig.enabledTools` before executing any tool.
- **Bounded context window**: `buildBoundedConversationContext` limits history to the 20 most recent messages (max 16,000 characters) and prepends a concise summary header when older messages are truncated.
- **Dynamic Grounding**: Prior AI messages are never treated as authoritative for current prices or stock; the system instruction directs Gemini to invoke `checkStock` / `getProductPrice` / `searchProducts` for current commercial data.
