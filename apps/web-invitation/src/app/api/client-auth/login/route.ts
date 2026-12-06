import { NextRequest, NextResponse } from 'next/server';
import { getInternalApiBaseUrl } from '@/api/client';

export const CLIENT_TOKEN_COOKIE = 'irvite_client_token';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const res = await fetch(`${getInternalApiBaseUrl()}/api/v1/client-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    const response = NextResponse.json({ client: data.client });
    if (data.accessToken) {
      response.cookies.set(CLIENT_TOKEN_COOKIE, data.accessToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 14,
      });
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Gagal menghubungi server.' }, { status: 500 });
  }
}
