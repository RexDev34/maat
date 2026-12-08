export type ConversationStatus = 'open' | 'pending' | 'resolved' | 'closed';

export type ControlMode = 'AI_ACTIVE' | 'HUMAN_ACTIVE' | 'AI_ASSISTED';

export type MessageSenderType = 'CUSTOMER' | 'AI' | 'ADMIN' | 'SYSTEM';

export type MessageContentType =
  | 'text'
  | 'product_card'
  | 'service_card'
  | 'system_event'
  | 'handoff_request'
  | 'service_order_card'
  | 'remission_note_card';

export type MessageDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'rejected_stale';

export type SupportedGeminiModel =
  | 'gemini-3.8-flash'
  | 'gemini-3.5-flash-lite'
  | 'gemini-2.5-flash'
  | 'gemini-2.5-pro'
  | 'gemini-2.5-flash-lite'
  | 'gemini-2.0-flash';

export type CustomerToolName =
  | 'searchProducts'
  | 'getProductDetails'
  | 'checkStock'
  | 'getProductPrice'
  | 'checkCompatibility'
  | 'searchServices'
  | 'checkServiceAvailability'
  | 'getBusinessInfo'
  | 'requestHumanAssistance';

export type AdminCopilotToolName =
  | 'summarizeConversationContext'
  | 'searchProductsForAdmin'
  | 'getBusinessPoliciesAndInfo'
  | 'analyzeCustomerIntent';

export interface AIConfig {
  businessId: string;
  enabled: boolean;
  model: SupportedGeminiModel;
  language: 'es' | 'en';
  temperature: number;
  maxOutputTokens: number;
  automaticReplies: boolean;
  humanIntervention: {
    autoEscalateOnUncertainty: boolean;
    autoEscalateOnComplaint: boolean;
    notifyAdminsOnHandoff: boolean;
  };
  dynamicKnowledge: boolean;
  enabledTools: CustomerToolName[];
  businessInstructions: string;
  greetingMessage: string;
  fallbackMessage: string;
  createdAt: any;
  updatedAt: any;
  updatedBy?: string;
}

export type KnowledgeCategory =
  | 'policy'
  | 'faq'
  | 'warranty'
  | 'shipping'
  | 'payment_methods'
  | 'promotion'
  | 'compatibility_guide'
  | 'general';

export interface AIKnowledgeEntry {
  id: string;
  businessId: string;
  title: string;
  category: KnowledgeCategory;
  content: string;
  tags: string[];
  isActive: boolean;
  createdAt: any;
  updatedAt: any;
  updatedBy: string;
}

export interface PendingAISuggestion {
  requestId: string;
  content: string;
  model: SupportedGeminiModel;
  toolsUsed: CustomerToolName[];
  controlVersion: number;
  createdAt: any;
}

export interface AIConversation {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  channel: 'web' | 'mobile' | 'storefront';
  status: ConversationStatus;
  controlMode: ControlMode;
  controlVersion: number;
  assignedAdminId: string | null;
  assignedAdminName?: string | null;
  lastMessage: string;
  lastMessageAt: any;
  lastMessageSenderType?: MessageSenderType;
  unreadByAdmin: number;
  unreadByCustomer: number;
  handoffReason?: string | null;
  handoffRequestedAt?: any | null;
  pendingSuggestion?: PendingAISuggestion | null;
  summary?: string | null;
  tags?: string[];
  createdAt: any;
  updatedAt: any;
}

export interface AIMessageMetadata {
  model?: SupportedGeminiModel;
  toolsUsed?: string[];
  requestId?: string;
  controlVersion?: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  latencyMs?: number;
  handoffTriggered?: boolean;
  handoffReason?: string;
  approvedByAdminId?: string;
  // Metadatos para tarjetas de órdenes de servicio y seguimiento en chat
  orderId?: string;
  orderFolio?: string;
  orderStatus?: string;
  actionRequired?: 'SIGN_TERMS' | 'VIEW_NOTE' | 'PICKUP_READY' | 'ABANDONMENT_ALERT';
  trackingToken?: string;
  itemSummary?: string;
  milestone?: string;
}

export interface AIMessage {
  id: string;
  conversationId: string;
  businessId: string;
  senderId: string;
  senderName?: string;
  senderType: MessageSenderType;
  content: string;
  contentType: MessageContentType;
  createdAt: any;
  status: MessageDeliveryStatus;
  metadata: AIMessageMetadata;
  replyTo: string | null;
  requestId: string;
}

export interface AdminCopilotSession {
  id: string;
  businessId: string;
  adminId: string;
  adminName: string;
  conversationId?: string | null;
  title: string;
  createdAt: any;
  updatedAt: any;
}

export interface AdminCopilotMessage {
  id: string;
  sessionId: string;
  businessId: string;
  senderId: string;
  senderType: 'ADMIN' | 'COPILOT';
  actionType: 'summary' | 'suggest_response' | 'analyze_request' | 'custom_prompt';
  content: string;
  suggestedCustomerReply?: string | null;
  metadata?: {
    model?: SupportedGeminiModel;
    toolsUsed?: AdminCopilotToolName[];
    requestId?: string;
    conversationId?: string;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  createdAt: any;
}

export interface AIUsageRecord {
  id: string;
  businessId: string;
  period: string; // e.g. 'month:2026-11' or 'day:2026-11-19'
  totalConversations: number;
  activeConversations: number;
  aiManagedConversations: number;
  humanManagedConversations: number;
  aiAssistedConversations: number;
  humanTakeoverCount: number;
  totalCustomerMessages: number;
  totalAiReplies: number;
  totalAdminReplies: number;
  totalCopilotRequests: number;
  toolExecutionCount: number;
  unansweredQuestionsCount: number;
  totalResponseTimeMs: number;
  responseCountForAvg: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  byModel: Record<
    string,
    {
      requests: number;
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      estimatedCostUsd: number;
    }
  >;
  updatedAt: any;
}

export interface BusinessMemberRecord {
  id: string; // `${businessId}_${uid}`
  businessId: string;
  userId: string;
  role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'CASHIER';
  status: 'active' | 'inactive' | 'suspended';
  permissions: string[];
  displayName?: string;
  email?: string;
  createdAt: any;
  updatedAt: any;
}

export interface SupportAssignment {
  id: string;
  businessId: string;
  conversationId: string;
  assignedAdminId: string;
  assignedAdminName: string;
  assignedByAdminId: string;
  assignedByAdminName: string;
  status: 'active' | 'released' | 'completed';
  notes?: string;
  createdAt: any;
  updatedAt: any;
}

export interface UserDeviceToken {
  tokenId: string;
  userId: string;
  token: string;
  platform: 'web' | 'ios' | 'android' | 'flutter';
  appVariant: 'admin' | 'customer';
  businessId?: string;
  createdAt: any;
  updatedAt: any;
}

export type ChatNotificationEventType =
  | 'CHAT_NEW_CUSTOMER_MESSAGE'
  | 'CHAT_HUMAN_ASSISTANCE_REQUESTED'
  | 'CHAT_CONVERSATION_ASSIGNED'
  | 'CHAT_ADMIN_RESPONSE'
  | 'CHAT_AI_RESPONSE'
  | 'CHAT_CONVERSATION_RESOLVED';

export interface AIEntitlementLimits {
  aiChatEnabled: boolean;
  adminCopilotEnabled: boolean;
  functionCallingAllowed: boolean;
  customInstructionsAllowed: boolean;
  monthlyAiReplies: number;
  monthlyCopilotRequests: number;
  maxActiveConversations: number;
  maxKnowledgeEntries: number;
  maxToolCallsPerTurn: number;
  maxContextMessages: number;
}

// Public-safe tool response contracts (never expose cost, supplier, margins, or private notes)
export interface PublicProductSummary {
  productId: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  currency: string;
  inStock: boolean;
  availableQuantity: number;
  attributes: Record<string, string | number | boolean>;
  description?: string;
  imageUrl?: string;
}

export interface PublicServiceSummary {
  serviceId: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  duration?: string;
  estimatedDeliveryTime?: string;
  isAvailable: boolean;
  isPromo?: boolean;
}

export interface PublicBusinessInfoSummary {
  businessId: string;
  name: string;
  businessTypeId?: string;
  address: string;
  city: string;
  state: string;
  hours: Record<string, { open: string; close: string; closed: boolean }>;
  phones: string[];
  whatsapp: string;
  email: string;
  currency: string;
  policies: {
    title: string;
    category: KnowledgeCategory;
    content: string;
  }[];
}

export interface CompatibilityCheckResult {
  queriedProductOrPart: string;
  targetModel: string;
  verified: boolean;
  status: 'CONFIRMED_COMPATIBLE' | 'CONFIRMED_INCOMPATIBLE' | 'UNVERIFIED';
  matchingProducts: PublicProductSummary[];
  notes: string;
}

// Callable Cloud Function Request & Response Contracts

export interface CreateConversationRequest {
  businessId: string;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  channel?: 'web' | 'mobile' | 'storefront';
  initialMessage?: string;
  requestId: string;
}

export interface CreateConversationResponse {
  conversation: AIConversation;
  initialMessageDoc?: AIMessage;
}

export interface SendCustomerMessageRequest {
  businessId: string;
  conversationId: string;
  content: string;
  contentType?: MessageContentType;
  replyTo?: string | null;
  requestId: string;
}

export interface SendCustomerMessageResponse {
  message: AIMessage;
  conversation: {
    id: string;
    status: ConversationStatus;
    controlMode: ControlMode;
    controlVersion: number;
    aiShouldRespond: boolean;
  };
}

export interface CommitAIReplyRequest {
  businessId: string;
  conversationId: string;
  content: string;
  requestId: string;
  expectedControlVersion: number;
  model: SupportedGeminiModel;
  toolsUsed: CustomerToolName[];
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  latencyMs?: number;
  requestHumanHandoff?: boolean;
  handoffReason?: string;
}

export interface CommitAIReplyResponse {
  committed: boolean;
  modeResult: 'DELIVERED_TO_CUSTOMER' | 'SAVED_AS_SUGGESTION' | 'REJECTED_STALE_VERSION' | 'REJECTED_CONTROL_MODE';
  message?: AIMessage;
  pendingSuggestion?: PendingAISuggestion;
  currentControlVersion: number;
  currentControlMode: ControlMode;
}

export interface SendAdminMessageRequest {
  businessId: string;
  conversationId: string;
  content: string;
  contentType?: MessageContentType;
  replyTo?: string | null;
  requestId: string;
  fromSuggestionRequestId?: string;
  takeControl?: boolean;
}

export interface SendAdminMessageResponse {
  message: AIMessage;
  controlMode: ControlMode;
  controlVersion: number;
}

export interface SetControlModeRequest {
  businessId: string;
  conversationId: string;
  targetControlMode: ControlMode;
  reason?: string;
}

export interface SetControlModeResponse {
  conversationId: string;
  previousControlMode: ControlMode;
  controlMode: ControlMode;
  controlVersion: number;
  assignedAdminId: string | null;
}

export interface AssignConversationRequest {
  businessId: string;
  conversationId: string;
  targetAdminId: string | null;
  targetAdminName?: string | null;
  notes?: string;
}

export interface AssignConversationResponse {
  conversationId: string;
  assignedAdminId: string | null;
  assignedAdminName: string | null;
  assignmentId?: string;
  controlVersion: number;
}

export interface ResolveConversationRequest {
  businessId: string;
  conversationId: string;
  targetStatus: ConversationStatus;
  resolutionSummary?: string;
  returnToAiActive?: boolean;
}

export interface ResolveConversationResponse {
  conversationId: string;
  status: ConversationStatus;
  controlMode: ControlMode;
  controlVersion: number;
}
