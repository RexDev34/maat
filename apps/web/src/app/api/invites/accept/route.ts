import { NextResponse } from 'next/server';
import { ApiError, handleApi, readJson, requireUser } from '@/lib/server/http';

export const runtime = 'nodejs';

/**
 * Compatibilidad HTTP: delega SIEMPRE en la Cloud Function `acceptInvite`, que es la unica que valida
 * el codigo, el limite de usuarios del plan y los roles permitidos. Aqui no se escribe en Firestore.
 */
export const POST = handleApi(async (req) => {
  await requireUser(req);
  const code = String((await readJson(req)).code ?? '').trim();
  if (!code) throw new ApiError(400, 'Código de invitación requerido.');

  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'maat-business-platform';
  const res = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/acceptInvite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: req.headers.get('Authorization') as string },
    body: JSON.stringify({ data: { code } }),
    cache: 'no-store',
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.error) {
    const status = res.status >= 400 && res.status < 500 ? res.status : 400;
    throw new ApiError(status, body?.error?.message || 'Código de invitación inválido, expirado o no encontrado.');
  }
  const result = body?.result || body?.data || {};
  return NextResponse.json({
    success: true,
    businessId: result.businessId,
    businessName: result.businessName,
    role: result.role,
  });
});
