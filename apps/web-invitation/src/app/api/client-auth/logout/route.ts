import { NextRequest, NextResponse } from 'next/server';
import { endClientSession, refuseOtherSites } from '@/utils/client-session';

export async function POST(request: NextRequest) {
  return refuseOtherSites(request) ?? endClientSession(NextResponse.json({ ok: true }));
}
