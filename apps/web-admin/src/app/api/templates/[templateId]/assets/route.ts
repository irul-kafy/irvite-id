import { proxyAssetUpload } from '../../upload-proxy';

export async function POST(
  request: Request,
  context: { params: Promise<{ templateId: string }> },
) {
  const { templateId: id } = await context.params;
  return proxyAssetUpload(request, {
    id,
    path: `/templates/${id}/assets`,
    invalidId: 'Invalid template ID',
    failure: 'Failed to upload template assets',
  });
}
