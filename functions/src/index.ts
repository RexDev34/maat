import { getApps, initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

if (!getApps().length) {
  initializeApp();
}

setGlobalOptions({
  region: "us-central1",
  maxInstances: 10,
});

// Chat & Human Intervention Functions
export { createConversation } from "./chat/createConversation";
export { sendCustomerMessage } from "./chat/sendCustomerMessage";
export { commitAIReply } from "./chat/commitAIReply";
export { sendAdminMessage } from "./chat/sendAdminMessage";
export { setControlMode } from "./chat/setControlMode";
export { assignConversation } from "./chat/assignConversation";
export { resolveConversation } from "./chat/resolveConversation";
export { updateAIConfig } from "./chat/updateAIConfig";
export { manageAIKnowledge } from "./chat/manageAIKnowledge";

// Authorized Read-Only Business Tools
export { searchProducts } from "./business-tools/searchProducts";
export { getProductDetails } from "./business-tools/getProductDetails";
export { checkStock } from "./business-tools/checkStock";
export { getProductPrice } from "./business-tools/getProductPrice";
export { checkCompatibility } from "./business-tools/checkCompatibility";
export { searchServices } from "./business-tools/searchServices";
export { checkServiceAvailability } from "./business-tools/checkServiceAvailability";
export { getBusinessInfo } from "./business-tools/getBusinessInfo";

// Private Administrator Copilot Functions
export { summarizeConversation } from "./admin-copilot/summarizeConversation";
export { suggestResponse } from "./admin-copilot/suggestResponse";
export { analyzeCustomerRequest } from "./admin-copilot/analyzeCustomerRequest";

// Notifications & FCM Device Tokens
export { registerDeviceToken } from "./notifications/fcm";

// Service Orders Document Retention
export { checkPdfRetention } from "./pdf-retention";
