import { BadRequestException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import type { TemplateAssetSlot } from './template-package';

export const UPLOAD_TICKET_TTL_MS = 60 * 60 * 1000;
export const UPLOAD_TICKET_ERROR = 'upload ticket is invalid or expired';

export type UploadTicketClaims = {
  storageKey: string;
  slot: TemplateAssetSlot;
  order: number;
  templateId: string | null;
  /** Set only on tickets for one event's design. */
  eventId?: string;
  contentType: string;
  exp: number;
};

/** What an upload belongs to: a template, an event, or (both null) a new template package. */
export type AssetOwner = { templateId: string | null; eventId: string | null };

const VALID_SLOTS = new Set<TemplateAssetSlot>([
  'thumbnail',
  'background',
  'ornament',
  'image',
  'music',
  'video',
  'videoPoster',
]);

const CONTENT_TYPE_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'audio/mpeg': 'mp3',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

export function extensionForContentType(
  slot: TemplateAssetSlot,
  contentType: string,
): string {
  const normalized = contentType.trim().toLowerCase();
  const ext = CONTENT_TYPE_TO_EXT[normalized];
  if (slot === 'music') {
    if (normalized !== 'audio/mpeg') {
      throw new BadRequestException('The music slot only accepts MP3 audio');
    }
    return 'mp3';
  }
  if (slot === 'video') {
    if (normalized !== 'video/mp4' && normalized !== 'video/webm') {
      throw new BadRequestException('video only accepts MP4 or WebM videos');
    }
    return ext;
  }
  if (slot === 'background') {
    if (
      normalized !== 'image/png' &&
      normalized !== 'image/jpeg' &&
      normalized !== 'image/webp' &&
      normalized !== 'video/mp4' &&
      normalized !== 'video/webm'
    ) {
      throw new BadRequestException(
        'background only accepts PNG, JPEG, WebP images or MP4/WebM videos',
      );
    }
    return ext;
  }
  if (
    normalized !== 'image/png' &&
    normalized !== 'image/jpeg' &&
    normalized !== 'image/webp'
  ) {
    throw new BadRequestException(
      `${slot} only accepts PNG, JPEG, or WebP images`,
    );
  }
  return ext;
}

export function signUploadTicket(
  claims: UploadTicketClaims,
  secret: string,
): string {
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString(
    'base64url',
  );
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyUploadTicket(
  ticket: string,
  secret: string,
  now: number = Date.now(),
): UploadTicketClaims {
  if (typeof ticket !== 'string' || !secret) {
    throw new BadRequestException(UPLOAD_TICKET_ERROR);
  }
  const parts = ticket.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new BadRequestException(UPLOAD_TICKET_ERROR);
  }
  const [payload, receivedSig] = parts;
  const expectedSig = createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');

  const receivedBuf = Buffer.from(receivedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    receivedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(receivedBuf, expectedBuf)
  ) {
    throw new BadRequestException(UPLOAD_TICKET_ERROR);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException(UPLOAD_TICKET_ERROR);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BadRequestException(UPLOAD_TICKET_ERROR);
  }
  const record = parsed as Record<string, unknown>;
  if (
    typeof record.storageKey !== 'string' ||
    !record.storageKey ||
    typeof record.slot !== 'string' ||
    !VALID_SLOTS.has(record.slot as TemplateAssetSlot) ||
    typeof record.order !== 'number' ||
    !Number.isSafeInteger(record.order) ||
    (record.templateId !== null && typeof record.templateId !== 'string') ||
    (record.eventId !== undefined &&
      (typeof record.eventId !== 'string' || !record.eventId)) ||
    typeof record.contentType !== 'string' ||
    !record.contentType ||
    typeof record.exp !== 'number' ||
    !Number.isFinite(record.exp) ||
    record.exp < now
  ) {
    throw new BadRequestException(UPLOAD_TICKET_ERROR);
  }

  return {
    storageKey: record.storageKey,
    slot: record.slot as TemplateAssetSlot,
    order: record.order,
    templateId: record.templateId,
    ...(typeof record.eventId === 'string' ? { eventId: record.eventId } : {}),
    contentType: record.contentType,
    exp: record.exp,
  };
}

/** A ticket is valid only for the template, event or package it was issued for. */
export function assertTicketOwner(
  claims: UploadTicketClaims,
  owner: AssetOwner,
): void {
  if (
    claims.templateId !== owner.templateId ||
    (claims.eventId ?? null) !== owner.eventId
  ) {
    throw new BadRequestException(UPLOAD_TICKET_ERROR);
  }
}
