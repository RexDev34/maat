import { onCall } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { failedPreconditionError, invalidArgumentError } from "../shared/errors";
import { verifyAuthenticated, verifyBusinessMember } from "../security/authorization";
import { enforceRateLimit } from "../security/rateLimits";
import { isClientQrEnabled } from "./flag";
import { processSaleWritten } from "./sales";
import { getTicket, resolveBranch } from "./tickets";
import { addClient, previewClient, syncBusinessLink, unlinkBusiness } from "./clients";

async function requireFlag() {
  if (!(await isClientQrEnabled())) {
    failedPreconditionError("Esta función aún no está disponible.", { code: "FEATURE_DISABLED" });
  }
}

function readInput(data: unknown): { businessId: string; token?: string; shortCode?: string } {
  const d = (data ?? {}) as Record<string, unknown>;
  if (typeof d.businessId !== "string" || !d.businessId) invalidArgumentError("Falta el negocio.");
  return {
    businessId: d.businessId,
    token: typeof d.token === "string" ? d.token : undefined,
    shortCode: typeof d.shortCode === "string" ? d.shortCode : undefined,
  };
}

/** Vista previa mínima (nombre, foto, teléfono enmascarado y si ya es cliente). Personal del negocio. */
export const clientQrPreviewClientByQr = onCall(CALLABLE_OPTIONS, async (request) => {
  const input = readInput(request.data);
  const member = await verifyBusinessMember(request, input.businessId);
  await requireFlag();
  return previewClient({ ...input, actorUid: member.uid });
});

/** Agrega (o vincula) al cliente del QR. Reutiliza el límite crmContacts, los contadores y los triggers de clientes. */
export const clientQrAddClientByQr = onCall(CALLABLE_OPTIONS, async (request) => {
  const input = readInput(request.data);
  const member = await verifyBusinessMember(request, input.businessId);
  await requireFlag();
  return addClient({ ...input, actorUid: member.uid });
});

/** El cliente se desvincula de un negocio (`tenantId`). No requiere el flag: siempre se puede salir. */
export const clientQrUnlinkBusiness = onCall(CALLABLE_OPTIONS, async (request) => {
  const actor = verifyAuthenticated(request);
  const tenantId = (request.data as { tenantId?: unknown } | undefined)?.tenantId;
  if (typeof tenantId !== "string" || !tenantId) invalidArgumentError("Falta el negocio.");
  return unlinkBusiness({ uid: actor.uid, tenantId });
});

/** Registra/limpia `users/{uid}/businessLinks` cuando cambia `linkedUserId` de un cliente. */
export const clientQrOnCustomerWritten = onDocumentWritten(
  "businesses/{bid}/customers/{customerId}",
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (before?.linkedUserId === after?.linkedUserId) return;
    try {
      await syncBusinessLink({
        businessId: event.params.bid,
        customerId: event.params.customerId,
        before,
        after,
      });
    } catch (err) {
      logger.error("clientQr.businessLink.failed", { bid: event.params.bid, err: String(err) });
      throw err; // reintento del trigger: es idempotente
    }
  }
);

/**
 * Consulta de ticket por QR (Maat-Mobile). Responde `{ available: false }` para cualquier caso no
 * permitido (inexistente, de otra persona o vencido); nunca revela si el ticket existe.
 */
export const clientQrGetTicket = onCall(CALLABLE_OPTIONS, async (request) => {
  const actor = verifyAuthenticated(request);
  await requireFlag();
  await enforceRateLimit({ businessId: "ticket-qr", actorUid: actor.uid, bucket: "tracking_lookup", maxRequests: 30, windowMs: 60_000 });
  const token = (request.data as { token?: unknown } | undefined)?.token;
  return getTicket({
    uid: actor.uid,
    token,
    isMember: async (businessId) => {
      try {
        await verifyBusinessMember(request, businessId);
        return true;
      } catch {
        return false;
      }
    },
  });
});

/** Datos públicos de una sucursal a partir de su QR (abre su perfil en la app). */
export const clientQrResolveBranchQr = onCall(CALLABLE_OPTIONS, async (request) => {
  const actor = verifyAuthenticated(request);
  await requireFlag();
  await enforceRateLimit({ businessId: "branch-qr", actorUid: actor.uid, bucket: "tracking_lookup", maxRequests: 30, windowMs: 60_000 });
  return resolveBranch({ token: (request.data as { token?: unknown } | undefined)?.token });
});

/** Vincula la venta con el cliente escaneado sin internet, crea el índice del ticket y el historial del cliente. */
export const clientQrOnSaleWritten = onDocumentWritten("businesses/{bid}/sales/{saleId}", async (event) => {
  if (!(await isClientQrEnabled())) return;
  try {
    await processSaleWritten({
      businessId: event.params.bid,
      saleId: event.params.saleId,
      before: event.data?.before?.data(),
      after: event.data?.after?.data(),
    });
  } catch (err) {
    // La venta ya esta guardada: un fallo aqui nunca la afecta; el reintento del trigger es idempotente.
    logger.error("clientQr.sale.failed", { bid: event.params.bid, saleId: event.params.saleId, err: String(err) });
    throw err;
  }
});
