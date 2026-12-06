import { NextResponse } from 'next/server';

const CLIENT_TOKEN_COOKIE = 'irvite_client_token';

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(CLIENT_TOKEN_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
