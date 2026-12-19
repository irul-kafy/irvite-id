import { proxyTemplateVersions, type VersionsParams } from '../versions-proxy';

export async function GET(request: Request, { params }: { params: VersionsParams }) {
  return proxyTemplateVersions(request, params, { method: 'GET', suffix: ({ versionId }) => `/${versionId}` });
}

export async function PATCH(request: Request, { params }: { params: VersionsParams }) {
  return proxyTemplateVersions(request, params, { method: 'PATCH', suffix: ({ versionId }) => `/${versionId}` });
}
