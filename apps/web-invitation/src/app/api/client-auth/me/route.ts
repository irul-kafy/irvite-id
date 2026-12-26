import { NextRequest, NextResponse } from 'next/server';
import { endClientSession, forwardAsClient } from '@/utils/client-session';

/** `client: null` only when nobody is signed in; an API problem keeps its status. */
export async function GET(request: NextRequest) {
  const response = await forwardAsClient(request, 'client-auth/me', (client) => ({ client }));
  return response.status === 401 ? endClientSession(NextResponse.json({ client: null })) : response;
}
