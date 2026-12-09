// GENERADO desde packages/client-qr/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import { SHORT_CODE_ALPHABET, SHORT_CODE_LENGTH, TOKEN_BYTES } from './constants';

/** Fuente de aleatoriedad de cada plataforma: Web Crypto, crypto.randomBytes o Random.secure() de Dart. */
export type RandomBytesSource = (length: number) => Uint8Array;

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    out += B64URL[b0 >> 2];
    out += B64URL[((b0 & 3) << 4) | (b1 >> 4)];
    if (i + 1 < bytes.length) out += B64URL[((b1 & 15) << 2) | (b2 >> 6)];
    if (i + 2 < bytes.length) out += B64URL[b2 & 63];
  }
  return out;
}

/** Token opaco de 128 bits en base64url (22 caracteres). Nunca derives el token de datos del usuario. */
export function generateToken(random: RandomBytesSource): string {
  const bytes = random(TOKEN_BYTES);
  if (bytes.length !== TOKEN_BYTES) throw new Error('La fuente aleatoria devolvio una longitud inesperada.');
  return toBase64Url(bytes);
}

const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;
export function isValidToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_RE.test(value);
}

/** Codigo corto de 8 caracteres sin 0/O/1/I/L. Usa rechazo para no sesgar la distribucion. */
export function generateShortCode(random: RandomBytesSource): string {
  const n = SHORT_CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = '';
  while (out.length < SHORT_CODE_LENGTH) {
    for (const byte of random(SHORT_CODE_LENGTH * 2)) {
      if (byte >= limit) continue;
      out += SHORT_CODE_ALPHABET[byte % n];
      if (out.length === SHORT_CODE_LENGTH) break;
    }
  }
  return out;
}

/** Mayusculas, sin espacios ni guiones. Devuelve null si no es un codigo valido. */
export function normalizeShortCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const clean = input.toUpperCase().replace(/[\s-]/g, '');
  if (clean.length !== SHORT_CODE_LENGTH) return null;
  for (const ch of clean) if (!SHORT_CODE_ALPHABET.includes(ch)) return null;
  return clean;
}

/** `ABCD-EFGH` para mostrar. */
export function formatShortCode(code: string): string {
  return code.length === SHORT_CODE_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}
