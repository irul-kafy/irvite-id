import { NextRequest, NextResponse } from 'next/server';
import { getInternalApiBaseUrl } from '@/api/client';

const CLIENT_TOKEN_COOKIE = 'irvite_client_token';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(CLIENT_TOKEN_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ client: null }, { status: 200 });
  }
  try {
    const res = await fetch(`${getInternalApiBaseUrl()}/api/v1/client-auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      return NextResponse.json({ client: null }, { status: 200 });
    }
    const client = await res.json();
    return NextResponse.json({ client });
  } catch {
    return NextResponse.json({ client: null }, { status: 200 });
  }
}
