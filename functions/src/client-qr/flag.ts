import { getRemoteConfig } from "firebase-admin/remote-config";
import * as logger from "firebase-functions/logger";
import { CLIENT_QR_FLAG } from "../shared/client-qr";

const TTL_MS = 60_000;
let cached: { value: boolean; at: number } | null = null;

/**
 * Feature flag `clientQrEnabled`. Prioridad: variable CLIENT_QR_ENABLED ("true"/"false", util en
 * emulador) > parametro de Remote Config > apagado. Ante cualquier error queda apagado.
 */
export async function isClientQrEnabled(now = Date.now()): Promise<boolean> {
  const env = process.env.CLIENT_QR_ENABLED;
  if (env === "true") return true;
  if (env === "false") return false;
  if (cached && now - cached.at < TTL_MS) return cached.value;
  let value = false;
  try {
    const template = await getRemoteConfig().getServerTemplate();
    value = template.evaluate().getBoolean(CLIENT_QR_FLAG);
  } catch (err) {
    logger.warn("clientQr.flag.unavailable", { err: String(err) });
  }
  cached = { value, at: now };
  return value;
}

/** Solo para pruebas. */
export function resetClientQrFlagCache() {
  cached = null;
}
