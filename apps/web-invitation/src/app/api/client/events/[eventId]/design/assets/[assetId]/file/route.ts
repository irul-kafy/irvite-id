import { NextRequest, NextResponse } from 'next/server';
import { getInternalApiBaseUrl } from '@/api/client';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_COOKIE = 'irvite_client_token';

/** Relays a client's private design asset (200, 206 Range, or Blob 302 redirect without buffering). */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ eventId: string; assetId: string }> },
) {
  const failure = (message: string, status: number) =>
    NextResponse.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });

  const token = request.cookies.get(TOKEN_COOKIE)?.value;
  if (!token) return failure('Silakan masuk terlebih dahulu.', 401);

  const { eventId, assetId } = await params;
  if (!UUID_RE.test(eventId) || !UUID_RE.test(assetId)) {
    return failure('Berkas tidak valid.', 400);
  }

  const range = request.headers.get('range');
  let upstream: Response;
  try {
    upstream = await fetch(
      `${getInternalApiBaseUrl()}/api/v1/client/events/${encodeURIComponent(eventId)}/design/assets/${encodeURIComponent(assetId)}/file`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(range ? { Range: range } : {}),
        },
        redirect: 'manual',
        cache: 'no-store',
      },
    );
  } catch {
    return failure('Gagal menghubungi server.', 502);
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    const location = upstream.headers.get('location');
    if (location) {
      return new NextResponse(null, {
        status: upstream.status,
        headers: {
          Location: location,
          'Cache-Control': 'private, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
  }

  if (!upstream.ok) {
    const data = await upstream.json().catch(() => ({ message: 'Berkas tidak ditemukan.' }));
    return NextResponse.json(data, {
      status: upstream.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const headers = new Headers({
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const val = upstream.headers.get(name);
    if (val) headers.set(name, val);
  }
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
