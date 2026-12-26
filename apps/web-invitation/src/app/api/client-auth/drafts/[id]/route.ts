import type { NextRequest } from 'next/server';
import { forwardAsClient } from '@/utils/client-session';

async function forward(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return forwardAsClient(request, `client-auth/drafts/${encodeURIComponent(id)}`);
}

export { forward as GET, forward as DELETE };
