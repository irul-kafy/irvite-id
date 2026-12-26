import { put as putInStorage } from '@vercel/blob/client';
import { sendToPortal, type PortalAnswer, type PortalSlot } from './portal-api';
import { preparePhoto } from './prepare-photo';

/** Vercel refuses requests over 4.5 MB; bigger files go straight to the file storage. */
const DIRECT_MAX_BYTES = 4 * 1024 * 1024;
const MULTIPART_BYTES = 5 * 1024 * 1024;
const CONTENT_TYPES = { AUDIO: 'audio/mpeg', VIDEO: 'video/mp4' } as const;

type Put = (
  key: string,
  file: File,
  options: { access: 'public'; token: string; contentType: string; multipart: boolean },
) => Promise<unknown>;
type Ticket = { mode: 'direct' } | { mode: 'blob'; storageKey: string; clientToken: string; ticket: string };

const failed = (message: string): PortalAnswer => ({ ok: false, signedOut: false, status: 0, message });

/** Puts one file in a place of the invitation. */
export async function uploadPortalMedia(
  eventId: string,
  slot: PortalSlot,
  original: File,
  {
    request = fetch,
    prepare = preparePhoto,
    put = putInStorage,
  }: { request?: typeof fetch; prepare?: (file: File) => Promise<File>; put?: Put } = {},
): Promise<PortalAnswer> {
  const media = `${eventId}/media`;
  let file = original;
  if (slot.mediaType === 'PHOTO') {
    try {
      file = await prepare(original);
    } catch {
      return failed('Foto ini tidak bisa dibaca. Pakai JPG atau PNG.');
    }
  }
  if (slot.maxSizeBytes && file.size > slot.maxSizeBytes) {
    return failed(`Berkas terlalu besar. Paling besar ${Math.floor(slot.maxSizeBytes / (1024 * 1024))} MB.`);
  }

  if (file.size > DIRECT_MAX_BYTES && (slot.mediaType === 'AUDIO' || slot.mediaType === 'VIDEO')) {
    const contentType = CONTENT_TYPES[slot.mediaType];
    const answer = await sendToPortal<Ticket>(
      `${media}/upload-ticket`,
      { method: 'POST', body: { type: slot.mediaType, slot: slot.key, contentType, size: file.size } },
      request,
    );
    if (!answer.ok) return answer;
    if (answer.data.mode === 'blob') {
      const { storageKey, clientToken, ticket } = answer.data;
      try {
        await put(storageKey, file, {
          access: 'public',
          token: clientToken,
          contentType,
          multipart: file.size > MULTIPART_BYTES,
        });
      } catch {
        return failed('Unggahan terputus. Periksa internet Anda, lalu coba lagi.');
      }
      const register = () => sendToPortal(`${media}/register`, { method: 'POST', body: { ticket } }, request);
      const registered = await register();
      // One ticket makes one file, so asking again after a lost answer is safe.
      return !registered.ok && registered.status === 0 ? register() : registered;
    }
  }

  const form = new FormData();
  form.append('file', file);
  form.append('type', slot.mediaType);
  form.append('slot', slot.key);
  return sendToPortal(media, { method: 'POST', body: form }, request);
}
