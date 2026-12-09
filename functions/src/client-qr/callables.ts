import { onCall } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { failedPreconditionError, invalidArgumentError } from "../shared/errors";
import { verifyAuthenticated, verifyBusinessMember } from "../security/authorization";
import { isClientQrEnabled } from "./flag";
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
