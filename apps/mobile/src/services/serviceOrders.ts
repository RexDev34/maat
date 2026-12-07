import { PublicOrderTracking } from '../types/serviceOrder';

const TRACKING_TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;
const REQUEST_TIMEOUT_MS = 15_000;

function resolveSafeApiBaseUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_API_URL || 'https://app.maat.com').trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(raw);
    const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
    if (!isDev && parsed.protocol !== 'https:') {
      throw new Error('API_BASE_URL must use HTTPS in production builds.');
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return 'https://app.maat.com';
  }
}

export const API_BASE_URL = resolveSafeApiBaseUrl();

function encodeValidatedToken(token: string): string {
  const clean = typeof token === 'string' ? token.trim() : '';
  if (!TRACKING_TOKEN_RE.test(clean)) {
    throw new Error('Token de seguimiento inválido.');
  }
  return encodeURIComponent(clean);
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function parseJsonSafe(response: Response): Promise<any> {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return null;
  }
  return response.json().catch(() => null);
}

/**
 * Consulta la nota de remisión y seguimiento en tiempo real a través del token público
 */
export async function fetchOrderTracking(token: string): Promise<PublicOrderTracking> {
  const safeToken = encodeValidatedToken(token);
  const response = await fetchWithTimeout(`${API_BASE_URL}/api/track/${safeToken}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Orden no encontrada o enlace vencido.');
  }

  const data = await parseJsonSafe(response);
  if (!data?.success || !data.order) {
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
  const safeToken = encodeValidatedToken(token);

  const response = await fetchWithTimeout(`${API_BASE_URL}/api/track/${safeToken}/sign`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      signatureData,
      signerName: signerName.trim().slice(0, 120),
      termsAccepted: Boolean(termsAccepted),
      termsVersion: termsVersion.slice(0, 32),
    }),
  });

  const data = await parseJsonSafe(response);
  if (!response.ok || !data?.success) {
    throw new Error('Error al registrar la firma digital.');
  }

  return data;
}
