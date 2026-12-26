import {
  BadRequestException,
  HttpException,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { MediaType, Prisma } from 'database';
import { isOnTrial, TRIAL_MEDIA_LIMITS } from '../events/event-access';
import { assertWritable, lockOwnedEvent } from '../events/owned-event';
import type {
  MediaSlotDefinition,
  TemplateDefinition,
} from '../templates/definitions';
import { PLATFORM_SLOTS } from './platform-slots';

export interface NewMedia {
  id?: string;
  slot: string;
  url: string;
  type: MediaType;
}

interface StoredMedia {
  id: string;
  slot: string;
  type: MediaType;
  url: string;
  order: number;
}

const NAMES: Record<MediaType, string> = {
  PHOTO: 'foto',
  THUMBNAIL: 'gambar',
  VIDEO: 'video',
  AUDIO: 'musik',
};
const megabytes = (bytes: number) => Math.floor(bytes / (1024 * 1024));

/** Where a client may put a file: a place the design shows, or the WhatsApp picture. */
export function clientSlotOf(
  file: { slot?: string; type: MediaType; size: number },
  definition: TemplateDefinition | undefined,
): MediaSlotDefinition {
  const key = file.slot?.trim() ?? '';
  const slot =
    PLATFORM_SLOTS[key] ??
    definition?.mediaSlots.find((known) => known.key === key);
  if (!slot) {
    throw new BadRequestException(
      'Desain yang dipakai tidak punya tempat untuk berkas ini.',
    );
  }
  if (file.type !== slot.mediaType) {
    throw new BadRequestException(
      `Bagian ini hanya menerima ${NAMES[slot.mediaType]}.`,
    );
  }
  if (slot.maxSizeBytes && file.size > slot.maxSizeBytes) {
    throw new PayloadTooLargeException(
      `Berkas terlalu besar. Paling besar ${megabytes(slot.maxSizeBytes)} MB.`,
    );
  }
  return slot;
}

/** The file checks answer in developer terms; this is what a client reads. */
export function explainFileError(error: unknown, maxBytes: number): unknown {
  if (!(error instanceof HttpException)) return error;
  if (error.getStatus() === 413) {
    return new PayloadTooLargeException(
      `Berkas terlalu besar. Paling besar ${megabytes(maxBytes)} MB.`,
    );
  }
  return error.getStatus() === 400
    ? new BadRequestException(
        'Berkas ini tidak bisa dipakai. Foto harus JPG, PNG, atau WebP, musik MP3, dan video MP4.',
      )
    : error;
}

/** Reads the files with a lock, so that two uploads at once are counted one by one. */
const lockMedia = (tx: Prisma.TransactionClient, eventId: string) =>
  tx.$queryRaw<
    StoredMedia[]
  >`SELECT id, slot, type, url, \`order\` FROM medias WHERE event_id = ${eventId} FOR UPDATE`;

/**
 * Adds a stored file to the invitation of a client. A place for one file gives up
 * its old one; `replaced` are the files to delete once this is committed.
 */
export async function addClientMedia<S extends Prisma.MediaSelect>(
  tx: Prisma.TransactionClient,
  eventId: string,
  clientId: string,
  slot: MediaSlotDefinition,
  file: NewMedia,
  select: S,
) {
  const event = await lockOwnedEvent(tx, eventId, clientId);
  assertWritable(event);
  const stored = await lockMedia(tx, eventId);
  const inSlot = stored.filter((media) => media.slot === slot.key);
  const replaced = slot.multiple ? [] : inSlot;

  if (
    slot.multiple &&
    slot.maxItems !== undefined &&
    inSlot.length >= slot.maxItems
  ) {
    throw new BadRequestException(
      `Bagian ini paling banyak ${slot.maxItems} ${NAMES[slot.mediaType]}. Hapus salah satu dulu.`,
    );
  }
  const onTrial = isOnTrial(
    { ...event, clientAccountId: clientId },
    event.order,
  );
  const limit =
    onTrial && file.type !== 'THUMBNAIL'
      ? TRIAL_MEDIA_LIMITS[file.type]
      : undefined;
  const remaining = stored.filter(
    (media) => media.type === file.type && !replaced.includes(media),
  );
  if (limit !== undefined && remaining.length >= limit) {
    throw new BadRequestException(
      `Undangan yang belum aktif bisa menyimpan ${limit} ${NAMES[file.type]}. Hapus yang tidak dipakai, atau aktifkan undangan dulu.`,
    );
  }

  if (replaced.length > 0) {
    await tx.media.deleteMany({
      where: { eventId, id: { in: replaced.map((media) => media.id) } },
    });
  }
  const media = await tx.media.create({
    data: {
      ...file,
      eventId,
      slot: slot.key,
      order: slot.multiple
        ? Math.max(-1, ...inSlot.map((other) => other.order)) + 1
        : 0,
    },
    select,
  });
  return { media, replaced: replaced.map((other) => other.url) };
}

export async function orderClientMedia(
  tx: Prisma.TransactionClient,
  eventId: string,
  clientId: string,
  mediaIds: string[],
): Promise<void> {
  assertWritable(await lockOwnedEvent(tx, eventId, clientId));
  const known = new Set((await lockMedia(tx, eventId)).map(({ id }) => id));
  if (mediaIds.some((id) => !known.has(id))) {
    throw new BadRequestException(
      'Daftar foto sudah berubah. Muat ulang halaman, lalu coba lagi.',
    );
  }
  for (const [order, id] of mediaIds.entries()) {
    await tx.media.update({ where: { id, eventId }, data: { order } });
  }
}
