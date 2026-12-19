import { proxyTemplateVersions, type VersionsParams } from '../../versions-proxy';

export async function POST(request: Request, { params }: { params: VersionsParams }) {
  return proxyTemplateVersions(request, params, { method: 'POST', suffix: ({ versionId }) => `/${versionId}/publish` });
}
