import { NextRequest, NextResponse } from 'next/server';
import { getInternalApiBaseUrl } from '@/api/client';

const TOKEN_COOKIE = 'irvite_client_token';
/** Not a secret and not proof of anything: it only picks the text of the account button. */
const MARKER_COOKIE = 'irvite_client';
const MAX_AGE = 60 * 60 * 24 * 14;

const cookieOptions = (httpOnly: boolean, maxAge: number) => ({
  ...(httpOnly ? { httpOnly } : {}),
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge,
});

const setMarker = (response: NextResponse) =>
  response.cookies.set(MARKER_COOKIE, '1', cookieOptions(false, MAX_AGE));

export function startClientSession(response: NextResponse, token: string): NextResponse {
  response.cookies.set(TOKEN_COOKIE, token, cookieOptions(true, MAX_AGE));
  setMarker(response);
  return response;
}

export function endClientSession(response: NextResponse): NextResponse {
  response.cookies.set(TOKEN_COOKIE, '', cookieOptions(true, 0));
  response.cookies.set(MARKER_COOKIE, '', cookieOptions(false, 0));
  return response;
}

const reply = (body: unknown, status: number) => {
  const init = { status, headers: { 'Cache-Control': 'no-store' } };
  return status === 204 ? new NextResponse(null, init) : NextResponse.json(body, init);
};

/** Browsers name the page a request came from; another website may not send ours. */
export function refuseOtherSites(request: NextRequest): NextResponse | null {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  const host = request.headers.get('host') ?? request.nextUrl.host;
  try {
    if (new URL(origin).host === host) return null;
  } catch {
    // An origin that is not an address is not ours either
  }
  return reply({ message: 'Permintaan ditolak.' }, 403);
}

interface ApiAnswer {
  status: number;
  data: Record<string, unknown>;
}

/** Calls the API; a network failure becomes a 502 with words for the visitor. */
export async function callApi(
  path: string,
  init: { method?: string; token?: string; body?: BodyInit; contentType?: string | null } = {},
): Promise<ApiAnswer> {
  try {
    const res = await fetch(`${getInternalApiBaseUrl()}/api/v1/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
        ...(init.body === undefined ? {} : { 'Content-Type': init.contentType || 'application/json' }),
      },
      body: init.body,
      cache: 'no-store',
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } catch {
    return { status: 502, data: { message: 'Gagal menghubungi server.' } };
  }
}

/** Asks the API on behalf of the signed-in client while a page is drawn on the server. */
export async function fetchAsClient<T>(
  cookies: { get: (name: string) => { value: string } | undefined },
  path: string,
): Promise<{ status: number; data: T }> {
  const token = cookies.get(TOKEN_COOKIE)?.value;
  const { status, data } = token ? await callApi(path, { token }) : { status: 401, data: {} };
  return { status, data: data as T };
}

/**
 * Passes a request of the signed-in client on to the API. Only a 401 ends the
 * session: an API problem must not sign anybody out.
 */
export async function forwardAsClient(
  request: NextRequest,
  path: string,
  toBody: (data: ApiAnswer['data']) => unknown = (data) => data,
): Promise<NextResponse> {
  const isRead = request.method === 'GET';
  const refused = isRead ? null : refuseOtherSites(request);
  if (refused) return refused;
  const token = request.cookies.get(TOKEN_COOKIE)?.value;
  if (!token) return endClientSession(reply({ message: 'Silakan masuk terlebih dahulu.' }, 401));

  // Bytes, not text: the body may be an uploaded photo.
  const body = isRead ? null : await request.arrayBuffer();
  let res: Response;
  try {
    res = await fetch(`${getInternalApiBaseUrl()}/api/v1/${path}`, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body?.byteLength ? { 'Content-Type': request.headers.get('content-type') || 'application/json' } : {}),
      },
      body: body?.byteLength ? body : undefined,
      cache: 'no-store',
    });
  } catch {
    return reply({ message: 'Gagal menghubungi server.' }, 502);
  }

  const contentType = res.headers.get('content-type') ?? '';
  const disposition = res.headers.get('content-disposition');
  const isBinaryDownload =
    res.ok &&
    res.status !== 204 &&
    (Boolean(disposition?.includes('attachment')) ||
      /^(application\/(vnd\.|octet-stream|pdf)|text\/csv|image\/|audio\/|video\/)/i.test(contentType));
  if (isBinaryDownload) {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      ...(contentType ? { 'Content-Type': contentType } : {}),
      ...(disposition ? { 'Content-Disposition': disposition } : {}),
    });
    const bytes = await res.arrayBuffer();
    const response = new NextResponse(bytes, { status: res.status, headers });
    if (!request.cookies.has(MARKER_COOKIE)) setMarker(response);
    return response;
  }

  const data = (await res.json().catch(() => ({}))) as ApiAnswer['data'];
  const status = res.status;
  const ok = status < 400;
  const response = reply(ok ? toBody(data) : data, status);
  if (status === 401) return endClientSession(response);
  if (ok && typeof data.accessToken === 'string') return startClientSession(response, data.accessToken);
  if (ok && !request.cookies.has(MARKER_COOKIE)) setMarker(response);
  return response;
}

/** Sign-in, sign-up and Google: the token goes into the cookie, never to the page. */
export async function signInThrough(request: NextRequest, path: string): Promise<NextResponse> {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  const { status, data } = await callApi(path, { method: 'POST', body: await request.text() });
  if (status >= 400 || typeof data.accessToken !== 'string') {
    return reply(data, status >= 400 ? status : 502);
  }
  return startClientSession(reply({ client: data.client }, 200), data.accessToken);
}
