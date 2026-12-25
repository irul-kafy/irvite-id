import { HttpStatus, NotFoundException } from '@nestjs/common';
import { BlobNotFoundError } from '@vercel/blob';
import type { Response } from 'express';
import {
  MediaStorageService,
  StoredObjectNotFoundError,
} from './media-storage.service';
import {
  parseSingleByteRange,
  RangeNotSatisfiableError,
} from './media-stream-range';

/** A stored design file: a public redirect in production, a local stream otherwise. */
export type StoredAssetFile =
  | { storageKey: string; mimeType: string; redirectUrl: string }
  | {
      storageKey: string;
      size: number;
      mimeType: string;
      createStream: (range?: {
        start: number;
        end: number;
      }) => ReturnType<MediaStorageService['createReadStream']>;
    };

export function isObjectNotFoundError(error: unknown): boolean {
  if (
    error instanceof StoredObjectNotFoundError ||
    error instanceof BlobNotFoundError
  ) {
    return true;
  }
  if (
    error &&
    typeof error === 'object' &&
    (error as { name?: unknown }).name === 'BlobNotFoundError'
  ) {
    return true;
  }
  return false;
}

export async function openStoredAsset(
  storage: MediaStorageService,
  asset: { storageKey: string; mimeType: string },
  notFoundMessage: string,
): Promise<StoredAssetFile> {
  const { storageKey, mimeType } = asset;

  if (storage.blobEnabled) {
    let redirectUrl: string;
    try {
      redirectUrl = await storage.publicUrl(storageKey);
    } catch (error) {
      if (isObjectNotFoundError(error)) {
        throw new NotFoundException(notFoundMessage);
      }
      throw error;
    }
    return { storageKey, mimeType, redirectUrl };
  }

  const stat = await storage.getFileStat(storageKey).catch(() => null);
  if (!stat) throw new NotFoundException(notFoundMessage);
  return {
    storageKey,
    size: stat.size,
    mimeType,
    createStream: (range?: { start: number; end: number }) =>
      storage.createReadStream(storageKey, range),
  };
}

/** Answers a GET or HEAD for an immutable design file, including byte ranges. */
export function sendStoredAsset(
  response: Response,
  asset: StoredAssetFile,
  rangeHeader: string | undefined,
  visibility: 'public' | 'private' = 'public',
): unknown {
  if ('redirectUrl' in asset) {
    response.setHeader('Cache-Control', `${visibility}, max-age=86400`);
    response.setHeader('Location', asset.redirectUrl);
    response.status(HttpStatus.FOUND);
    return response.end();
  }

  response.setHeader(
    'Cache-Control',
    `${visibility}, max-age=31536000, immutable`,
  );
  response.setHeader('Accept-Ranges', 'bytes');

  let range: { start: number; end: number } | null;
  try {
    range = parseSingleByteRange(rangeHeader, asset.size);
  } catch (error) {
    if (error instanceof RangeNotSatisfiableError) {
      // An error answer must not be cached as the immutable asset.
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Content-Range', `bytes */${asset.size}`);
      response.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
      return response.end();
    }
    throw error;
  }

  response.type(asset.mimeType);
  if (range) {
    response.status(HttpStatus.PARTIAL_CONTENT);
    response.setHeader(
      'Content-Range',
      `bytes ${range.start}-${range.end}/${asset.size}`,
    );
    response.setHeader('Content-Length', String(range.end - range.start + 1));
  } else {
    response.status(HttpStatus.OK);
    response.setHeader('Content-Length', String(asset.size));
  }
  // Express routes HEAD to this GET handler: headers only, no file opened.
  if (response.req?.method === 'HEAD') return response.end();

  const stream = asset.createStream(range ?? undefined);
  stream.once('error', () => response.destroy());
  // An aborted request (e.g. Safari seeking) must release the descriptor.
  response.once('close', () => stream.destroy());
  return stream.pipe(response);
}
