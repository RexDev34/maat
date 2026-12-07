import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { requireNonEmptyString } from "../security/validation";
import {
  fetchCachedPublicServices,
  sanitizePublicService,
  verifyToolContext,
} from "./catalogHelpers";

export const checkServiceAvailability = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const serviceId = typeof data.serviceId === "string" ? data.serviceId.trim() : "";
  const serviceName = typeof data.serviceName === "string" ? data.serviceName.trim() : "";
  const conversationId =
    typeof data.conversationId === "string" ? data.conversationId : undefined;

  const { currency } = await verifyToolContext(
    request,
    businessId,
    conversationId,
    "checkServiceAvailability"
  );

  if (serviceId) {
    const docSnap = await paths.services(businessId).doc(serviceId).get();
    const rawData = docSnap.exists ? docSnap.data() || {} : null;
    if (!docSnap.exists || rawData?.isPublic === false) {
      return {
        found: false,
        isAvailable: false,
        service: null,
        message: "El servicio consultado no se encuentra registrado en este negocio.",
      };
    }
    const service = sanitizePublicService(rawData || {}, docSnap.id, currency);
    return {
      found: true,
      isAvailable: service.isAvailable,
      service,
      verifiedAt: new Date().toISOString(),
    };
  }

  if (serviceName) {
    const services = await fetchCachedPublicServices(businessId, currency);
    const lower = serviceName.toLowerCase();
    const matches = services.filter(
      (s) =>
        s.name.toLowerCase().includes(lower) || s.description.toLowerCase().includes(lower)
    );

    return {
      found: matches.length > 0,
      isAvailable: matches.some((m) => m.isAvailable),
      services: matches,
      verifiedAt: new Date().toISOString(),
    };
  }

  return {
    found: false,
    isAvailable: false,
    message: "Debes proporcionar serviceId o serviceName para verificar disponibilidad.",
  };
});
