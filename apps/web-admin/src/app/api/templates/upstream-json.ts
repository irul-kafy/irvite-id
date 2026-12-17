import { NextResponse } from 'next/server';

const INVALID_API_RESPONSE = { message: 'Invalid API response' };

/**
 * Calls the API and relays its JSON answer. The body is read as text first, so a
 * timeout or abort while reading propagates to the caller's 504 branch instead of
 * being mistaken for a malformed body. A 2xx answer that is not JSON becomes a 502;
 * an error status keeps its status. An upstream 401 logs the user out.
 */
export async function proxyUpstreamJson(url: string, init: RequestInit): Promise<NextResponse> {
  const response = await fetch(url, init);
  const text = await response.text();

  if (response.status === 401) {
    const unauthorized = NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    unauthorized.cookies.delete('auth_token');
    return unauthorized;
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return NextResponse.json(INVALID_API_RESPONSE, { status: response.ok ? 502 : response.status });
  }
  return NextResponse.json(data, { status: response.status });
}
