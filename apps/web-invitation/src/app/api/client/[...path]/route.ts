import { NextRequest, NextResponse } from 'next/server';
import { forwardAsClient } from '@/utils/client-session';

/** Everything under /api/v1/client: the pages a signed-in client sees of their own data. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (!path.every((part) => /^[\w-]+$/.test(part))) {
    return NextResponse.json({ message: 'Tidak ditemukan.' }, { status: 404 });
  }
  return forwardAsClient(request, `client/${path.join('/')}${request.nextUrl.search}`);
}
