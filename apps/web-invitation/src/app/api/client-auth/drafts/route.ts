import { NextRequest, NextResponse } from 'next/server';
import { getInternalApiBaseUrl } from '@/api/client';

const CLIENT_TOKEN_COOKIE = 'irvite_client_token';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(CLIENT_TOKEN_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ message: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }
  const res = await fetch(`${getInternalApiBaseUrl()}/api/v1/client-auth/drafts`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ([]));
  return NextResponse.json(data, { status: res.status });
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(CLIENT_TOKEN_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ message: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }
  const body = await request.json();
  const res = await fetch(`${getInternalApiBaseUrl()}/api/v1/client-auth/drafts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return NextResponse.json(data, { status: res.status });
}
