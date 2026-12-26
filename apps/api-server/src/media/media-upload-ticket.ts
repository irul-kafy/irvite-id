import { BadRequestException } from '@nestjs/common';
import { MediaType } from 'database';
import { createHmac, timingSafeEqual } from 'crypto';

export const MEDIA_UPLOAD_TICKET_TTL_MS = 60 * 60 * 1000;
export const MEDIA_UPLOAD_TICKET_ERROR =
  'Tiket unggahan tidak valid atau sudah kedaluwarsa. Silakan unggah ulang.';
export const MIN_MEDIA_TICKET_SECRET_LENGTH = 32;

/**
 * Template tickets are signed with the same secret. This prefix is part of the signed
 * text, so a ticket made for one purpose never verifies for the other.
 */
const SIGNING_CONTEXT = 'event-media:v1:';

export type MediaUploadClaims = {
  storageKey: string;
  eventId: string;
  slot: string;
  type: MediaType;
  order: number;
  contentType: string;
  exp: number;
};

/** What each media type accepts; the same rule applies to the bytes after the upload. */
const EXTENSIONS: Record<MediaType, Record<string, string>> = {
  PHOTO: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
  THUMBNAIL: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
  VIDEO: { 'video/mp4': 'mp4' },
  AUDIO: { 'audio/mpeg': 'mp3' },
};

export function mediaExtension(
  type: MediaType,
  contentType: string,
): string | undefined {
  return EXTENSIONS[type]?.[contentType];
}

const MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
};

export const mediaMimeType = (storageKey: string): string | undefined =>
  MIME_TYPES[storageKey.split('.').pop()?.toLowerCase() ?? ''];

const STORAGE_KEY =
  /^media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.[a-z0-9]+$/;

/**
 * The media row takes the uuid of its stored file as its id, so the primary key stops a
 * ticket that is sent twice from creating a second row for the same file.
 */
export function mediaIdFromStorageKey(storageKey: string): string {
  const id = STORAGE_KEY.exec(storageKey)?.[1];
  if (!id) throw new BadRequestException(MEDIA_UPLOAD_TICKET_ERROR);
  return id;
}

const sign = (payload: string, secret: string): Buffer =>
  createHmac('sha256', secret)
    .update(SIGNING_CONTEXT + payload)
    .digest();

export function signMediaUploadTicket(
  claims: MediaUploadClaims,
  secret: string,
): string {
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString(
    'base64url',
  );
  return `${payload}.${sign(payload, secret).toString('base64url')}`;
}

export function verifyMediaUploadTicket(
  ticket: string,
  secret: string,
  now: number = Date.now(),
): MediaUploadClaims {
  const [payload, signature, ...rest] = ticket.split('.');
  if (!payload || !signature || rest.length > 0) {
    throw new BadRequestException(MEDIA_UPLOAD_TICKET_ERROR);
  }
  const received = Buffer.from(signature, 'base64url');
  const expected = sign(payload, secret);
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  ) {
    throw new BadRequestException(MEDIA_UPLOAD_TICKET_ERROR);
  }
  // The signature proves this server wrote the payload, so its shape is known.
  const claims = JSON.parse(
    Buffer.from(payload, 'base64url').toString('utf8'),
  ) as MediaUploadClaims;
  if (claims.exp < now) {
    throw new BadRequestException(MEDIA_UPLOAD_TICKET_ERROR);
  }
  return claims;
}
