import type { NextRequest } from 'next/server';
import { forwardToClientAccounts } from '@/utils/client-accounts-proxy';

export const GET = (request: NextRequest) => forwardToClientAccounts(request, '/stale-drafts');
