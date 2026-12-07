import { onCall } from "firebase-functions/v2/https";
import { AIKnowledgeEntry, KnowledgeCategory } from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { invalidateServerCache } from "../shared/cache";
import {
  verifySuperAdmin,
  writeAuditEvent,
} from "../security/authorization";
import { requireNonEmptyString } from "../security/validation";
import { resolveBusinessPlanAndLimits } from "../security/entitlements";
import {
  invalidArgumentError,
  resourceExhaustedError,
} from "../shared/errors";

const VALID_CATEGORIES: readonly KnowledgeCategory[] = [
  "policy",
  "faq",
  "warranty",
  "shipping",
  "payment_methods",
  "promotion",
  "compatibility_guide",
  "general",
];

export const manageAIKnowledge = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const action = requireNonEmptyString(data.action, "action", 32);

  // Only platform SUPER_ADMIN can manage AI Knowledge Base
  const member = await verifySuperAdmin(request);
  const knowledgeColl = paths.aiKnowledge(businessId);

  if (action === "delete") {
    const knowledgeId = requireNonEmptyString(data.knowledgeId, "knowledgeId", 128);
    await knowledgeColl.doc(knowledgeId).delete();
    invalidateServerCache(`ai_knowledge:${businessId}`);
    await writeAuditEvent({
      businessId,
      actorUid: member.uid,
      actorType: "ADMIN",
      action: "AI_KNOWLEDGE_DELETED",
      metadata: { knowledgeId },
    });
    return { deleted: true, knowledgeId };
  }

  if (action !== "upsert") {
    invalidArgumentError("Accion invalida. Usa 'upsert' o 'delete'.");
  }

  const title = requireNonEmptyString(data.title, "title", 160);
  const content = requireNonEmptyString(data.content, "content", 3000);
  const category = (data.category || "general") as KnowledgeCategory;
  if (!VALID_CATEGORIES.includes(category)) {
    invalidArgumentError(`Categoria de conocimiento invalida: ${category}`);
  }

  const tags: string[] = Array.isArray(data.tags)
    ? data.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 15)
    : [];

  const isUpdate = typeof data.knowledgeId === "string" && data.knowledgeId.trim().length > 0;
  if (!isUpdate) {
    const { plan, limits } = await resolveBusinessPlanAndLimits(businessId);
    const currentSnap = await knowledgeColl.count().get();
    if (currentSnap.data().count >= limits.maxKnowledgeEntries) {
      resourceExhaustedError(
        `El plan ${plan} permite hasta ${limits.maxKnowledgeEntries} entradas de conocimiento.`
      );
    }
  }

  const docRef = isUpdate
    ? knowledgeColl.doc(data.knowledgeId.trim())
    : knowledgeColl.doc();
  const now = new Date();

  const entry: AIKnowledgeEntry = {
    id: docRef.id,
    businessId,
    title,
    category,
    content,
    tags,
    isActive: data.isActive !== false,
    createdAt: now,
    updatedAt: now,
    updatedBy: member.uid,
  };

  await docRef.set(entry, { merge: true });
  invalidateServerCache(`ai_knowledge:${businessId}`);

  await writeAuditEvent({
    businessId,
    actorUid: member.uid,
    actorType: "ADMIN",
    action: isUpdate ? "AI_KNOWLEDGE_UPDATED" : "AI_KNOWLEDGE_CREATED",
    metadata: { knowledgeId: docRef.id, category },
  });

  return { entry };
});
