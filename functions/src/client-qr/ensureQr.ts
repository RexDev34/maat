import { onCall } from "firebase-functions/v2/https";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { verifyAuthenticated } from "../security/authorization";
import { ensureBusinessQr, ensureUserClientQr } from "./store";

/**
 * Maat-Mobile la llama al crear la cuenta (y como respaldo si el QR falta). Idempotente.
 * Devuelve solo el QR del propio usuario autenticado.
 */
export const clientQrEnsureMyClientQr = onCall(CALLABLE_OPTIONS, async (request) => {
  const actor = verifyAuthenticated(request);
  const { token, shortCode } = await ensureUserClientQr(actor.uid);
  return { token, shortCode };
});

/**
 * Cada negocio/sucursal recibe su QR al crearse. Nunca falla la creacion: si algo sale mal solo
 * se registra y el backfill lo completa despues.
 */
export const clientQrOnBusinessCreated = onDocumentCreated("businesses/{bid}", async (event) => {
  try {
    await ensureBusinessQr(event.params.bid);
  } catch (err) {
    logger.error("clientQr.businessQr.failed", { bid: event.params.bid, err: String(err) });
  }
});
