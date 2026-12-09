// GENERADO desde packages/client-qr/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import { QR_PATH_PREFIX, QrKind } from './constants';
import { isValidToken } from './token';

export function buildQrUrl(baseUrl: string, kind: QrKind, token: string): string {
  if (!isValidToken(token)) throw new Error('Token no valido.');
  return `${baseUrl.replace(/\/+$/, '')}/${QR_PATH_PREFIX[kind]}/${token}`;
}

export interface ParsedQr {
  kind: QrKind;
  token: string;
}

const KIND_BY_PREFIX: Record<string, QrKind> = { c: 'client', t: 'ticket', b: 'branch' };

/**
 * Extrae tipo y token de lo que leyo el escaner: una URL `https://<dominio>/c|t|b/<token>`
 * (cualquier dominio, la validacion real es del servidor) o un token suelto (se asume `defaultKind`).
 */
export function parseQrValue(raw: unknown, defaultKind?: QrKind): ParsedQr | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text || text.length > 512) return null;
  const match = /^https?:\/\/[^/?#\s]+\/(c|t|b)\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/i.exec(text);
  if (match) {
    const kind = KIND_BY_PREFIX[(match[1] ?? '').toLowerCase()];
    const token = match[2];
    return kind && isValidToken(token) ? { kind, token } : null;
  }
  if (defaultKind && isValidToken(text)) return { kind: defaultKind, token: text };
  return null;
}
