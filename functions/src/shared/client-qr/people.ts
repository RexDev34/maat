// GENERADO desde packages/client-qr/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
/** Solo digitos. */
export function phoneDigits(phone: unknown): string {
  return typeof phone === 'string' ? phone.replace(/[^0-9]/g, '') : '';
}

/** Clave de comparacion de telefonos: ultimos 10 digitos (null si hay menos de 7). */
export function phoneKey(phone: unknown): string | null {
  const d = phoneDigits(phone);
  return d.length >= 7 ? d.slice(-10) : null;
}

export function normalizeEmail(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const e = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/** `*** *** 1234`. Vacio si no hay telefono utilizable. */
export function maskPhone(phone: unknown): string {
  const d = phoneDigits(phone);
  return d.length >= 4 ? `*** *** ${d.slice(-4)}` : '';
}
