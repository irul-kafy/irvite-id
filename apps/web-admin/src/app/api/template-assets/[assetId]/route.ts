import { getInternalApiBaseUrl } from '@/utils/url';
import { cookies } from 'next/headers';

const HEADERS_TIMEOUT_MS = 15000;

export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  const failure = (message: string, status: number) => Response.json(
    { message }, { status, headers: { 'Cache-Control': 'no-store' } },
  );
  const token = (await cookies()).get('auth_token')?.value;
  if (!token) return failure('Unauthorized', 401);
  const { assetId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
    return failure('Invalid asset', 400);
  }
  const internalUrl = getInternalApiBaseUrl();
  try {
    // The timeout covers only the wait for response headers: a 30 MB video on a slow link
    // keeps streaming after that.
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException('Asset request timed out', 'TimeoutError')),
      HEADERS_TIMEOUT_MS,
    );
    const range = request.headers.get('range');
    let upstream: Response;
    try {
      upstream = await fetch(`${internalUrl}/templates/assets/${assetId}/file`, {
        cache: 'no-store',
        redirect: 'manual',
        signal: controller.signal,
        ...(range ? { headers: { Range: range } } : {}),
      });
    } finally {
      clearTimeout(timer);
    }
    if (upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel();
      const location = upstream.headers.get('location');
      if (!location) return failure('Invalid redirect response', 502);
      return new Response(null, {
        status: 302,
        headers: {
          Location: location,
          'Cache-Control': upstream.headers.get('cache-control') || 'public, max-age=86400',
        },
      });
    }
    if (upstream.status === 416) {
      await upstream.body?.cancel();
      const contentRange = upstream.headers.get('content-range');
      return new Response(null, {
        status: 416,
        headers: { 'Cache-Control': 'no-store', ...(contentRange ? { 'Content-Range': contentRange } : {}) },
      });
    }
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return failure(upstream.status === 404 ? 'Asset not found' : 'Asset service unavailable', upstream.status);
    }
    if (!upstream.body) return failure('Invalid asset response', 502);
    const headers = new Headers({
      'Content-Type': upstream.headers.get('content-type') || 'application/octet-stream',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    for (const name of ['content-length', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, {
      status: upstream.status === 206 ? 206 : 200,
      headers,
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    return failure(timedOut ? 'Asset request timed out' : 'Asset service unavailable', timedOut ? 504 : 503);
  }
}
