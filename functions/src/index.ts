import { getApps, initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

if (!getApps().length) {
  initializeApp();
}

setGlobalOptions({
  region: "us-central1",
  maxInstances: 10,
  minInstances: 0,
  memory: "256MiB",
  concurrency: 40,
});

// ============================================================================
// 1. Canonical Web Admin Chat, AI & Human Intervention Functions
// ============================================================================
export { createConversation } from "./chat/createConversation";
export { sendCustomerMessage } from "./chat/sendCustomerMessage";
export { commitAIReply } from "./chat/commitAIReply";
export { sendAdminMessage } from "./chat/sendAdminMessage";
export { setControlMode } from "./chat/setControlMode";
export { assignConversation } from "./chat/assignConversation";
export { resolveConversation } from "./chat/resolveConversation";
export { updateAIConfig } from "./chat/updateAIConfig";
export { manageAIKnowledge } from "./chat/manageAIKnowledge";
export { acceptInvite } from "./staff/acceptInvite";
export {
  onBusinessMemberClaimsSync,
  onBusinessOwnerClaimsSync,
  authSyncTenantClaims,
} from "./security/customClaims";

// ============================================================================
// 2. Authorized Read-Only Business Tools (Consolidated AI Grounding Dispatcher)
// ============================================================================
export { executeBusinessTool } from "./business-tools/executeBusinessTool";

// ============================================================================
// 3. Private Administrator Copilot (Consolidated Dispatcher)
// ============================================================================
export { adminCopilotAction } from "./admin-copilot/adminCopilotAction";

// ============================================================================
// 4. Notifications, Retention, Analytics & Decision AI
// ============================================================================
export { checkPdfRetention } from "./pdf-retention";
export { onSaleCreated } from "./aggregations/salesStats";
export { onServiceOrderStatusChanged } from "./notifications/orderNotifications";
export { aiGetDecisionRecommendations, scheduledDecisionAI } from "./ai/decisionEngine";

// ============================================================================
// 5. Real-Time Marketplace & Public Catalog Sync Triggers
// ============================================================================
export {
  onBusinessWritten,
  onProductWritten,
  onServiceWritten,
} from "./marketplace/publicSync";

// ============================================================================
// 5b. Planes, limites y suscripciones (docs/planes/especificacion-planes.md)
// ============================================================================
export { onBusinessPlanWritten } from "./plans/propagation";
export {
  plansOnProductCreated,
  plansOnProductDeleted,
  plansOnServiceCreated,
  plansOnServiceDeleted,
  plansOnCustomerCreated,
  plansOnCustomerDeleted,
  plansOnServiceOrderCreated,
  plansOnCashShiftWritten,
  plansOnMemberWritten,
  plansOnBusinessCreated,
  plansOnBusinessDeleted,
  plansOnStorageFinalized,
  plansOnStorageDeleted,
} from "./plans/counters";
export { plansDailyMaintenance } from "./plans/maintenance";

// ============================================================================
// 5c. QR de cliente / sucursal / ticket (docs/clientes-qr-contrato.md)
// ============================================================================
export { clientQrOnBusinessCreated } from "./client-qr/ensureQr";
export { clientQrOnCustomerWritten, clientQrOnSaleWritten } from "./client-qr/callables";
export { clientQrDailyRetention } from "./client-qr/retention";

// ============================================================================
// 6. Grouped Cross-Platform & Mobile Callables (Firebase v2 group-fn naming)
//    Deploys cleanly as: chat-startConversation, serviceOrders-getPublicTracking, etc.
// ============================================================================
import {
  chatStartConversation,
  chatSendCustomerMessage,
  chatGetConversation,
  chatRequestHuman,
} from "./chat/mobileAliases";
import {
  serviceOrdersGetPublicTracking,
  serviceOrdersGetMyOrders,
  serviceOrdersSignOrder,
  serviceOrdersUpdateStatus,
} from "./service-orders/getPublicTracking";
import { documentsGetRemissionNote } from "./documents/getRemissionNote";
import {
  paymentsCreatePaymentSheet,
  paymentsCreateCustomerPortalSession,
  paymentsCreateInvoice,
} from "./payments/createPaymentSheet";
import {
  reviewsSubmitReview,
  reviewsReplyToReview,
} from "./reviews/reviews";
import { customersLinkByPhone } from "./customers/linkByPhone";
import { clientQrEnsureMyClientQr } from "./client-qr/ensureQr";
import {
  clientQrAddClientByQr,
  clientQrGetTicket,
  clientQrResolveBranchQr,
  clientQrPreviewClientByQr,
  clientQrUnlinkBusiness,
} from "./client-qr/callables";

export const chat = {
  startConversation: chatStartConversation,
  sendCustomerMessage: chatSendCustomerMessage,
  getConversation: chatGetConversation,
  requestHuman: chatRequestHuman,
};

export const serviceOrders = {
  getPublicTracking: serviceOrdersGetPublicTracking,
  getMyOrders: serviceOrdersGetMyOrders,
  signOrder: serviceOrdersSignOrder,
  updateStatus: serviceOrdersUpdateStatus,
};

export const documents = {
  getRemissionNote: documentsGetRemissionNote,
};

export const payments = {
  createPaymentSheet: paymentsCreatePaymentSheet,
  createCustomerPortalSession: paymentsCreateCustomerPortalSession,
  createInvoice: paymentsCreateInvoice,
};

export const reviews = {
  submitReview: reviewsSubmitReview,
  replyToReview: reviewsReplyToReview,
};

export const customers = {
  linkByPhone: customersLinkByPhone,
};

export const clientQr = {
  ensureMyClientQr: clientQrEnsureMyClientQr,
  previewClientByQr: clientQrPreviewClientByQr,
  addClientByQr: clientQrAddClientByQr,
  unlinkBusiness: clientQrUnlinkBusiness,
  getTicket: clientQrGetTicket,
  resolveBranchQr: clientQrResolveBranchQr,
};
