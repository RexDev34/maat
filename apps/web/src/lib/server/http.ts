import { NextResponse } from 'next/server';
import { verifyFirebaseIdToken, type VerifiedIdTokenPayload } from '@/lib/firebase-admin';

/** Error con codigo HTTP y mensaje en espanol listo para mostrarse al usuario. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
  }
}

export const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function requireSafeId(value: unknown, field = 'businessId'): string {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!SAFE_ID_RE.test(v)) throw new ApiError(400, `El campo ${field} es inválido.`);
  return v;
}

export async function requireUser(req: Request): Promise<VerifiedIdTokenPayload> {
  const header = req.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) throw new ApiError(401, 'No autorizado: inicia sesión.');
  const user = await verifyFirebaseIdToken(header.slice('Bearer '.length).trim());
  if (!user) throw new ApiError(401, 'Tu sesión expiró. Vuelve a iniciar sesión.');
  return user;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Cuerpo de solicitud inválido.');
  }
  return body as Record<string, unknown>;
}

/** Envuelve un handler: ApiError -> JSON con su status; cualquier otro error -> 500 sin detalles. */
export function handleApi(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      return await handler(req);
    } catch (error) {
      if (error instanceof ApiError) {
        return NextResponse.json({ error: error.message, ...error.details }, { status: error.status });
      }
      console.error('[api] error no controlado', error);
      return NextResponse.json({ error: 'Ocurrió un error. Intenta de nuevo.' }, { status: 500 });
    }
  };
}
