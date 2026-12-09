import { httpsCallable } from 'firebase/functions';
import { createClientQrApi, classifyQrError, type QrFailure } from '@maat/client-qr';
import { functions } from './firebase';

/** Funciones de QR de clientes (mismo contrato que usa Maat-Mobile). */
export const clientQrApi = createClientQrApi(async <Req, Res>(name: string, data: Req) => {
  const result = await httpsCallable<Req, Res>(functions, name)(data);
  return result.data;
});

export const QR_MESSAGES: Record<QrFailure, string> = {
  invalid: 'Código no válido',
  limit: 'Alcanzaste el límite de clientes de tu plan.',
  locked: 'Demasiados códigos incorrectos. Intenta de nuevo en unos minutos.',
  disabled: 'Esta función aún no está disponible.',
  overLimitBranch: 'Esta sucursal excede el límite de tu plan y está en solo lectura.',
  offline: 'No hay conexión. Intenta de nuevo.',
  other: 'No se pudo completar la acción. Intenta de nuevo.',
};

export function qrErrorMessage(err: unknown): { kind: QrFailure; message: string } {
  const kind = classifyQrError(err);
  return { kind, message: QR_MESSAGES[kind] };
}
