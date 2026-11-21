import { onCall } from "firebase-functions/v2/https";
import { PublicBusinessInfoSummary } from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { requireNonEmptyString } from "../security/validation";
import {
  fetchActiveKnowledge,
  verifyToolContext,
} from "./catalogHelpers";

export const getBusinessInfo = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<PublicBusinessInfoSummary> => {
    const data = request.data || {};
    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const conversationId =
      typeof data.conversationId === "string" ? data.conversationId : undefined;

    const { businessData, currency } = await verifyToolContext(
      request,
      businessId,
      conversationId,
      "getBusinessInfo"
    );

    const knowledgeEntries = await fetchActiveKnowledge(businessId);
    const location = businessData.location || {};
    const contact = businessData.contact || {};
    const hours = businessData.hours || {};

    return {
      businessId,
      name: String(businessData.name || "Negocio"),
      businessTypeId: businessData.businessTypeId
        ? String(businessData.businessTypeId)
        : undefined,
      address: String(location.address || businessData.address || "No especificada"),
      city: String(location.city || ""),
      state: String(location.state || ""),
      hours,
      phones: Array.isArray(contact.phones)
        ? contact.phones.map(String)
        : businessData.phone
        ? [String(businessData.phone)]
        : [],
      whatsapp: String(contact.whatsapp || businessData.whatsapp || ""),
      email: String(contact.email || businessData.email || ""),
      currency,
      policies: knowledgeEntries.map((k) => ({
        title: k.title,
        category: k.category,
        content: k.content,
      })),
    };
  }
);
