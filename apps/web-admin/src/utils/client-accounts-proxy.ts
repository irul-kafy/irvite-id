import { NextRequest, NextResponse } from 'next/server';
import { isValidAdminOrigin } from './origin';
import { getInternalApiBaseUrl } from './url';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const reply = (body: unknown, status: number) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Passes a request about client accounts on to the API with the admin's session.
 * `ids` are the values taken from the address: anything but an id is refused.
 */
export async function forwardToClientAccounts(
  request: NextRequest,
  path = '',
  ids: string[] = [],
): Promise<NextResponse> {
  const isRead = request.method === 'GET';
  if (!isRead && !isValidAdminOrigin(request)) return reply({ message: 'Forbidden' }, 403);
  if (!ids.every((id) => UUID.test(id))) return reply({ message: 'Tidak ditemukan.' }, 404);
  const token = request.cookies.get('auth_token')?.value;
  if (!token) return reply({ message: 'Unauthorized' }, 401);

  try {
    const body = isRead ? '' : await request.text();
    const res = await fetch(`${getInternalApiBaseUrl()}/client-accounts${path}${request.nextUrl.search}`, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body || undefined,
      cache: 'no-store',
    });
    const response = reply(await res.json().catch(() => ({})), res.status);
    if (res.status === 401) response.cookies.delete('auth_token');
    return response;
  } catch {
    return reply({ message: 'Gagal menghubungi server.' }, 502);
  }
}
