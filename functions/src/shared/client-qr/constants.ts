// GENERADO desde packages/client-qr/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
/** Nombre del flag (Remote Config en servidor y apps; constante `false` por defecto). */
export const CLIENT_QR_FLAG = 'clientQrEnabled';

/** Alfabeto del codigo corto: sin 0/O ni 1/I/L. */
export const SHORT_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const SHORT_CODE_LENGTH = 8;

/** Bytes aleatorios del token (16 bytes = 128 bits -> 22 caracteres base64url). */
export const TOKEN_BYTES = 16;

/** Vigencia de la nota de venta y del ticket consultable. */
export const NOTE_RETENTION_DAYS = 30;

export type QrKind = 'client' | 'ticket' | 'branch';

/** Prefijo de ruta de cada tipo de QR: https://<dominio>/<prefijo>/<token>. */
export const QR_PATH_PREFIX: Record<QrKind, string> = {
  client: 'c',
  ticket: 't',
  branch: 'b',
};
