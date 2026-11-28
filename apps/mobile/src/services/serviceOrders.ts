import { PublicOrderTracking } from '../types/serviceOrder';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://app.maat.com';

/**
 * Consulta la nota de remisión y seguimiento en tiempo real a través del token público
 */
export async function fetchOrderTracking(token: string): Promise<PublicOrderTracking> {
  const response = await fetch(`${API_BASE_URL}/api/track/${token}`, {
    method: 'GET',
    headers: { 'Accept': 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Orden no encontrada o enlace vencido.');
  }

  const data = await response.json();
  if (!data.success || !data.order) {
    throw new Error('Información de orden inválida.');
  }

  return data.order;
}

/**
 * Envía la firma digital del cliente para aceptar la nota de remisión y las políticas
 */
export async function submitDigitalSignature(params: {
  token: string;
  signatureData: string;
  signerName: string;
  termsAccepted: boolean;
  termsVersion?: string;
}): Promise<{ success: boolean; signedAt: string }> {
  const { token, signatureData, signerName, termsAccepted, termsVersion = '2026.1' } = params;

  const response = await fetch(`${API_BASE_URL}/api/track/${token}/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      signatureData,
      signerName,
      termsAccepted,
      termsVersion,
    }),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Error al registrar la firma digital.');
  }

  return data;
}
