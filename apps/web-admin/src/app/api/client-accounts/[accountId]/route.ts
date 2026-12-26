import type { NextRequest } from 'next/server';
import { forwardToClientAccounts } from '@/utils/client-accounts-proxy';

async function forward(request: NextRequest, { params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  return forwardToClientAccounts(request, `/${accountId}`, [accountId]);
}

export { forward as GET, forward as PATCH };
