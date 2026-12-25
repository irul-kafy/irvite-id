import { proxyUploadTickets } from '@/app/api/templates/upload-proxy';
import type { DesignParams } from '../../design-proxy';

export async function POST(request: Request, { params }: { params: DesignParams }) {
  const { eventId: id } = await params;
  return proxyUploadTickets(request, {
    id,
    path: `/events/${id}/design/uploads/tickets`,
    invalidId: 'Invalid event ID',
  });
}
