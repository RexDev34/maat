import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { requireNonEmptyString } from "../security/validation";
import {
  fetchCachedPublicServices,
  verifyToolContext,
} from "./catalogHelpers";

export const searchServices = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const queryText = typeof data.query === "string" ? data.query.trim().toLowerCase() : "";
  const conversationId =
    typeof data.conversationId === "string" ? data.conversationId : undefined;

  const { currency } = await verifyToolContext(
    request,
    businessId,
    conversationId,
    "searchServices"
  );

  const allServices = await fetchCachedPublicServices(businessId, currency);
  const tokens: string[] = queryText.split(/\s+/).filter(Boolean);

  const services =
    tokens.length === 0
      ? allServices
      : allServices.filter((s) => {
          const text = `${s.name} ${s.description}`.toLowerCase();
          return tokens.some((t: string) => text.includes(t));
        });

  return {
    businessId,
    query: queryText,
    totalFound: services.length,
    services,
  };
});
