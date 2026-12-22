import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { type Response } from 'express';
import { MediaStorageService } from './media-storage.service';

/** Guest media can be replaced or deleted, so the redirect is only cached for an hour. */
export const PUBLIC_MEDIA_REDIRECT_CACHE_CONTROL = 'public, max-age=3600';

/**
 * Answers a guest media request with a 302 to the verified public Blob object, so the
 * function never downloads or proxies the file. Call only after the caller has resolved
 * the key from a media row that passed the invitation/event access checks.
 *
 * Returns false when nothing was sent and the caller must use the local/DB fallback
 * (Blob storage off, Blob has no such object, or Blob is unreachable/slow). The caller
 * answers 404 only when that fallback has nothing either.
 * Clients re-send Range/HEAD to the Blob URL, which serves both natively.
 */
export async function redirectToPublicBlob(
  storage: Pick<MediaStorageService, 'blobEnabled' | 'resolvePublicBlobUrl'>,
  key: string,
  res: Response,
): Promise<boolean> {
  if (!storage.blobEnabled) return false;
  let url: string | null;
  try {
    url = await storage.resolvePublicBlobUrl(key);
  } catch (error) {
    // Blob unreachable or timed out: use the DB copy rather than failing the guest.
    if (error instanceof ServiceUnavailableException) return false;
    throw error;
  }
  if (!url) return false;

  res.status(HttpStatus.FOUND);
  res.header('Location', url);
  res.header('Cache-Control', PUBLIC_MEDIA_REDIRECT_CACHE_CONTROL);
  res.header('X-Content-Type-Options', 'nosniff');
  res.end();
  return true;
}
