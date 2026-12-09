import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

// Proxy same-origin de logos de negocio. El bucket de Storage no envía cabeceras CORS,
// así que un <img crossOrigin="anonymous"> (necesario para html2canvas/PDF) falla y el
// logo del ticket aparece roto. Servirlo desde nuestro propio origen lo evita.
const ALLOWED_HOSTS = new Set(['firebasestorage.googleapis.com', 'storage.googleapis.com']);
const EMULATOR_HOSTS = new Set(['localhost', '127.0.0.1']);
const MAX_BYTES = 2 * 1024 * 1024;

function isAllowed(url: URL): boolean {
  if (url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname)) return true;
  return (
    process.env.NODE_ENV !== 'production' &&
    url.protocol === 'http:' &&
    EMULATOR_HOSTS.has(url.hostname)
  );
}

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('url');
  if (!raw) return NextResponse.json({ error: 'missing url' }, { status: 400 });

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return NextResponse.json({ error: 'invalid url' }, { status: 400 });
  }
  if (!isAllowed(target)) {
    return NextResponse.json({ error: 'host not allowed' }, { status: 400 });
  }

  try {
    const upstream = await fetch(target.toString(), { redirect: 'error', cache: 'force-cache' });
    if (!upstream.ok) {
      return NextResponse.json({ error: 'upstream error' }, { status: 502 });
    }
    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) {
      return NextResponse.json({ error: 'not an image' }, { status: 415 });
    }
    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength > MAX_BYTES) {
      return NextResponse.json({ error: 'too large' }, { status: 413 });
    }
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'fetch failed' }, { status: 502 });
  }
}
