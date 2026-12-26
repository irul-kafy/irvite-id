import type { NextRequest } from 'next/server';
import { forwardAsClient } from '@/utils/client-session';

/** The API answers with a new token, because the change ends every older session. */
export const POST = (request: NextRequest) =>
  forwardAsClient(request, 'client-auth/password', () => ({ ok: true }));
