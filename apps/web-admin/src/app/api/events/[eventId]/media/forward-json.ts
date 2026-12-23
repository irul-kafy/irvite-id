import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { proxyUpstreamJson } from '@/app/api/templates/upstream-json';
import { isValidAdminOrigin } from '@/utils/origin';
import { getInternalApiBaseUrl } from '@/utils/url';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_JSON_CHARS = 8 * 1024;
const TIMEOUT_MS = 30_000;

/** Relays one of the two JSON steps of a large media upload to the API. */
export async function forwardMediaJson(
  request: Request,
  context: { params: Promise<{ eventId: string }> },
  step: 'upload-ticket' | 'register',
): Promise<NextResponse> {
  if (!isValidAdminOrigin(request)) {
    return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return NextResponse.json({ message: 'Unsupported Media Type' }, { status: 415 });
  }
  const token = (await cookies()).get('auth_token')?.value;
  if (!token) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }
  const { eventId } = await context.params;
  if (!UUID_REGEX.test(eventId)) {
    return NextResponse.json({ message: 'Invalid event' }, { status: 400 });
  }

  try {
    const body = await request.text();
    if (body.length > MAX_JSON_CHARS) {
      return NextResponse.json({ message: 'Permintaan terlalu besar.' }, { status: 413 });
    }
    return await proxyUpstreamJson(`${getInternalApiBaseUrl()}/events/${eventId}/media/${step}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return NextResponse.json({ message: 'Gagal mengunggah media acara.' }, { status: 502 });
  }
}
