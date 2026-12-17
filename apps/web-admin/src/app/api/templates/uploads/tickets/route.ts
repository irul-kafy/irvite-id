import { getInternalApiBaseUrl } from '@/utils/url';
import { NextResponse } from 'next/server';
import { proxyUpstreamJson } from '../../upstream-json';
import { cookies } from 'next/headers';
import { isValidAdminOrigin } from '@/utils/origin';
import { previewUnconfiguredResponse } from '../../upload-limits';

const MAX_JSON_BYTES = 512 * 1024;
const TICKET_TIMEOUT_MS = 30_000;

async function readBoundedText(
  request: Request,
  maxBytes: number,
): Promise<{ text: string } | { tooLarge: true }> {
  const declared = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { tooLarge: true };
  }
  const reader = request.body?.getReader();
  if (!reader) {
    return { text: '' };
  }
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

export async function POST(request: Request) {
  try {
    const unconfigured = previewUnconfiguredResponse();
    if (unconfigured) return unconfigured;
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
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
    return await proxyUpstreamJson(`${internalUrl}/templates/uploads/tickets`, {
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
