import { NextRequest, NextResponse } from 'next/server';
import { callApi, endClientSession, refuseOtherSites } from '@/utils/client-session';

export async function POST(request: NextRequest) {
  const refused = refuseOtherSites(request);
  if (refused) return refused;
  const { status, data } = await callApi('client-auth/password-reset', {
    method: 'POST',
    body: await request.text(),
  });
  const response = NextResponse.json(data, { status });
  return status < 400 ? endClientSession(response) : response;
}
