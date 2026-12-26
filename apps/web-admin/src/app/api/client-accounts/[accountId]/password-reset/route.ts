import type { NextRequest } from 'next/server';
import { forwardToClientAccounts } from '@/utils/client-accounts-proxy';

export async function POST(request: NextRequest, { params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  return forwardToClientAccounts(request, `/${accountId}/password-reset`, [accountId]);
}
