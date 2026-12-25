import { getInternalApiBaseUrl } from '@/utils/url';

const HEADERS_TIMEOUT_MS = 15000;

const failure = (message: string, status: number) => Response.json(
  { message }, { status, headers: { 'Cache-Control': 'no-store' } },
);

export interface AssetFileOptions {
  /** API path of the file. */
  path: string;
  /** Sent only for files the API does not serve publicly. */
  token?: string;
  /** Used when the API's redirect names no Cache-Control. */
  redirectCache: string;
}

/** Streams a stored file from the API, or relays its redirect to the file store. */
export async function proxyAssetFile(request: Request, options: AssetFileOptions): Promise<Response> {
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
      upstream = await fetch(`${internalUrl}${options.path}`, {
        cache: 'no-store',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          ...(range ? { Range: range } : {}),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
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
          'Cache-Control': upstream.headers.get('cache-control') || options.redirectCache,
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
