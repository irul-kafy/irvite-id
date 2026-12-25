import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isValidAdminOrigin } from '@/utils/origin';
import { getInternalApiBaseUrl } from '@/utils/url';
import { ASSET_PROXY_MAX_REQUEST_BYTES, previewUnconfiguredResponse, uploadTimeoutMs } from './upload-limits';
import { proxyUpstreamJson } from './upstream-json';

const MAX_REQUEST_BYTES = ASSET_PROXY_MAX_REQUEST_BYTES;
const MAX_JSON_BYTES = 512 * 1024;
const JSON_REGISTER_TIMEOUT_MS = 60_000;
const TICKET_TIMEOUT_MS = 30_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The template or event that receives the files. */
export interface UploadTarget {
  id: string;
  /** API path of the upload. */
  path: string;
  invalidId: string;
  failure: string;
}

/** Reads a body up to `maxBytes`, also when it declares no length. */
async function readBoundedText(
  request: Request,
  maxBytes: number,
): Promise<{ text: string } | { tooLarge: true }> {
  const declared = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { tooLarge: true };
  }
  const reader = request.body?.getReader();
  if (!reader) return { text: '' };
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return { tooLarge: true };
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder().decode(combined) };
}

/**
 * Studio file upload: JSON registers files that are already in the file store, multipart
 * carries the files. The API answer passes through unchanged.
 */
export async function proxyAssetUpload(request: Request, target: UploadTarget): Promise<NextResponse> {
  try {
    const unconfigured = previewUnconfiguredResponse();
    if (unconfigured) return unconfigured;
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    if (!UUID_PATTERN.test(target.id)) {
      return NextResponse.json({ message: target.invalidId }, { status: 400 });
    }
    const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType.includes('application/json')) {
      const token = (await cookies()).get('auth_token')?.value;
      if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

      const bodyResult = await readBoundedText(request, MAX_JSON_BYTES);
      if ('tooLarge' in bodyResult) {
        return NextResponse.json(
          { message: 'Asset metadata exceeds its size limit' },
          { status: 413 },
        );
      }

      const internalUrl = getInternalApiBaseUrl();
      return await proxyUpstreamJson(`${internalUrl}${target.path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: bodyResult.text,
        signal: AbortSignal.timeout(JSON_REGISTER_TIMEOUT_MS),
      });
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
    if (!contentType.includes('multipart/form-data')) {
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
    return await proxyUpstreamJson(`${internalUrl}${target.path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: upstream,
      signal: AbortSignal.timeout(uploadTimeoutMs(contentLength)),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    return NextResponse.json(
      { message: timedOut ? 'Asset upload timed out' : target.failure },
      { status: timedOut ? 504 : 500 },
    );
  }
}

/** Asks the API for upload tickets, one per file the browser will send to the file store. */
export async function proxyUploadTickets(request: Request, target?: Omit<UploadTarget, 'failure'>): Promise<NextResponse> {
  try {
    const unconfigured = previewUnconfiguredResponse();
    if (unconfigured) return unconfigured;
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    if (target && !UUID_PATTERN.test(target.id)) {
      return NextResponse.json({ message: target.invalidId }, { status: 400 });
    }
    if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      return NextResponse.json({ message: 'Unsupported Media Type' }, { status: 415 });
    }
    const token = (await cookies()).get('auth_token')?.value;
    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const bodyResult = await readBoundedText(request, MAX_JSON_BYTES);
    if ('tooLarge' in bodyResult) {
      return NextResponse.json(
        { message: 'Ticket request exceeds 512KB limit' },
        { status: 413 },
      );
    }

    const internalUrl = getInternalApiBaseUrl();
    return await proxyUpstreamJson(`${internalUrl}${target?.path ?? '/templates/uploads/tickets'}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: bodyResult.text,
      signal: AbortSignal.timeout(TICKET_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    return NextResponse.json(
      { message: timedOut ? 'Upload ticket request timed out' : 'Failed to request upload tickets' },
      { status: timedOut ? 504 : 500 },
    );
  }
}
