import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getInternalApiBaseUrl } from '@/utils/url';
import { isValidAdminOrigin } from '@/utils/origin';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: string) => UUID_REGEX.test(value);

export type DesignParams = Promise<{ eventId: string }>;

/**
 * Proxy for the API's `events/:eventId/design` routes. Status and JSON body pass through
 * unchanged so the studio can read `code` (e.g. 409 VERSION_CONFLICT).
 */
export async function proxyEventDesign(
  request: Request,
  params: DesignParams,
  method: 'GET' | 'POST' | 'PATCH',
  suffix = '',
) {
  const mutating = method !== 'GET';
  if (mutating && !isValidAdminOrigin(request)) {
    return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
  }
  const token = (await cookies()).get('auth_token')?.value;
  if (!token) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }
  const { eventId } = await params;
  if (!isUuid(eventId)) {
    return NextResponse.json({ message: 'Invalid event ID' }, { status: 400 });
  }
  const body = mutating ? (await request.text()).trim() || '{}' : undefined;

  try {
    const res = await fetch(`${getInternalApiBaseUrl()}/events/${eventId}/design${suffix}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(mutating ? { 'Content-Type': 'application/json' } : {}),
      },
      body,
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
    return NextResponse.json({ message: 'Gagal menghubungi layanan desain acara.' }, { status: 502 });
  }
}
