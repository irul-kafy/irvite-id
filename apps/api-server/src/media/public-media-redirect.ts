import { HttpStatus } from '@nestjs/common';
import { type Response } from 'express';
import { MediaStorageService } from './media-storage.service';

/** Guest media is immutable per key, so the redirect itself may be cached for a day. */
export const PUBLIC_MEDIA_REDIRECT_CACHE_CONTROL = 'public, max-age=86400';

/**
 * Answers a guest media request with a 302 to the verified public Blob object, so the
 * function never downloads or proxies the file. Call only after the caller has resolved
 * the key from a media row that passed the invitation/event access checks.
 *
 * Returns false when nothing was sent and the caller must use the local/DB fallback
 * (Blob storage off, or Blob has no such object). Blob being unreachable throws a 503.
 * Clients re-send Range/HEAD to the Blob URL, which serves both natively.
 */
export async function redirectToPublicBlob(
  storage: Pick<MediaStorageService, 'blobEnabled' | 'resolvePublicBlobUrl'>,
  key: string,
  res: Response,
): Promise<boolean> {
  if (!storage.blobEnabled) return false;
  const url = await storage.resolvePublicBlobUrl(key);
  if (!url) return false;

  res.status(HttpStatus.FOUND);
  res.header('Location', url);
  res.header('Cache-Control', PUBLIC_MEDIA_REDIRECT_CACHE_CONTROL);
  res.header('X-Content-Type-Options', 'nosniff');
  res.end();
  return true;
}
