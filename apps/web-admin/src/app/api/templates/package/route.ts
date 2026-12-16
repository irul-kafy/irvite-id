import { getInternalApiBaseUrl } from '@/utils/url';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isValidAdminOrigin } from '@/utils/origin';
import { previewUnconfiguredResponse, PACKAGE_PROXY_LIMITS, uploadTimeoutMs } from '../upload-limits';

const MAX_REQUEST_BYTES = PACKAGE_PROXY_LIMITS.requestBytes;
/** Same text as the API's UploadSizeGuard, so the studio maps it to the same Indonesian message. */
const REQUEST_LIMIT_MESSAGE = 'upload exceeds 150 MB in total';

export async function POST(request: Request) {
  try {
    const unconfigured = previewUnconfiguredResponse();
    if (unconfigured) return unconfigured;
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const contentLength = Number(request.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
      return NextResponse.json({ message: REQUEST_LIMIT_MESSAGE }, { status: 413 });
    }
    if (!request.headers.get('content-type')?.includes('multipart/form-data')) {
      return NextResponse.json({ message: 'Unsupported Media Type' }, { status: 415 });
    }
    const token = (await cookies()).get('auth_token')?.value;
    if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

    const reader = request.body?.getReader();
    if (!reader) return NextResponse.json({ message: 'Package body is required' }, { status: 400 });
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let receivedBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      receivedBytes += value.byteLength;
      if (receivedBytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return NextResponse.json({ message: REQUEST_LIMIT_MESSAGE }, { status: 413 });
      }
      chunks.push(new Uint8Array(value));
    }
    let formData: FormData;
    try {
      formData = await new Response(new Blob(chunks), { headers: { 'content-type': request.headers.get('content-type')! } }).formData();
    } catch {
      return NextResponse.json({ message: 'Invalid multipart package' }, { status: 400 });
    }
    const manifest = formData.get('manifest');
    const assets = formData.get('assets');
    if (typeof manifest !== 'string' || typeof assets !== 'string') {
      return NextResponse.json({ message: 'Manifest and asset metadata are required' }, { status: 400 });
    }
    if (
      new TextEncoder().encode(manifest).byteLength > PACKAGE_PROXY_LIMITS.manifestBytes ||
      assets.length > PACKAGE_PROXY_LIMITS.metadataBytes
    ) {
      return NextResponse.json({ message: 'Package metadata exceeds its size limit' }, { status: 413 });
    }

    const upstream = new FormData();
    upstream.append('manifest', manifest);
    upstream.append('assets', assets);
    let fileCount = 0;
    let totalBytes = 0;
    for (const [name, value] of formData.entries()) {
      if (value instanceof File) {
        fileCount += 1;
        totalBytes += value.size;
        if (fileCount > PACKAGE_PROXY_LIMITS.files) {
          return NextResponse.json({ message: `A package can contain at most ${PACKAGE_PROXY_LIMITS.files} assets` }, { status: 413 });
        }
        if (totalBytes > PACKAGE_PROXY_LIMITS.totalAssetBytes) {
          return NextResponse.json({ message: 'template assets exceed 150 MB in total' }, { status: 413 });
        }
        upstream.append(name, value, value.name);
      }
    }

    const internalUrl = getInternalApiBaseUrl();
    const response = await fetch(`${internalUrl}/templates/package`, {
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
      { message: timedOut ? 'Package upload timed out' : 'Template package could not be imported' },
      { status: timedOut ? 504 : 500 },
    );
  }
}
