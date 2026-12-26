import { NextRequest, NextResponse } from 'next/server';
import { forwardAsClient } from '@/utils/client-session';

/** Everything under /api/v1/client: what a signed-in client sees and changes of their own data. */
async function forward(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (!path.every((part) => /^[\w-]+$/.test(part))) {
    return NextResponse.json({ message: 'Tidak ditemukan.' }, { status: 404 });
  }
  return forwardAsClient(request, `client/${path.join('/')}${request.nextUrl.search}`);
}

export { forward as DELETE, forward as GET, forward as PATCH, forward as POST, forward as PUT };
