import { HttpsError, FunctionsErrorCode } from "firebase-functions/v2/https";

export function throwHttpsError(
  code: FunctionsErrorCode,
  message: string,
  details?: Record<string, unknown>
): never {
  throw new HttpsError(code, message, details);
}

export function requireAuthError(): never {
  throw new HttpsError(
    "unauthenticated",
    "Se requiere autenticacion valida de Firebase para ejecutar esta operacion."
  );
}

export function permissionDeniedError(message: string): never {
  throw new HttpsError("permission-denied", message);
}

export function invalidArgumentError(message: string, details?: Record<string, unknown>): never {
  throw new HttpsError("invalid-argument", message, details);
}

export function notFoundError(message: string): never {
  throw new HttpsError("not-found", message);
}

export function failedPreconditionError(message: string, details?: Record<string, unknown>): never {
  throw new HttpsError("failed-precondition", message, details);
}

export function resourceExhaustedError(message: string, details?: Record<string, unknown>): never {
  throw new HttpsError("resource-exhausted", message, details);
}
