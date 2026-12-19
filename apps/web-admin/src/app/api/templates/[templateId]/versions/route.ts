import { proxyTemplateVersions, type VersionsParams } from './versions-proxy';

export async function GET(request: Request, { params }: { params: VersionsParams }) {
  return proxyTemplateVersions(request, params, { method: 'GET', suffix: () => '', forwardQuery: ['page', 'limit'] });
}
