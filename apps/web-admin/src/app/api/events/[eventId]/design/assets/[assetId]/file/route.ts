import { cookies } from 'next/headers';
import { proxyAssetFile } from '@/app/api/template-assets/asset-file-proxy';
import { isUuid } from '../../../design-proxy';

/** A file of the event's design, drafts included, so the API gets the admin's token. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ eventId: string; assetId: string }> },
) {
  const failure = (message: string, status: number) => Response.json(
    { message }, { status, headers: { 'Cache-Control': 'no-store' } },
  );
  const token = (await cookies()).get('auth_token')?.value;
  if (!token) return failure('Unauthorized', 401);
  const { eventId, assetId } = await params;
  if (!isUuid(eventId) || !isUuid(assetId)) return failure('Invalid asset', 400);
  return proxyAssetFile(request, {
    path: `/events/${eventId}/design/assets/${assetId}/file`,
    token,
    redirectCache: 'private, max-age=86400',
  });
}
