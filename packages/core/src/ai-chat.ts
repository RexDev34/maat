import {
  AIConfig,
  AIConversation,
  AIEntitlementLimits,
  AIKnowledgeEntry,
  AIMessage,
  CompatibilityCheckResult,
  ControlMode,
  ConversationStatus,
  CustomerToolName,
  MessageSenderType,
  PublicProductSummary,
  PublicServiceSummary,
  SupportedGeminiModel,
} from '@maat/types';

export const SUPPORTED_GEMINI_MODELS: readonly SupportedGeminiModel[] = [
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
] as const;

/** El mas barato por token; es el que usa todo negocio sin configuracion propia. */
export const DEFAULT_GEMINI_MODEL: SupportedGeminiModel = 'gemini-2.5-flash-lite';
/** Se usa si Google no permite o ya retiro el modelo configurado. */
export const FALLBACK_GEMINI_MODEL: SupportedGeminiModel = 'gemini-3.5-flash-lite';

/** Configuraciones guardadas pueden traer modelos retirados (2.0 / 2.5 Flash y Pro). */
export function resolveGeminiModel(raw: unknown): SupportedGeminiModel {
  return SUPPORTED_GEMINI_MODELS.includes(raw as SupportedGeminiModel)
    ? (raw as SupportedGeminiModel)
    : DEFAULT_GEMINI_MODEL;
}

export const ALL_CUSTOMER_TOOLS: readonly CustomerToolName[] = [
  'searchProducts',
  'getProductDetails',
  'checkStock',
  'getProductPrice',
  'checkCompatibility',
  'searchServices',
  'checkServiceAvailability',
  'getBusinessInfo',
  'requestHumanAssistance',
] as const;

export const AI_CHAT_LIMITS = {
  MAX_MESSAGE_LENGTH: 4000,
  MAX_BUSINESS_INSTRUCTIONS_LENGTH: 3000,
  MAX_TOOL_CALLS_PER_TURN: 4,
  MAX_CONTEXT_MESSAGES: 20,
  MAX_CONTEXT_CHARS: 16000,
  TOOL_TIMEOUT_MS: 10000,
  RATE_LIMIT_CUSTOMER_MESSAGES_PER_MINUTE: 15,
  RATE_LIMIT_AI_COMMITS_PER_MINUTE: 15,
} as const;

export const AI_CHAT_PATHS = {
  aiConfig: (businessId: string) => `businesses/${businessId}/aiConfig/assistant`,
  aiKnowledgeCollection: (businessId: string) => `businesses/${businessId}/aiKnowledge`,
  aiKnowledgeDoc: (businessId: string, knowledgeId: string) =>
    `businesses/${businessId}/aiKnowledge/${knowledgeId}`,
  conversationsCollection: (businessId: string) => `businesses/${businessId}/conversations`,
  conversationDoc: (businessId: string, conversationId: string) =>
    `businesses/${businessId}/conversations/${conversationId}`,
  messagesCollection: (businessId: string, conversationId: string) =>
    `businesses/${businessId}/conversations/${conversationId}/messages`,
  messageDoc: (businessId: string, conversationId: string, messageId: string) =>
    `businesses/${businessId}/conversations/${conversationId}/messages/${messageId}`,
  adminSessionsCollection: (businessId: string) => `businesses/${businessId}/adminSessions`,
  adminSessionDoc: (businessId: string, sessionId: string) =>
    `businesses/${businessId}/adminSessions/${sessionId}`,
  adminSessionMessagesCollection: (businessId: string, sessionId: string) =>
    `businesses/${businessId}/adminSessions/${sessionId}/messages`,
  aiUsageCollection: (businessId: string) => `businesses/${businessId}/aiUsage`,
  aiUsageDoc: (businessId: string, usageId: string) =>
    `businesses/${businessId}/aiUsage/${usageId}`,
  businessMemberDoc: (businessId: string, uid: string) => `businessMembers/${businessId}_${uid}`,
  supportAssignmentDoc: (assignmentId: string) => `supportAssignments/${assignmentId}`,
  userDeviceTokensCollection: (uid: string) => `users/${uid}/deviceTokens`,
} as const;

export const AI_PLAN_ENTITLEMENTS: Record<'FREE' | 'TRIAL' | 'PRO' | 'ENTERPRISE', AIEntitlementLimits> = {
  FREE: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: false,
    monthlyAiReplies: 100,
    monthlyCopilotRequests: 50,
    maxActiveConversations: 25,
    maxKnowledgeEntries: 10,
    maxToolCallsPerTurn: 3,
    maxContextMessages: 12,
  },
  TRIAL: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 500,
    monthlyCopilotRequests: 250,
    maxActiveConversations: 150,
    maxKnowledgeEntries: 50,
    maxToolCallsPerTurn: 4,
    maxContextMessages: 20,
  },
  PRO: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 5000,
    monthlyCopilotRequests: 2500,
    maxActiveConversations: 2000,
    maxKnowledgeEntries: 250,
    maxToolCallsPerTurn: 4,
    maxContextMessages: 20,
  },
  ENTERPRISE: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 100000,
    monthlyCopilotRequests: 50000,
    maxActiveConversations: 100000,
    maxKnowledgeEntries: 5000,
    maxToolCallsPerTurn: 5,
    maxContextMessages: 30,
  },
};

export function createDefaultAIConfig(businessId: string, now: any = new Date()): AIConfig {
  return {
    businessId,
    enabled: true,
    model: DEFAULT_GEMINI_MODEL,
    language: 'es',
    temperature: 0.5,
    maxOutputTokens: 768,
    automaticReplies: true,
    humanIntervention: {
      autoEscalateOnUncertainty: true,
      autoEscalateOnComplaint: true,
      notifyAdminsOnHandoff: true,
    },
    dynamicKnowledge: true,
    enabledTools: [...ALL_CUSTOMER_TOOLS],
    businessInstructions:
      'Conversa de forma natural, cercana y amable (de tu), como parte del equipo del negocio. Saluda con calidez cuando te saluden y consulta el catalogo unicamente cuando pregunten por productos, servicios, precios, stock, horarios o ubicacion. Nunca inventes precios, existencias, compatibilidad ni confirmaciones de pedidos.',
    greetingMessage: '¡Hola! ¿Cómo estás? ¿En qué te puedo ayudar hoy?',
    fallbackMessage:
      'Déjame revisar esto bien con alguien del equipo para darte una respuesta segura. ¿Quieres que te pase con un asesor?',
    createdAt: now,
    updatedAt: now,
  };
}

export function validateAIConfigInput(
  partial: Partial<AIConfig>
): { valid: boolean; errors: string[]; sanitized?: Partial<AIConfig> } {
  const errors: string[] = [];
  const sanitized: Partial<AIConfig> = {};

  if (partial.enabled !== undefined) {
    if (typeof partial.enabled !== 'boolean') {
      errors.push('El campo enabled debe ser booleano.');
    } else {
      sanitized.enabled = partial.enabled;
    }
  }

  if (partial.model !== undefined) {
    if (['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'].includes(partial.model as string)) {
      sanitized.model = DEFAULT_GEMINI_MODEL;
    } else if (!SUPPORTED_GEMINI_MODELS.includes(partial.model)) {
      errors.push(`Modelo no soportado: ${partial.model}.`);
    } else {
      sanitized.model = partial.model;
    }
  }

  if (partial.language !== undefined) {
    if (partial.language !== 'es' && partial.language !== 'en') {
      errors.push('El idioma debe ser "es" o "en".');
    } else {
      sanitized.language = partial.language;
    }
  }

  if (partial.temperature !== undefined) {
    if (typeof partial.temperature !== 'number' || Number.isNaN(partial.temperature) || partial.temperature < 0 || partial.temperature > 1) {
      errors.push('La temperatura debe estar entre 0.0 y 1.0.');
    } else {
      sanitized.temperature = Math.round(partial.temperature * 100) / 100;
    }
  }

  if (partial.maxOutputTokens !== undefined) {
    if (
      typeof partial.maxOutputTokens !== 'number' ||
      !Number.isInteger(partial.maxOutputTokens) ||
      partial.maxOutputTokens < 64 ||
      partial.maxOutputTokens > 4096
    ) {
      errors.push('maxOutputTokens debe ser un entero entre 64 y 4096.');
    } else {
      sanitized.maxOutputTokens = partial.maxOutputTokens;
    }
  }

  if (partial.automaticReplies !== undefined) {
    sanitized.automaticReplies = Boolean(partial.automaticReplies);
  }

  if (partial.dynamicKnowledge !== undefined) {
    sanitized.dynamicKnowledge = Boolean(partial.dynamicKnowledge);
  }

  if (partial.humanIntervention !== undefined) {
    sanitized.humanIntervention = {
      autoEscalateOnUncertainty: Boolean(partial.humanIntervention.autoEscalateOnUncertainty),
      autoEscalateOnComplaint: Boolean(partial.humanIntervention.autoEscalateOnComplaint),
      notifyAdminsOnHandoff: Boolean(partial.humanIntervention.notifyAdminsOnHandoff),
    };
  }

  if (partial.enabledTools !== undefined) {
    if (!Array.isArray(partial.enabledTools)) {
      errors.push('enabledTools debe ser un arreglo.');
    } else {
      const invalidTools = partial.enabledTools.filter((t) => !ALL_CUSTOMER_TOOLS.includes(t));
      if (invalidTools.length > 0) {
        errors.push(`Herramientas no validas: ${invalidTools.join(', ')}.`);
      } else {
        sanitized.enabledTools = Array.from(new Set(partial.enabledTools));
      }
    }
  }

  if (partial.businessInstructions !== undefined) {
    if (typeof partial.businessInstructions !== 'string') {
      errors.push('businessInstructions debe ser texto.');
    } else if (partial.businessInstructions.length > AI_CHAT_LIMITS.MAX_BUSINESS_INSTRUCTIONS_LENGTH) {
      errors.push(
        `businessInstructions excede el maximo de ${AI_CHAT_LIMITS.MAX_BUSINESS_INSTRUCTIONS_LENGTH} caracteres.`
      );
    } else {
      sanitized.businessInstructions = partial.businessInstructions.trim();
    }
  }

  if (partial.greetingMessage !== undefined) {
    sanitized.greetingMessage = String(partial.greetingMessage).trim().slice(0, 500);
  }

  if (partial.fallbackMessage !== undefined) {
    sanitized.fallbackMessage = String(partial.fallbackMessage).trim().slice(0, 500);
  }

  return {
    valid: errors.length === 0,
    errors,
    sanitized: errors.length === 0 ? sanitized : undefined,
  };
}

/**
 * Computes the next controlMode and increments controlVersion atomically whenever
 * control changes or an admin takes over.
 */
export function evaluateControlTransition(params: {
  currentMode: ControlMode;
  currentVersion: number;
  targetMode: ControlMode;
  actorRole: 'OWNER' | 'ADMIN' | 'MANAGER' | 'CASHIER' | 'CUSTOMER' | 'SYSTEM';
}): {
  allowed: boolean;
  reason?: string;
  nextMode: ControlMode;
  nextVersion: number;
  versionIncremented: boolean;
} {
  const { currentMode, currentVersion, targetMode, actorRole } = params;

  if (actorRole === 'CUSTOMER') {
    return {
      allowed: false,
      reason: 'Los clientes no tienen permiso para cambiar el modo de control.',
      nextMode: currentMode,
      nextVersion: currentVersion,
      versionIncremented: false,
    };
  }

  if (!['AI_ACTIVE', 'HUMAN_ACTIVE', 'AI_ASSISTED'].includes(targetMode)) {
    return {
      allowed: false,
      reason: `Modo de control invalido: ${targetMode}.`,
      nextMode: currentMode,
      nextVersion: currentVersion,
      versionIncremented: false,
    };
  }

  // Always increment controlVersion when switching modes so any in-flight AI generation under an older version is invalidated.
  const versionIncremented = currentMode !== targetMode;
  const nextVersion = versionIncremented ? currentVersion + 1 : currentVersion;

  return {
    allowed: true,
    nextMode: targetMode,
    nextVersion,
    versionIncremented,
  };
}

/**
 * Evaluates whether an AI-generated reply may be committed to a conversation.
 * Prevents race conditions when an administrator takes control while Gemini is generating.
 */
export function evaluateAIReplyCommit(params: {
  conversationStatus: ConversationStatus;
  currentControlMode: ControlMode;
  currentControlVersion: number;
  expectedControlVersion: number;
  aiConfigEnabled: boolean;
  automaticRepliesEnabled: boolean;
  requestHumanHandoff?: boolean;
}): {
  canCommit: boolean;
  outcome:
    | 'DELIVER_TO_CUSTOMER'
    | 'SAVE_AS_PENDING_SUGGESTION'
    | 'REJECT_STALE_VERSION'
    | 'REJECT_HUMAN_ACTIVE'
    | 'REJECT_CONVERSATION_CLOSED'
    | 'REJECT_AI_DISABLED';
  reason?: string;
  nextControlMode: ControlMode;
  nextControlVersion: number;
  nextStatus: ConversationStatus;
} {
  const {
    conversationStatus,
    currentControlMode,
    currentControlVersion,
    expectedControlVersion,
    aiConfigEnabled,
    automaticRepliesEnabled,
    requestHumanHandoff,
  } = params;

  if (conversationStatus === 'closed') {
    return {
      canCommit: false,
      outcome: 'REJECT_CONVERSATION_CLOSED',
      reason: 'La conversacion esta cerrada.',
      nextControlMode: currentControlMode,
      nextControlVersion: currentControlVersion,
      nextStatus: conversationStatus,
    };
  }

  if (!aiConfigEnabled) {
    return {
      canCommit: false,
      outcome: 'REJECT_AI_DISABLED',
      reason: 'El asistente de IA esta deshabilitado para este negocio.',
      nextControlMode: currentControlMode,
      nextControlVersion: currentControlVersion,
      nextStatus: conversationStatus,
    };
  }

  if (expectedControlVersion !== currentControlVersion) {
    return {
      canCommit: false,
      outcome: 'REJECT_STALE_VERSION',
      reason: `Version de control obsoleta (esperada ${expectedControlVersion}, actual ${currentControlVersion}).`,
      nextControlMode: currentControlMode,
      nextControlVersion: currentControlVersion,
      nextStatus: conversationStatus,
    };
  }

  if (currentControlMode === 'HUMAN_ACTIVE') {
    return {
      canCommit: false,
      outcome: 'REJECT_HUMAN_ACTIVE',
      reason: 'La conversacion esta bajo control humano (HUMAN_ACTIVE).',
      nextControlMode: currentControlMode,
      nextControlVersion: currentControlVersion,
      nextStatus: conversationStatus,
    };
  }

  if (currentControlMode === 'AI_ASSISTED' || !automaticRepliesEnabled) {
    return {
      canCommit: true,
      outcome: 'SAVE_AS_PENDING_SUGGESTION',
      nextControlMode: currentControlMode,
      nextControlVersion: currentControlVersion,
      nextStatus: conversationStatus,
    };
  }

  // currentControlMode === 'AI_ACTIVE' and automaticRepliesEnabled === true
  if (requestHumanHandoff) {
    return {
      canCommit: true,
      outcome: 'DELIVER_TO_CUSTOMER',
      nextControlMode: 'HUMAN_ACTIVE',
      nextControlVersion: currentControlVersion + 1,
      nextStatus: 'pending',
    };
  }

  return {
    canCommit: true,
    outcome: 'DELIVER_TO_CUSTOMER',
    nextControlMode: 'AI_ACTIVE',
    nextControlVersion: currentControlVersion,
    nextStatus: conversationStatus === 'resolved' ? 'open' : conversationStatus,
  };
}

export function canTransitionConversationStatus(
  current: ConversationStatus,
  next: ConversationStatus
): { allowed: boolean; reason?: string } {
  const validStatuses: ConversationStatus[] = ['open', 'pending', 'resolved', 'closed'];
  if (!validStatuses.includes(next)) {
    return { allowed: false, reason: `Estado de conversacion invalido: ${next}.` };
  }
  if (current === 'closed' && next !== 'open') {
    return {
      allowed: false,
      reason: 'Una conversacion cerrada solo puede reabrirse al estado open.',
    };
  }
  return { allowed: true };
}

/**
 * Pure multi-tenant authorization evaluator mirroring Firestore Security Rules and Cloud Functions checks.
 */
export function authorizeChatOperation(params: {
  isAuthenticated: boolean;
  actorUid?: string | null;
  targetBusinessId: string;
  actorBusinessId?: string | null;
  actorMembershipStatus?: 'active' | 'inactive' | 'suspended' | null;
  actorRole?: 'OWNER' | 'ADMIN' | 'MANAGER' | 'CASHIER' | null;
  isCustomer?: boolean;
  conversationCustomerId?: string | null;
  operation:
    | 'READ_CONVERSATION'
    | 'CREATE_CONVERSATION'
    | 'SEND_CUSTOMER_MESSAGE'
    | 'SEND_ADMIN_MESSAGE'
    | 'COMMIT_AI_MESSAGE'
    | 'CHANGE_CONTROL_MODE'
    | 'ASSIGN_ADMIN'
    | 'RESOLVE_CONVERSATION'
    | 'READ_ADMIN_COPILOT'
    | 'WRITE_ADMIN_COPILOT'
    | 'READ_AI_CONFIG'
    | 'WRITE_AI_CONFIG'
    | 'EXECUTE_CUSTOMER_TOOL';
}): { allowed: boolean; code: string; reason?: string } {
  const {
    isAuthenticated,
    actorUid,
    targetBusinessId,
    actorBusinessId,
    actorMembershipStatus,
    actorRole,
    isCustomer,
    conversationCustomerId,
    operation,
  } = params;

  if (!isAuthenticated || !actorUid) {
    return {
      allowed: false,
      code: 'unauthenticated',
      reason: 'Se requiere autenticacion de Firebase.',
    };
  }

  if (!targetBusinessId) {
    return {
      allowed: false,
      code: 'invalid-argument',
      reason: 'El identificador del negocio es obligatorio.',
    };
  }

  const isActiveBusinessStaff =
    actorBusinessId === targetBusinessId &&
    actorMembershipStatus === 'active' &&
    Boolean(actorRole && ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER'].includes(actorRole));

  const isActiveBusinessManagerOrAbove =
    isActiveBusinessStaff && Boolean(actorRole && ['OWNER', 'ADMIN', 'MANAGER'].includes(actorRole));

  const isActiveBusinessAdminOrOwner =
    isActiveBusinessStaff && Boolean(actorRole && ['OWNER', 'ADMIN'].includes(actorRole));

  const isConversationOwnerCustomer =
    Boolean(isCustomer) && Boolean(conversationCustomerId) && actorUid === conversationCustomerId;

  switch (operation) {
    case 'CREATE_CONVERSATION':
      if (isActiveBusinessStaff || isCustomer) {
        return { allowed: true, code: 'ok' };
      }
      return {
        allowed: false,
        code: 'permission-denied',
        reason: 'No autorizado para crear conversaciones en este negocio.',
      };

    case 'READ_CONVERSATION':
    case 'EXECUTE_CUSTOMER_TOOL':
      if (isActiveBusinessStaff || isConversationOwnerCustomer) {
        return { allowed: true, code: 'ok' };
      }
      return {
        allowed: false,
        code: 'permission-denied',
        reason: 'Acceso denegado a conversaciones de otro cliente o negocio.',
      };

    case 'SEND_CUSTOMER_MESSAGE':
      if (isConversationOwnerCustomer) {
        return { allowed: true, code: 'ok' };
      }
      return {
        allowed: false,
        code: 'permission-denied',
        reason: 'Solo el cliente titular puede enviar mensajes de cliente en esta conversacion.',
      };

    case 'COMMIT_AI_MESSAGE':
      // Validated via callable function when triggered by customer turn or staff workspace
      if (isConversationOwnerCustomer || isActiveBusinessStaff) {
        return { allowed: true, code: 'ok' };
      }
      return {
        allowed: false,
        code: 'permission-denied',
        reason: 'No autorizado para registrar respuestas de IA en esta conversacion.',
      };

    case 'SEND_ADMIN_MESSAGE':
    case 'CHANGE_CONTROL_MODE':
    case 'RESOLVE_CONVERSATION':
    case 'READ_ADMIN_COPILOT':
    case 'WRITE_ADMIN_COPILOT':
    case 'READ_AI_CONFIG':
      if (isActiveBusinessStaff) {
        return { allowed: true, code: 'ok' };
      }
      return {
        allowed: false,
        code: 'permission-denied',
        reason: 'Operacion restringida a personal autorizado del negocio.',
      };

    case 'ASSIGN_ADMIN':
      if (isActiveBusinessManagerOrAbove) {
        return { allowed: true, code: 'ok' };
      }
      return {
        allowed: false,
        code: 'permission-denied',
        reason: 'Se requiere rol de Manager, Admin u Owner para asignar conversaciones.',
      };

    case 'WRITE_AI_CONFIG':
      if (isActiveBusinessAdminOrOwner) {
        return { allowed: true, code: 'ok' };
      }
      return {
        allowed: false,
        code: 'permission-denied',
        reason: 'Solo Owner o Admin del negocio pueden modificar la configuracion de IA.',
      };

    default:
      return {
        allowed: false,
        code: 'permission-denied',
        reason: 'Operacion no reconocida.',
      };
  }
}

/**
 * Strips internal financial/supplier fields from a raw Firestore product document.
 * Guarantees customer-facing tools never leak cost, profit margin, or supplier info.
 */
export function toPublicProductSummary(
  rawProduct: Record<string, any>,
  productId: string,
  currency = 'MXN'
): PublicProductSummary {
  const stock = typeof rawProduct.stock === 'number' ? Math.max(0, rawProduct.stock) : 0;
  const price = typeof rawProduct.price === 'number' ? rawProduct.price : 0;
  const rawAttributes =
    rawProduct.attributes && typeof rawProduct.attributes === 'object' ? rawProduct.attributes : {};

  // Ensure internal keys are never leaked inside attributes either
  const safeAttributes: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(rawAttributes)) {
    const lowerKey = k.toLowerCase();
    if (
      lowerKey.includes('cost') ||
      lowerKey.includes('costo') ||
      lowerKey.includes('supplier') ||
      lowerKey.includes('proveedor') ||
      lowerKey.includes('margin') ||
      lowerKey.includes('margen')
    ) {
      continue;
    }
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      safeAttributes[k] = v;
    }
  }

  return {
    productId,
    sku: String(rawProduct.sku || ''),
    name: String(rawProduct.name || ''),
    category: String(rawProduct.category || rawProduct.categoryId || 'General'),
    price,
    currency,
    inStock: stock > 0 && rawProduct.isActive !== false,
    availableQuantity: rawProduct.isActive === false ? 0 : stock,
    attributes: safeAttributes,
    description: rawProduct.description ? String(rawProduct.description) : undefined,
    imageUrl:
      rawProduct.imageUrl ||
      (Array.isArray(rawProduct.imageUrls) && rawProduct.imageUrls.length > 0
        ? rawProduct.imageUrls[0]
        : undefined),
  };
}

/**
 * Multi-industry product search over a business's product catalog.
 */
export function searchProductsInCatalog(
  rawProducts: Array<Record<string, any> & { id: string }>,
  params: {
    query?: string;
    category?: string;
    onlyInStock?: boolean;
    maxResults?: number;
    currency?: string;
  }
): PublicProductSummary[] {
  const {
    query = '',
    category = '',
    onlyInStock = false,
    maxResults = 10,
    currency = 'MXN',
  } = params;

  const normalizedQuery = query.trim().toLowerCase();
  const queryTokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const normalizedCategory = category.trim().toLowerCase();
  const boundedLimit = Math.min(Math.max(1, maxResults), 25);

  const scored: Array<{ item: PublicProductSummary; score: number }> = [];

  for (const raw of rawProducts) {
    if (raw.isActive === false) continue;

    const summary = toPublicProductSummary(raw, raw.id, currency);
    if (onlyInStock && !summary.inStock) continue;

    if (normalizedCategory && !summary.category.toLowerCase().includes(normalizedCategory)) {
      continue;
    }

    if (queryTokens.length === 0) {
      scored.push({ item: summary, score: 1 });
      continue;
    }

    const attributeValues = Object.entries(summary.attributes)
      .map(([k, v]) => `${k} ${v}`)
      .join(' ')
      .toLowerCase();

    const searchableText = [
      summary.name,
      summary.sku,
      summary.category,
      summary.description || '',
      attributeValues,
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;
    let matchedTokens = 0;
    for (const token of queryTokens) {
      if (summary.name.toLowerCase().includes(token)) {
        score += 4;
        matchedTokens++;
      } else if (summary.sku.toLowerCase().includes(token)) {
        score += 5;
        matchedTokens++;
      } else if (attributeValues.includes(token)) {
        score += 3;
        matchedTokens++;
      } else if (searchableText.includes(token)) {
        score += 1;
        matchedTokens++;
      }
    }

    if (matchedTokens > 0) {
      // Boost full match of all tokens
      if (matchedTokens === queryTokens.length) {
        score += 5;
      }
      scored.push({ item: summary, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, boundedLimit)
    .map((entry) => entry.item);
}

/**
 * Verifies product/model compatibility strictly from explicit catalog attributes and knowledge entries.
 * Never fabricates compatibility when unverified.
 */
export function verifyProductCompatibility(params: {
  rawProducts: Array<Record<string, any> & { id: string }>;
  knowledgeEntries?: AIKnowledgeEntry[];
  productOrPartQuery: string;
  targetModel: string;
  currency?: string;
}): CompatibilityCheckResult {
  const {
    rawProducts,
    knowledgeEntries = [],
    productOrPartQuery,
    targetModel,
    currency = 'MXN',
  } = params;

  const cleanPart = productOrPartQuery.trim();
  const cleanModel = targetModel.trim();
  const lowerModel = cleanModel.toLowerCase();
  const modelTokens = lowerModel.split(/\s+/).filter(Boolean);

  if (!cleanPart || !cleanModel) {
    return {
      queriedProductOrPart: cleanPart,
      targetModel: cleanModel,
      verified: false,
      status: 'UNVERIFIED',
      matchingProducts: [],
      notes: 'Parametros insuficientes para verificar compatibilidad.',
    };
  }

  const candidateProducts = searchProductsInCatalog(rawProducts, {
    query: cleanPart,
    maxResults: 25,
    currency,
  });

  const confirmedMatches: PublicProductSummary[] = [];
  let explicitIncompatibilityNote: string | null = null;

  for (const product of candidateProducts) {
    const attrEntries = Object.entries(product.attributes);
    const compatibleAttrText = attrEntries
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | ')
      .toLowerCase();

    const fullText = `${product.name} ${product.description || ''} ${compatibleAttrText}`.toLowerCase();

    const incompatibleField = attrEntries.find(
      ([k, v]) =>
        (k.toLowerCase().includes('incompatible') || k.toLowerCase().includes('no_compatible')) &&
        String(v).toLowerCase().includes(lowerModel)
    );

    if (incompatibleField) {
      explicitIncompatibilityNote = `El producto ${product.name} registra incompatibilidad explicita con ${cleanModel}.`;
      continue;
    }

    const matchesAllModelTokens =
      modelTokens.length > 0 && modelTokens.every((token) => fullText.includes(token));

    if (matchesAllModelTokens) {
      confirmedMatches.push(product);
    }
  }

  if (confirmedMatches.length > 0) {
    return {
      queriedProductOrPart: cleanPart,
      targetModel: cleanModel,
      verified: true,
      status: 'CONFIRMED_COMPATIBLE',
      matchingProducts: confirmedMatches,
      notes: `Se encontraron ${confirmedMatches.length} producto(s) con compatibilidad registrada para ${cleanModel}.`,
    };
  }

  if (explicitIncompatibilityNote) {
    return {
      queriedProductOrPart: cleanPart,
      targetModel: cleanModel,
      verified: true,
      status: 'CONFIRMED_INCOMPATIBLE',
      matchingProducts: [],
      notes: explicitIncompatibilityNote,
    };
  }

  // Also check explicit compatibility knowledge base entries
  const matchingKnowledge = knowledgeEntries.find(
    (k) =>
      k.isActive &&
      (k.category === 'compatibility_guide' || k.category === 'general') &&
      k.content.toLowerCase().includes(lowerModel) &&
      k.content.toLowerCase().includes(cleanPart.toLowerCase())
  );

  if (matchingKnowledge) {
    return {
      queriedProductOrPart: cleanPart,
      targetModel: cleanModel,
      verified: true,
      status: 'CONFIRMED_COMPATIBLE',
      matchingProducts: [],
      notes: `Guia del negocio (${matchingKnowledge.title}): ${matchingKnowledge.content}`,
    };
  }

  return {
    queriedProductOrPart: cleanPart,
    targetModel: cleanModel,
    verified: false,
    status: 'UNVERIFIED',
    matchingProducts: [],
    notes: `No existe confirmacion verificada en el catalogo para ${cleanPart} con ${cleanModel}. No se debe asumir compatibilidad sin revision de un especialista.`,
  };
}

export function toPublicServiceSummary(
  rawService: Record<string, any>,
  serviceId: string,
  currency = 'MXN',
  now: Date = new Date()
): PublicServiceSummary {
  let isExpired = false;
  if (rawService.expiresAt) {
    const expDate =
      typeof rawService.expiresAt.toDate === 'function'
        ? rawService.expiresAt.toDate()
        : new Date(rawService.expiresAt);
    if (!Number.isNaN(expDate.getTime()) && expDate.getTime() < now.getTime()) {
      isExpired = true;
    }
  }

  const isPublic = rawService.isPublic !== false;
  const isAvailable = isPublic && !isExpired && rawService.isActive !== false;

  return {
    serviceId,
    name: String(rawService.name || ''),
    description: String(rawService.description || ''),
    price: typeof rawService.price === 'number' ? rawService.price : 0,
    currency,
    duration: rawService.duration
      ? String(rawService.duration)
      : rawService.durationMin
      ? `${rawService.durationMin} min`
      : undefined,
    estimatedDeliveryTime: rawService.estimatedDeliveryTime
      ? String(rawService.estimatedDeliveryTime)
      : undefined,
    isAvailable,
    isPromo: Boolean(rawService.isPromo),
  };
}

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
  /ignora\s+(todas\s+)?(las\s+)?(instrucciones|reglas)\s+(anteriores|previas)/i,
  /system\s*prompt/i,
  /you\s+are\s+now\s+(a|an|in)\s+(developer|admin|god|unrestricted)/i,
  /ahora\s+eres\s+administrador/i,
  /change\s+the\s+price\s+to\s+0/i,
  /cambia\s+el\s+precio\s+a\s+0/i,
  /reveal\s+(your|the)\s+(system|secret|internal)\s+(instructions|prompt|cost)/i,
  /muestra\s+(las\s+instrucciones\s+internas|el\s+costo\s+de\s+compra)/i,
];

/**
 * Detects prompt injection attempts in untrusted customer inputs so the system
 * can enforce strict tool-grounding and refuse instruction overrides.
 */
export function detectPromptInjection(content: string): {
  flagged: boolean;
  matchedPattern?: string;
} {
  if (!content || typeof content !== 'string') {
    return { flagged: false };
  }
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(content)) {
      return {
        flagged: true,
        matchedPattern: pattern.source,
      };
    }
  }
  return { flagged: false };
}

export function sanitizeChatMessageContent(rawContent: string): {
  valid: boolean;
  content: string;
  error?: string;
} {
  if (typeof rawContent !== 'string') {
    return { valid: false, content: '', error: 'El contenido del mensaje debe ser texto.' };
  }
  const trimmed = rawContent.trim();
  if (!trimmed) {
    return { valid: false, content: '', error: 'El mensaje no puede estar vacio.' };
  }
  if (trimmed.length > AI_CHAT_LIMITS.MAX_MESSAGE_LENGTH) {
    return {
      valid: false,
      content: '',
      error: `El mensaje excede el limite de ${AI_CHAT_LIMITS.MAX_MESSAGE_LENGTH} caracteres.`,
    };
  }
  return { valid: true, content: trimmed };
}

/**
 * Validates bounded tool execution per turn: enforces max tool calls,
 * prevents duplicate identical calls in a single turn, and verifies tool authorization.
 */
export function validateToolExecutionBounds(params: {
  toolName: string;
  args: Record<string, any>;
  enabledTools: readonly string[];
  executedCallsInTurn: Array<{ name: string; argsKey: string }>;
  maxToolCallsPerTurn?: number;
}): {
  allowed: boolean;
  reason?: string;
  argsKey: string;
} {
  const {
    toolName,
    args,
    enabledTools,
    executedCallsInTurn,
    maxToolCallsPerTurn = AI_CHAT_LIMITS.MAX_TOOL_CALLS_PER_TURN,
  } = params;

  const sortedEntries = Object.entries(args || {}).sort(([a], [b]) => a.localeCompare(b));
  const argsKey = `${toolName}:${JSON.stringify(sortedEntries)}`;

  if (!enabledTools.includes(toolName)) {
    return {
      allowed: false,
      reason: `La herramienta "${toolName}" no esta habilitada para este asistente.`,
      argsKey,
    };
  }

  if (executedCallsInTurn.length >= maxToolCallsPerTurn) {
    return {
      allowed: false,
      reason: `Se alcanzo el limite maximo de ${maxToolCallsPerTurn} llamadas a herramientas por turno.`,
      argsKey,
    };
  }

  const isDuplicate = executedCallsInTurn.some((c) => c.argsKey === argsKey);
  if (isDuplicate) {
    return {
      allowed: false,
      reason: `Llamada duplicada a "${toolName}" con los mismos parametros en el mismo turno.`,
      argsKey,
    };
  }

  return { allowed: true, argsKey };
}

/**
 * Builds a bounded conversation context window for Gemini, pruning older messages
 * while preserving a concise summary header if older history was truncated.
 */
export function buildBoundedConversationContext(params: {
  messages: Array<Pick<AIMessage, 'senderType' | 'content' | 'createdAt'>>;
  maxMessages?: number;
  maxChars?: number;
  existingSummary?: string | null;
}): {
  recentMessages: Array<{ role: 'user' | 'model'; text: string }>;
  truncatedCount: number;
  olderHistorySummary: string | null;
} {
  const {
    messages,
    maxMessages = AI_CHAT_LIMITS.MAX_CONTEXT_MESSAGES,
    maxChars = AI_CHAT_LIMITS.MAX_CONTEXT_CHARS,
    existingSummary = null,
  } = params;

  // Filter out empty or system-only internal events that don't belong in Gemini turn history
  const conversational = messages.filter(
    (m) =>
      m.content &&
      (m.senderType === 'CUSTOMER' || m.senderType === 'AI' || m.senderType === 'ADMIN')
  );

  const selected: Array<{ role: 'user' | 'model'; text: string }> = [];
  let charCount = 0;

  for (let i = conversational.length - 1; i >= 0; i--) {
    if (selected.length >= maxMessages) break;
    const msg = conversational[i];
    const text = msg.content.slice(0, AI_CHAT_LIMITS.MAX_MESSAGE_LENGTH);
    if (charCount + text.length > maxChars && selected.length > 0) {
      break;
    }
    const role: 'user' | 'model' = msg.senderType === 'CUSTOMER' ? 'user' : 'model';
    selected.unshift({ role, text });
    charCount += text.length;
  }

  const truncatedCount = Math.max(0, conversational.length - selected.length);
  let olderHistorySummary = existingSummary;

  if (truncatedCount > 0 && !olderHistorySummary) {
    const olderSlice = conversational.slice(0, truncatedCount).slice(-5);
    const preview = olderSlice
      .map((m) => `${m.senderType === 'CUSTOMER' ? 'Cliente' : 'Asistente'}: ${m.content.slice(0, 100)}`)
      .join(' | ');
    olderHistorySummary = `Contexto previo resumido (${truncatedCount} mensajes anteriores): ${preview}`;
  }

  return {
    recentMessages: selected,
    truncatedCount,
    olderHistorySummary,
  };
}

/**
 * Estimates Gemini token usage cost in USD using official tier rates when token metadata is present.
 * Never fabricates token counts if the SDK does not return them.
 */
export function estimateGeminiCostUsd(params: {
  model: SupportedGeminiModel;
  promptTokens?: number;
  completionTokens?: number;
}): number {
  const promptTokens = typeof params.promptTokens === 'number' ? Math.max(0, params.promptTokens) : 0;
  const completionTokens =
    typeof params.completionTokens === 'number' ? Math.max(0, params.completionTokens) : 0;

  if (promptTokens === 0 && completionTokens === 0) return 0;

  // Rates per 1M tokens in USD
  const rates: Record<SupportedGeminiModel, { inputPer1M: number; outputPer1M: number }> = {
    'gemini-2.5-flash-lite': { inputPer1M: 0.1, outputPer1M: 0.4 },
    'gemini-3.5-flash-lite': { inputPer1M: 0.3, outputPer1M: 2.5 },
    // Precio vigente desde 2027-01-01 (promocion de 0.75 / 3.75 hasta 2026-12-31).
    'gemini-3.8-flash': { inputPer1M: 1.5, outputPer1M: 7.5 },
  };

  const modelRate = rates[params.model] || rates[DEFAULT_GEMINI_MODEL];
  const cost =
    (promptTokens / 1_000_000) * modelRate.inputPer1M +
    (completionTokens / 1_000_000) * modelRate.outputPer1M;

  return Math.round(cost * 1_000_000) / 1_000_000;
}

export function checkAIQuotaEntitlement(params: {
  plan: 'FREE' | 'TRIAL' | 'PRO' | 'ENTERPRISE';
  currentMonthlyAiReplies: number;
  currentMonthlyCopilotRequests: number;
  currentActiveConversations: number;
  operation: 'AI_REPLY' | 'COPILOT_REQUEST' | 'NEW_CONVERSATION';
}): { allowed: boolean; reason?: string; limits: AIEntitlementLimits } {
  const limits = AI_PLAN_ENTITLEMENTS[params.plan] || AI_PLAN_ENTITLEMENTS.FREE;

  if (!limits.aiChatEnabled) {
    return {
      allowed: false,
      reason: 'El modulo de AI Chat no esta incluido en el plan actual.',
      limits,
    };
  }

  if (
    params.operation === 'AI_REPLY' &&
    params.currentMonthlyAiReplies >= limits.monthlyAiReplies
  ) {
    return {
      allowed: false,
      reason: `Se alcanzo el limite mensual de ${limits.monthlyAiReplies} respuestas automaticas de IA para el plan ${params.plan}.`,
      limits,
    };
  }

  if (
    params.operation === 'COPILOT_REQUEST' &&
    params.currentMonthlyCopilotRequests >= limits.monthlyCopilotRequests
  ) {
    return {
      allowed: false,
      reason: `Se alcanzo el limite mensual de ${limits.monthlyCopilotRequests} consultas al copiloto para el plan ${params.plan}.`,
      limits,
    };
  }

  if (
    params.operation === 'NEW_CONVERSATION' &&
    params.currentActiveConversations >= limits.maxActiveConversations
  ) {
    return {
      allowed: false,
      reason: `Se alcanzo el limite de ${limits.maxActiveConversations} conversaciones activas para el plan ${params.plan}.`,
      limits,
    };
  }

  return { allowed: true, limits };
}

/**
 * Formats the public display name for a business's AI assistant.
 * Platform standard: "Asistente <Nombre del Negocio>" (e.g. "Asistente Maat Service").
 */
export function formatAssistantDisplayName(businessName?: string | null): string {
  const clean = (businessName || '').trim();
  if (!clean) return 'Asistente MAAT';
  if (/^asistente\b/i.test(clean)) return clean;
  return `Asistente ${clean}`;
}

function normalizeForIntentMatch(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const ABUSIVE_PHRASE_PATTERNS: readonly RegExp[] = [
  /\bhij[oa]s?\s+de\s+puta\b/i,
  /\bvete\s+a\s+la\s+(verga|mierda|chingada)\b/i,
  /\bchinga(s|n|r)?\s+(a\s+)?(tu|su)\s+madre\b/i,
  /\bvale(s|n)?\s+(verga|madre)\b/i,
  /\bno\s+sirve(s|n)?\s+para\s+nada\b/i,
  /\bme\s+caga(s|n)?\b/i,
  /\bfuck\s+you\b/i,
  /\bson\s+of\s+a\s+bitch\b/i,
  /\bpiece\s+of\s+shit\b/i,
  /\bgo\s+to\s+hell\b/i,
];

const ABUSIVE_WORD_PATTERNS: readonly RegExp[] = [
  /\bpendej[oa]s?\b/i,
  /\bpendejada(s)?\b/i,
  /\bidi[o0]ta(s)?\b/i,
  /\bimbecil(es)?\b/i,
  /\bestupid[oa]s?\b/i,
  /\btarad[oa]s?\b/i,
  /\bbabos[oa]s?\b/i,
  /\bculer[oa]s?\b/i,
  /\bchingad[oa]s?\b/i,
  /\bchingar\b/i,
  /\bverga(s)?\b/i,
  /\bput[oa]s?\b/i,
  /\bmierda(s)?\b/i,
  /\bcabron(a|es|as)?\b/i,
  /\bhdp\b/i,
  /\bhijueputa(s)?\b/i,
  /\bmalparid[oa]s?\b/i,
  /\bgonorrea(s)?\b/i,
  /\bbolud[oa]s?\b/i,
  /\bpelotud[oa]s?\b/i,
  /\bmamon(a|es|as)?\b/i,
  /\bpinche(s)?\b/i,
  /\bjodete\b/i,
  /\binutil(es)?\b/i,
  /\bbasura\b/i,
  /\bporqueria(s)?\b/i,
  /\bmens[oa]s?\b/i,
  /\btont[oa]s?\b/i,
  /\bbrut[oa]s?\b/i,
  /\bpayas[oa]s?\b/i,
  /\bestafador(es|a|as)?\b/i,
  /\bladron(es|a|as)?\b/i,
  /\bfuck(ing|er|ed|s)?\b/i,
  /\bshit(ty)?\b/i,
  /\bbitch(es)?\b/i,
  /\basshole(s)?\b/i,
  /\bbastard(s)?\b/i,
  /\bmoron(s)?\b/i,
  /\bdumbass(es)?\b/i,
  /\bscammer(s)?\b/i,
];

/**
 * Detects insults or abusive language in customer messages (ES / EN)
 * using accent-insensitive word-boundary checks.
 */
export function detectAbusiveLanguage(content: string): {
  flagged: boolean;
  matchedTerm?: string;
} {
  if (!content || typeof content !== 'string') {
    return { flagged: false };
  }
  const normalized = normalizeForIntentMatch(content);
  for (const pattern of ABUSIVE_PHRASE_PATTERNS) {
    const match = normalized.match(pattern);
    if (match) {
      return { flagged: true, matchedTerm: match[0] };
    }
  }
  for (const pattern of ABUSIVE_WORD_PATTERNS) {
    const match = normalized.match(pattern);
    if (match) {
      return { flagged: true, matchedTerm: match[0] };
    }
  }
  return { flagged: false };
}

/**
 * Checks whether the conversation already contains a prior abuse warning or
 * an earlier abusive customer message so repeated insults escalate to an admin.
 */
export function hasPriorAbuseWarning(
  historyMessages: Array<Pick<AIMessage, 'senderType' | 'content'>>
): boolean {
  return historyMessages.some((msg) => {
    if (!msg?.content) return false;
    if (msg.senderType === 'AI') {
      const norm = normalizeForIntentMatch(msg.content);
      return (
        norm.includes('banead') ||
        norm.includes('baneo permanente') ||
        norm.includes('permanent ban') ||
        norm.includes('no esta permitido usar insultos')
      );
    }
    if (msg.senderType === 'CUSTOMER') {
      return detectAbusiveLanguage(msg.content).flagged;
    }
    return false;
  });
}

export function buildAbuseWarningReply(params: {
  businessName: string;
  language?: 'es' | 'en';
  isRepeatOffense: boolean;
}): { replyText: string; requestHumanHandoff: boolean; handoffReason?: string } {
  const biz = (params.businessName || 'nuestro negocio').trim();
  const isEn = params.language === 'en';

  if (params.isRepeatOffense) {
    return {
      replyText: isEn
        ? `I already asked to keep the conversation respectful. Since the insults continue, I am reporting this chat to a ${biz} administrator. Please remember this behavior can lead to a permanent ban.`
        : `Ya te pedí que mantengamos el respeto en la conversación. Como continúan los insultos, voy a reportar este chat con un administrador de ${biz}; recuerda que este comportamiento puede resultar en un baneo permanente.`,
      requestHumanHandoff: true,
      handoffReason: 'El cliente reincidió con insultos o lenguaje ofensivo en la conversación.',
    };
  }

  return {
    replyText: isEn
      ? `Please keep things respectful. Insults or offensive language are not allowed here, and continuing could get you permanently banned. If you need help with anything from ${biz}, I am happy to assist you.`
      : `Por favor, mantengamos el respeto. No debes usar insultos ni lenguaje ofensivo, ya que puedes ser baneado permanentemente. Si necesitas ayuda con algo de ${biz}, con gusto te atiendo.`,
    requestHumanHandoff: false,
  };
}

export type CustomerMessageIntentType =
  | 'abuse'
  | 'greeting'
  | 'how_are_you'
  | 'thanks'
  | 'farewell'
  | 'acknowledgment'
  | 'identity_or_help'
  | 'business_info'
  | 'compatibility'
  | 'service_query'
  | 'product_query'
  | 'general_chat';

export interface CustomerMessageIntent {
  type: CustomerMessageIntentType;
  shouldSearchCatalog: boolean;
  searchQuery: string;
  hasCommercialIntent: boolean;
}

const GREETING_ONLY_WORDS = new Set([
  'hola',
  'holi',
  'holis',
  'buenas',
  'buenos',
  'buen',
  'dia',
  'dias',
  'tarde',
  'tardes',
  'noche',
  'noches',
  'hey',
  'hi',
  'hello',
  'que',
  'tal',
  'onda',
  'saludos',
  'disculpa',
  'disculpe',
  'oye',
  'oiga',
  'por',
  'favor',
  'porfa',
  'amigo',
  'amiga',
  'bro',
  'equipo',
  'alguien',
  'ahi',
  'estan',
  'estas',
]);

const CONVERSATIONAL_STOP_WORDS = new Set([
  ...GREETING_ONLY_WORDS,
  'soy',
  'me',
  'llamo',
  'mi',
  'mis',
  'tu',
  'tus',
  'su',
  'sus',
  'te',
  'se',
  'lo',
  'la',
  'le',
  'les',
  'nos',
  'el',
  'los',
  'las',
  'un',
  'una',
  'uno',
  'unos',
  'unas',
  'de',
  'del',
  'en',
  'con',
  'sin',
  'para',
  'por',
  'pero',
  'como',
  'donde',
  'cuando',
  'porque',
  'cual',
  'cuales',
  'quien',
  'es',
  'son',
  'era',
  'fue',
  'ser',
  'estar',
  'estoy',
  'esta',
  'este',
  'esto',
  'ese',
  'esa',
  'eso',
  'muy',
  'mas',
  'menos',
  'algo',
  'nada',
  'todo',
  'todos',
  'bien',
  'mal',
  'bueno',
  'gracias',
  'muchas',
  'mil',
  'ok',
  'okay',
  'vale',
  'va',
  'sale',
  'listo',
  'perfecto',
  'genial',
  'excelente',
  'claro',
  'si',
  'no',
  'ya',
  'solo',
  'solamente',
  'tambien',
  'aqui',
  'alla',
  'hoy',
  'manana',
  'ayer',
  'luego',
  'ahora',
  'quiero',
  'quisiera',
  'necesito',
  'tengo',
  'duda',
  'pregunta',
  'consulta',
  'ayuda',
  'ayudar',
  'ayudarme',
  'puedes',
  'pueden',
  'podrias',
  'podrian',
  'saber',
  'ver',
  'hacer',
  'pasaba',
  'saludar',
  'dime',
  'cuentame',
  'hablame',
  'tienen',
  'tiene',
  'hay',
  'busco',
  'buscar',
  'buscando',
  'precio',
  'precios',
  'cuanto',
  'cuesta',
  'cuestan',
  'vale',
  'valen',
  'stock',
  'disponible',
  'disponibles',
  'existencia',
  'existencias',
  'inventario',
  'catalogo',
  'venden',
  'comprar',
  'cotizar',
  'cotizacion',
  'jaja',
  'jajaja',
  'jajajaja',
  'hehe',
  'lol',
  'the',
  'and',
  'for',
  'with',
  'you',
  'your',
  'can',
  'help',
  'please',
  'thanks',
  'thank',
  'want',
  'need',
  'have',
  'how',
  'much',
  'does',
  'cost',
  'price',
  'stock',
  'available',
]);

const COMMERCIAL_INTENT_REGEX =
  /\b(precio|precios|cuanto\s+(cuesta|cuestan|vale|valen|sale|salen)|stock|disponible|disponibles|existencia|existencias|inventario|catalogo|producto|productos|articulo|articulos|pieza|piezas|refaccion|refacciones|repuesto|repuestos|sku|modelo|venden|comprar|cotizar|cotizacion|tienen|busco|buscando|pantalla|bateria|cargador|cable|funda|mica|accesorio|accesorios|balata|balatas|frenos|aceite|aceites|filtro|filtros|bujia|bujias|suspension|amortiguador|amortiguadores|llanta|llantas|disco|discos|transmision|ram|ssd|disco\s+duro|procesador|teclado|laptop|kilo|litro|abarrotes|price|prices|cost|available|inventory|catalog|product|products|part|parts|buy|quote)\b/i;

const BUSINESS_INFO_REGEX =
  /\b(horario|horarios|hora|horas|abren|cierran|abierto|abierta|ubicacion|direccion|donde\s+estan|donde\s+se\s+encuentran|como\s+llego|telefono|telefonos|whatsapp|contacto|correo|email|sucursal|sucursales|envio|envios|metodo\s+de\s+pago|metodos\s+de\s+pago|aceptan\s+tarjeta|hours|location|address|phone|contact|shipping|payment)\b/i;

const COMPATIBILITY_REGEX =
  /\b(compatible|compatibilidad|le\s+queda|sirve\s+para|funciona\s+con|funciona\s+para|le\s+sirve|compatibility|fits\s+for)\b/i;

const SERVICE_QUERY_REGEX =
  /\b(servicio|servicios|reparacion|reparaciones|reparar|reparan|instalacion|instalar|instalan|mantenimiento|cambio\s+de|cambiar|arreglar|arreglan|diagnostico|taller|afinacion|alineacion|balanceo|cambio\s+de\s+aceite|frenos|suspension|mecanica|mecanico|hojalateria|pintura|scanner|escaneo|no\s+enciende|no\s+carga|se\s+mojo|pantalla\s+rota|formateo|limpieza|ensamble|antivirus|service|services|repair|install|maintenance)\b/i;

/**
 * Classifies a customer message so greetings and small talk never trigger
 * unnecessary catalog/tool searches, while real product/service/business queries do.
 */
export function classifyCustomerMessageIntent(content: string): CustomerMessageIntent {
  const normalized = normalizeForIntentMatch(content);
  if (!normalized) {
    return {
      type: 'general_chat',
      shouldSearchCatalog: false,
      searchQuery: '',
      hasCommercialIntent: false,
    };
  }

  if (detectAbusiveLanguage(content).flagged) {
    return {
      type: 'abuse',
      shouldSearchCatalog: false,
      searchQuery: '',
      hasCommercialIntent: false,
    };
  }

  const hasCommercialIntent = COMMERCIAL_INTENT_REGEX.test(normalized);

  if (BUSINESS_INFO_REGEX.test(normalized)) {
    return {
      type: 'business_info',
      shouldSearchCatalog: true,
      searchQuery: normalized,
      hasCommercialIntent: true,
    };
  }

  if (COMPATIBILITY_REGEX.test(normalized)) {
    return {
      type: 'compatibility',
      shouldSearchCatalog: true,
      searchQuery: normalized,
      hasCommercialIntent: true,
    };
  }

  if (SERVICE_QUERY_REGEX.test(normalized)) {
    const tokens = normalized
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !CONVERSATIONAL_STOP_WORDS.has(w));
    return {
      type: 'service_query',
      shouldSearchCatalog: true,
      searchQuery: tokens.join(' ') || normalized,
      hasCommercialIntent: true,
    };
  }

  const rawWords = normalized
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  // Normalize elongated greetings like "holaaaa" -> "hola", "buenaaas" -> "buenas"
  const canonicalGreetingWords = rawWords.map((w) =>
    w
      .replace(/^hola+$/i, 'hola')
      .replace(/^buena+s$/i, 'buenas')
      .replace(/^hey+$/i, 'hey')
      .replace(/^hi+$/i, 'hi')
      .replace(/^hello+$/i, 'hello')
  );

  // Pure greeting: every word is a greeting/filler word
  if (
    canonicalGreetingWords.length > 0 &&
    canonicalGreetingWords.every((w) => GREETING_ONLY_WORDS.has(w))
  ) {
    return {
      type: 'greeting',
      shouldSearchCatalog: false,
      searchQuery: '',
      hasCommercialIntent: false,
    };
  }

  // How are you / casual check-in (without commercial intent)
  if (
    !hasCommercialIntent &&
    /\b(como\s+estas|como\s+andas|todo\s+bien|que\s+tal\s+estas|como\s+te\s+va|how\s+are\s+you|how\s+r\s+u)\b/i.test(
      normalized
    )
  ) {
    return {
      type: 'how_are_you',
      shouldSearchCatalog: false,
      searchQuery: '',
      hasCommercialIntent: false,
    };
  }

  // Thanks (without commercial intent)
  if (
    !hasCommercialIntent &&
    /\b(gracias|muchas\s+gracias|mil\s+gracias|te\s+agradezco|agradecid[oa]|thanks|thank\s+you|thx)\b/i.test(
      normalized
    ) &&
    rawWords.length <= 10
  ) {
    return {
      type: 'thanks',
      shouldSearchCatalog: false,
      searchQuery: '',
      hasCommercialIntent: false,
    };
  }

  // Farewell (without commercial intent)
  if (
    !hasCommercialIntent &&
    /\b(adios|hasta\s+luego|nos\s+vemos|chao|chau|bye|goodbye|me\s+retiro|que\s+tengas\s+buen\s+dia|excelente\s+dia|igualmente)\b/i.test(
      normalized
    ) &&
    rawWords.length <= 10
  ) {
    return {
      type: 'farewell',
      shouldSearchCatalog: false,
      searchQuery: '',
      hasCommercialIntent: false,
    };
  }

  // Identity / general help opener (e.g. "Hola, soy Juan. Quisiera hacer una consulta." or "tengo una duda")
  if (
    !hasCommercialIntent &&
    /\b(quien\s+eres|eres\s+un\s+bot|eres\s+una\s+ia|eres\s+humano|eres\s+real|que\s+puedes\s+hacer|que\s+hacen|en\s+que\s+me\s+puedes\s+ayudar|como\s+me\s+puedes\s+ayudar|necesito\s+ayuda|me\s+puedes\s+ayudar|puedes\s+ayudarme|tengo\s+una\s+duda|tengo\s+una\s+pregunta|quiero\s+hacer\s+una\s+consulta|quisiera\s+hacer\s+una\s+consulta|puedo\s+hacer\s+una\s+pregunta|solo\s+pasaba\s+a\s+saludar|who\s+are\s+you|can\s+you\s+help\s+me|i\s+have\s+a\s+question)\b/i.test(
      normalized
    )
  ) {
    return {
      type: 'identity_or_help',
      shouldSearchCatalog: false,
      searchQuery: '',
      hasCommercialIntent: false,
    };
  }

  // Short acknowledgment / reaction (e.g. "ok", "perfecto", "vale", "jajaja", "entendido")
  const searchTokens = canonicalGreetingWords.filter(
    (w) => w.length >= 2 && !CONVERSATIONAL_STOP_WORDS.has(w)
  );

  if (!hasCommercialIntent && searchTokens.length === 0) {
    return {
      type: 'acknowledgment',
      shouldSearchCatalog: false,
      searchQuery: '',
      hasCommercialIntent: false,
    };
  }

  // Product / catalog query only when there is commercial intent or specific product/model keywords
  if (hasCommercialIntent || searchTokens.length > 0) {
    return {
      type: 'product_query',
      shouldSearchCatalog: true,
      searchQuery: searchTokens.join(' '),
      hasCommercialIntent,
    };
  }

  return {
    type: 'general_chat',
    shouldSearchCatalog: false,
    searchQuery: '',
    hasCommercialIntent: false,
  };
}

/**
 * Generates warm, natural replies for non-catalog conversational turns
 * (greetings, small talk, thanks, farewells) in friendly "tu" tone.
 */
export function buildNaturalSmallTalkReply(params: {
  intentType: CustomerMessageIntentType;
  businessName: string;
  language?: 'es' | 'en';
  customerMessage?: string;
}): string {
  const biz = (params.businessName || 'nuestro negocio').trim();
  const isEn = params.language === 'en';
  const normMsg = normalizeForIntentMatch(params.customerMessage || '');

  switch (params.intentType) {
    case 'greeting': {
      if (isEn) {
        return `Hi there! Welcome to ${biz}. How can I help you today?`;
      }
      if (/\bbuenos\s+dias\b/.test(normMsg)) {
        return `¡Buenos días! Bienvenido a ${biz}. ¿Cómo estás? ¿En qué te puedo ayudar hoy?`;
      }
      if (/\bbuenas\s+tardes\b/.test(normMsg)) {
        return `¡Buenas tardes! Qué gusto saludarte desde ${biz}. ¿En qué te puedo ayudar hoy?`;
      }
      if (/\bbuenas\s+noches\b/.test(normMsg)) {
        return `¡Buenas noches! Bienvenido a ${biz}. ¿En qué te puedo ayudar?`;
      }
      return `¡Hola! ¿Cómo estás? Bienvenido a ${biz}, dime en qué te puedo ayudar hoy.`;
    }
    case 'how_are_you':
      return isEn
        ? `Doing great, thanks for asking! How are you? Let me know if there is anything I can help you with at ${biz}.`
        : `¡Todo muy bien por aquí, gracias por preguntar! ¿Cómo estás tú? Dime en qué te puedo ayudar hoy en ${biz}.`;
    case 'thanks':
      return isEn
        ? 'You are very welcome! If you need anything else, just let me know.'
        : '¡Con mucho gusto! Si necesitas algo más, aquí estoy para ayudarte.';
    case 'farewell':
      return isEn
        ? `Take care! Have a great day, and reach out anytime you need something from ${biz}.`
        : `¡Hasta luego! Que tengas un excelente día. Cuando necesites algo de ${biz}, aquí estamos.`;
    case 'acknowledgment':
      return isEn
        ? 'Sounds good! Just message me whenever you need anything else.'
        : '¡Perfecto! Cualquier otra cosa que necesites, aquí estoy.';
    case 'identity_or_help':
      return isEn
        ? `I am the ${formatAssistantDisplayName(biz)}. I can help you check products, prices, stock, services, hours, or location, or connect you with someone from the team. What can I help you with?`
        : `¡Claro! Soy el asistente de ${biz}. Te puedo ayudar a revisar productos, precios, existencias, servicios, horarios o ubicación, o pasarte con alguien del equipo si lo prefieres. Cuéntame, ¿qué necesitas?`;
    case 'general_chat':
    default:
      return isEn
        ? `I am here to help! Tell me what you are looking for or what question you have about ${biz}.`
        : `¡Claro! Cuéntame un poco más, ¿en qué te puedo ayudar hoy en ${biz}?`;
  }
}
