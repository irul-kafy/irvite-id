import { getInternalApiBaseUrl } from '@/utils/url';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isValidAdminOrigin } from '@/utils/origin';

import { previewUnconfiguredResponse, ASSET_PROXY_MAX_REQUEST_BYTES, uploadTimeoutMs } from '../../upload-limits';

const MAX_REQUEST_BYTES = ASSET_PROXY_MAX_REQUEST_BYTES;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ templateId: string }> },
) {
  try {
    const unconfigured = previewUnconfiguredResponse();
    if (unconfigured) return unconfigured;
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const { templateId: id } = await context.params;
    if (!UUID_PATTERN.test(id)) {
      return NextResponse.json({ message: 'Invalid template ID' }, { status: 400 });
    }
    // A chunked body has no Content-Length and would reach formData() unbounded: refuse it.
    const rawLength = request.headers.get('content-length')?.trim() ?? '';
    if (!/^\d+$/.test(rawLength)) {
      return NextResponse.json({ message: 'Upload requires a Content-Length header' }, { status: 411 });
    }
    const contentLength = Number(rawLength);
    if (contentLength > MAX_REQUEST_BYTES) {
      return NextResponse.json({ message: 'Upload exceeds 36MB limit' }, { status: 413 });
    }
    if (!request.headers.get('content-type')?.includes('multipart/form-data')) {
      return NextResponse.json({ message: 'Unsupported Media Type' }, { status: 415 });
    }
    const token = (await cookies()).get('auth_token')?.value;
    if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

    const formData = await request.formData();
    const assets = formData.get('assets');
    if (typeof assets !== 'string') {
      return NextResponse.json({ message: 'Asset metadata is required' }, { status: 400 });
    }
    const upstream = new FormData();
    upstream.append('assets', assets);
    for (const [name, value] of formData.entries()) {
      if (value instanceof File) {
        upstream.append(name, value, value.name);
      }
    }

    const internalUrl = getInternalApiBaseUrl();
    const response = await fetch(`${internalUrl}/templates/${id}/assets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: upstream,
      signal: AbortSignal.timeout(uploadTimeoutMs(contentLength)),
    });
    const data = await response.json().catch(() => ({ message: 'Invalid API response' }));
    if (response.status === 401) {
      const unauthorized = NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
      unauthorized.cookies.delete('auth_token');
      return unauthorized;
    }
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    return NextResponse.json(
      { message: timedOut ? 'Asset upload timed out' : 'Failed to upload template assets' },
      { status: timedOut ? 504 : 500 },
    );
  }
}
