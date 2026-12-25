import { proxyAssetUpload } from '@/app/api/templates/upload-proxy';
import type { DesignParams } from '../design-proxy';

export async function POST(request: Request, { params }: { params: DesignParams }) {
  const { eventId: id } = await params;
  return proxyAssetUpload(request, {
    id,
    path: `/events/${id}/design/assets`,
    invalidId: 'Invalid event ID',
    failure: 'Gagal mengunggah berkas desain.',
  });
}
