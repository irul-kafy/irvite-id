import { cookies } from 'next/headers';
import { proxyAssetFile } from '../asset-file-proxy';

export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  const failure = (message: string, status: number) => Response.json(
    { message }, { status, headers: { 'Cache-Control': 'no-store' } },
  );
  const token = (await cookies()).get('auth_token')?.value;
  if (!token) return failure('Unauthorized', 401);
  const { assetId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
    return failure('Invalid asset', 400);
  }
  return proxyAssetFile(request, {
    path: `/templates/assets/${assetId}/file`,
    redirectCache: 'public, max-age=86400',
  });
}
