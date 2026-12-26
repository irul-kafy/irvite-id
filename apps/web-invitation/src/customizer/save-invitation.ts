import { sendToPortal } from '../components/portal/portal-api';
import type { buildDraftSubmissionPayload } from './template-customizer';

export type SaveResult =
  | { kind: 'saved'; id: string; withPhotos: boolean }
  | { kind: 'signed-out' }
  | { kind: 'refused'; message: string };

/**
 * Studio templates (`custom-…`) have no portal yet, so they keep the old draft; a draft
 * that is being edited stays that draft.
 */
export const savesAsInvitation = (templateSlug: string, draftId: string | null): boolean =>
  !draftId && !templateSlug.startsWith('custom-');

/** Turns what is filled in on a demo page into an invitation of the signed-in client. */
export async function saveInvitation(
  { themeCode, eventDate, content, photos }: ReturnType<typeof buildDraftSubmissionPayload>,
  request: typeof fetch = fetch,
): Promise<SaveResult> {
  const send = (withPhotos: unknown[]) =>
    sendToPortal<{ id: string }>(
      '',
      { method: 'POST', body: { themeCode, eventDate, content, photos: withPhotos } },
      request,
    );
  let answer = await send(photos);
  const tooBig = !answer.ok && answer.status === 413;
  if (tooBig) answer = await send([]);
  if (answer.ok) return { kind: 'saved', id: answer.data.id, withPhotos: !tooBig };
  return answer.signedOut ? { kind: 'signed-out' } : { kind: 'refused', message: answer.message };
}
