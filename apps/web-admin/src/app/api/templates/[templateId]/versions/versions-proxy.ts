import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getInternalApiBaseUrl } from '@/utils/url';
import { isValidAdminOrigin } from '@/utils/origin';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type VersionsParams = Promise<{ templateId: string; versionId?: string }>;

interface ProxyOptions {
  method: 'GET' | 'POST' | 'PATCH';
  /** Path after `/templates/:templateId/versions`, e.g. '', '/draft', '/:versionId/publish'. */
  suffix: (ids: { versionId?: string }) => string;
  /** Query params forwarded to the API (GET list). */
  forwardQuery?: readonly string[];
}

/**
 * Proxy for the API's `templates/:templateId/versions` routes (flag-gated by TemplateStudioV2Guard).
 * Status and JSON body pass through unchanged so the studio can read `code` (e.g. 409 VERSION_CONFLICT).
 */
export async function proxyTemplateVersions(request: Request, params: VersionsParams, options: ProxyOptions) {
  const mutating = options.method !== 'GET';
  if (mutating && !isValidAdminOrigin(request)) {
    return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  if (!token) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }

  const { templateId, versionId } = await params;
  if (!UUID_REGEX.test(templateId) || (versionId !== undefined && !UUID_REGEX.test(versionId))) {
    return NextResponse.json({ message: 'Invalid template version' }, { status: 400 });
  }

  let body: string | undefined;
  if (mutating) {
    const raw = await request.text();
    body = raw.trim() ? raw : '{}';
  }

  let query = '';
  if (options.forwardQuery) {
    const incoming = new URL(request.url).searchParams;
    const out = new URLSearchParams();
    for (const key of options.forwardQuery) {
      const value = incoming.get(key);
      if (value !== null) out.set(key, value);
    }
    const qs = out.toString();
    query = qs ? `?${qs}` : '';
  }

  try {
    const url = `${getInternalApiBaseUrl()}/templates/${templateId}/versions${options.suffix({ versionId })}${query}`;
    const res = await fetch(url, {
      method: options.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(mutating ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body } : {}),
      cache: 'no-store',
    });

    if (res.status === 401) {
      const response = NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
      response.cookies.delete('auth_token');
      return response;
    }

    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: 'Gagal menghubungi layanan versi template.' }, { status: 502 });
  }
}
