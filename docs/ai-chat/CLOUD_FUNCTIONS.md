# Cloud Functions Architecture - MAAT AI Chat

All backend functions are implemented as 2nd Generation Firebase Cloud Functions (`firebase-functions/v2/https`) in `functions/src/` targeting Node.js 20 and region `us-central1`.

---

## 1. Module Structure

```text
functions/src/
  index.ts
  chat/
    createConversation.ts
    sendCustomerMessage.ts
    commitAIReply.ts
    sendAdminMessage.ts
    setControlMode.ts
    assignConversation.ts
    resolveConversation.ts
    updateAIConfig.ts
    manageAIKnowledge.ts
  business-tools/
    catalogHelpers.ts
    searchProducts.ts
    getProductDetails.ts
    checkStock.ts
    getProductPrice.ts
    checkCompatibility.ts
    searchServices.ts
    checkServiceAvailability.ts
    getBusinessInfo.ts
  admin-copilot/
    copilotHelpers.ts
    summarizeConversation.ts
    suggestResponse.ts
    analyzeCustomerRequest.ts
  notifications/
    fcm.ts
  security/
    authorization.ts
    validation.ts
    rateLimits.ts
    ownership.ts
    entitlements.ts
  shared/
    constants.ts
    errors.ts
    firestore.ts
    types.ts
    usage.ts
```

---

## 2. Core Workflows

### 2.1 Customer Message & AI Reply Commit Workflow

1. **Customer Message Submission (`sendCustomerMessage`)**:
   - Verifies Firebase Auth (`verifyAuthenticated`) and conversation ownership (`verifyConversationAccess`).
   - Enforces sliding-window rate limit (`15 messages / 60s` per user per business).
   - Executes a Firestore transaction checking idempotency (`msg_cust_{requestId}`), verifying the conversation is not `closed`, persisting the `CUSTOMER` message, incrementing `unreadByAdmin`, and reading `aiConfig/assistant`.
   - Returns `{ message, conversation: { id, status, controlMode, controlVersion, aiShouldRespond } }`.
2. **Firebase AI Logic Execution & Tool Calling**:
   - When `aiShouldRespond` is `true`, the client captures `expectedControlVersion = conversation.controlVersion` and runs Gemini with the enabled read-only tool declarations.
   - Any tool requested by Gemini invokes the corresponding callable function (`searchProducts`, `getProductDetails`, `checkStock`, `getProductPrice`, `checkCompatibility`, `searchServices`, `checkServiceAvailability`, `getBusinessInfo`), which independently authenticates the caller, checks rate limits, verifies the tool is enabled in `aiConfig/assistant`, queries only the target `businessId` collections, and strips confidential fields.
3. **Transactional Commit & Concurrency Gate (`commitAIReply`)**:
   - Verifies conversation access, rate limits, and monthly subscription plan quotas (`enforceAIEntitlementQuota`).
   - Runs a Firestore transaction that compares `expectedControlVersion` against the current `conversation.controlVersion`:
     - If `expectedControlVersion !== conversation.controlVersion`, returns `modeResult: "REJECTED_STALE_VERSION"` without writing the message.
     - If `conversation.controlMode === "HUMAN_ACTIVE"`, returns `modeResult: "REJECTED_CONTROL_MODE"`.
     - If `conversation.controlMode === "AI_ASSISTED"` or `automaticReplies === false`, stores the response in `conversation.pendingSuggestion` (`modeResult: "SAVED_AS_SUGGESTION"`).
     - If `conversation.controlMode === "AI_ACTIVE"`, persists the `AI` message (`msg_ai_{requestId}`), updates `lastMessage`, and if `requestHumanHandoff === true`, atomically transitions `controlMode` to `"HUMAN_ACTIVE"`, increments `controlVersion`, and sets `status: "pending"`.
   - Updates `businesses/{businessId}/aiUsage/month:{YYYY-MM}` and dispatches FCM notifications.

### 2.2 Human Takeover & Concurrency Control (`setControlMode`, `sendAdminMessage`)

- Whenever an administrator clicks **Take Control**, switches modes (`AI_ACTIVE`, `HUMAN_ACTIVE`, `AI_ASSISTED`), or sends a message with `takeControl: true`, a Firestore transaction increments `controlVersion` (`controlVersion + 1`), appends a `SYSTEM` audit event message to the conversation timeline, and writes an entry to `businesses/{businessId}/auditLogs`.
- Any pending AI generation that started under an older `controlVersion` is deterministically rejected by `commitAIReply`.
