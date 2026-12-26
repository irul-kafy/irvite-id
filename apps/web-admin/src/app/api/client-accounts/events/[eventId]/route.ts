import type { NextRequest } from 'next/server';
import { forwardToClientAccounts } from '@/utils/client-accounts-proxy';

export async function PUT(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  return forwardToClientAccounts(request, `/events/${eventId}`, [eventId]);
}
