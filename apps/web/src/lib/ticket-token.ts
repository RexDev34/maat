import { generateToken } from '@maat/client-qr';
import { CLIENT_QR_ENABLED } from './flags';

/**
 * Token opaco del ticket (128 bits, Web Crypto), generado en el dispositivo al vender para que el QR se
 * imprima aunque no haya internet. Con el flag apagado, o si Web Crypto no esta disponible, devuelve
 * undefined y la venta se cobra y se imprime exactamente como antes. Nunca lanza.
 */
export function generateTicketToken(): string | undefined {
  if (!CLIENT_QR_ENABLED) return undefined;
  try {
    return generateToken((n) => globalThis.crypto.getRandomValues(new Uint8Array(n)));
  } catch {
    return undefined;
  }
}
