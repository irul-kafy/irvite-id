import { put as vercelBlobPut } from '@vercel/blob/client';
import { sniffContentType } from '@/app/templates/utils/asset-upload';

export type EventMediaType = 'PHOTO' | 'VIDEO' | 'AUDIO' | 'THUMBNAIL';

/**
 * Vercel refuses request bodies over 4.5 MB. Files up to this size travel in the request
 * as before (with room for the form fields); bigger ones go straight to Blob storage.
 */
export const DIRECT_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
const MULTIPART_THRESHOLD_BYTES = 5 * 1024 * 1024;

type Upload = { file: File; type: EventMediaType; slot: string; order: number };
type Deps = { fetch?: typeof fetch; put?: typeof vercelBlobPut };
type Ticket =
  | { mode: 'direct' }
  | { mode: 'blob'; storageKey: string; clientToken: string; ticket: string };

async function readAnswer(res: Response, fallback: string): Promise<Record<string, unknown>> {
  const data: unknown = await res.json().catch(() => ({}));
  const body = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  if (!res.ok) {
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(typeof message === 'string' && message ? message : fallback);
  }
  return body;
}

function parseTicket(body: Record<string, unknown>): Ticket {
  if (body.mode === 'direct') return { mode: 'direct' };
  const { storageKey, clientToken, ticket } = body;
  if (
    body.mode === 'blob' &&
    typeof storageKey === 'string' &&
    typeof clientToken === 'string' &&
    typeof ticket === 'string'
  ) {
    return { mode: 'blob', storageKey, clientToken, ticket };
  }
  throw new Error('Gagal menyiapkan unggahan. Coba lagi.');
}

const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** Uploads one file to an event slot. Throws an Error with a message for the operator. */
export async function uploadEventMedia(
  eventId: string,
  { file, type, slot, order }: Upload,
  deps: Deps = {},
): Promise<void> {
  const fetchFn = deps.fetch ?? globalThis.fetch;
  const putFn = deps.put ?? vercelBlobPut;
  const base = `/api/events/${eventId}/media`;

  if (file.size > DIRECT_UPLOAD_MAX_BYTES) {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const contentType = sniffContentType(head) ?? file.type;
    const ticket = parseTicket(
      await readAnswer(
        await fetchFn(
          `${base}/upload-ticket`,
          postJson({ type, slot, order, contentType, size: file.size }),
        ),
        'Gagal menyiapkan unggahan. Coba lagi.',
      ),
    );
    if (ticket.mode === 'blob') {
      try {
        await putFn(ticket.storageKey, file, {
          access: 'public',
          token: ticket.clientToken,
          contentType,
          multipart: file.size > MULTIPART_THRESHOLD_BYTES,
        });
      } catch {
        throw new Error('Unggahan ke penyimpanan gagal. Periksa koneksi lalu coba lagi.');
      }
      const register = () => fetchFn(`${base}/register`, postJson({ ticket: ticket.ticket }));
      // The API stores one row per ticket, so asking again after a lost answer is safe.
      const res = await register().catch(register);
      await readAnswer(res, 'File terunggah, tetapi gagal disimpan ke acara. Coba lagi.');
      return;
    }
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('type', type);
  formData.append('slot', slot);
  formData.append('order', String(order));
  await readAnswer(
    await fetchFn(base, { method: 'POST', body: formData }),
    'Gagal mengunggah file media',
  );
}
