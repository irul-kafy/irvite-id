import {
  BadRequestException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from 'database';
import {
  deleteUnreferencedFiles,
  findReferencedKeys,
} from '../event-designs/shared-files';
import { detectSignature } from '../media/media-signature';
import {
  StoredObjectNotFoundError,
  type MediaStorageService,
} from '../media/media-storage.service';
import { isObjectNotFoundError } from '../media/stored-asset-file';
import type { UploadTicketFileDto } from './dto/upload-tickets.dto';
import type { StagedAssetRef } from './staged-assets';
import {
  parseTemplateAssetMetadata,
  TEMPLATE_PACKAGE_LIMITS,
  type TemplateAssetSlot,
} from './template-package';
import {
  assertTicketOwner,
  extensionForContentType,
  signUploadTicket,
  UPLOAD_TICKET_ERROR,
  UPLOAD_TICKET_TTL_MS,
  verifyUploadTicket,
  type AssetOwner,
} from './upload-tickets';
import { mapWithConcurrency } from './utils/map-with-concurrency';

/** Upload checks shared by templates, template packages and event designs. */
const UPLOAD_UNAVAILABLE_MESSAGE = 'Upload is temporarily unavailable';
const MIN_UPLOAD_TICKET_SECRET_LENGTH = 32;
const STAGED_REGISTRATION_CONCURRENCY = 4;

export type PreparedAsset = {
  id: string;
  slot: TemplateAssetSlot;
  order: number;
  mimeType: string;
  storageKey: string;
  size: number;
  buffer?: Buffer;
  /** The key came from an upload ticket, so a concurrent request may register it too. */
  fromTicket?: true;
};

export type UploadDeps = {
  prisma: Prisma.TransactionClient;
  storage: MediaStorageService;
  logger: { warn(message: string): void; error(message: string): void };
};

export type CheckedUploadFile = {
  slot: TemplateAssetSlot;
  order: number;
  contentType: string;
  size: number;
  extension: string;
  maxBytes: number;
};

// MySQL deadlock (1213) and serialization failure (40001) codes, which Prisma
// reports as P2034 or, from raw queries, as meta.code.
const TRANSACTION_CONFLICT_DB_CODES = new Set(['1213', '40001']);

export function isTransactionConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code === 'P2034') return true;
  const dbCode = (error.meta as { code?: unknown } | undefined)?.code;
  return TRANSACTION_CONFLICT_DB_CODES.has(String(dbCode));
}

export function assetByteLimit(
  slot: TemplateAssetSlot,
  mimeType: string,
): number {
  if (slot === 'music') return TEMPLATE_PACKAGE_LIMITS.audioBytes;
  if (slot === 'video') return TEMPLATE_PACKAGE_LIMITS.videoBytes;
  if (slot === 'background' && mimeType.startsWith('video/'))
    return TEMPLATE_PACKAGE_LIMITS.legacyBackgroundVideoBytes;
  return TEMPLATE_PACKAGE_LIMITS.imageBytes;
}

/**
 * Returns the ticket secret, or refuses with a neutral 503 when it is missing or weak.
 * The env var name is logged on the server only.
 */
export function requireUploadTicketSecret(
  logger: UploadDeps['logger'],
): string {
  const secret = process.env.TEMPLATE_UPLOAD_TICKET_SECRET?.trim() ?? '';
  if (secret.length < MIN_UPLOAD_TICKET_SECRET_LENGTH) {
    logger.error(
      `TEMPLATE_UPLOAD_TICKET_SECRET is missing or shorter than ${MIN_UPLOAD_TICKET_SECRET_LENGTH} characters; Blob uploads are refused`,
    );
    throw new ServiceUnavailableException(UPLOAD_UNAVAILABLE_MESSAGE);
  }
  return secret;
}

/** Deletes stored files, skipping any key a template or an invitation references. */
function deleteUnregisteredKeys(
  deps: UploadDeps,
  keys: string[],
): Promise<void> {
  return deleteUnreferencedFiles(deps.prisma, deps.storage, keys, deps.logger);
}

/**
 * Cleanup after a failed registration. On a transaction conflict the winner may not
 * have committed yet, so a ticket key cannot be proven unused: keep it (an orphan is
 * cheaper than a broken live asset). Keys this request created itself are removed.
 */
export async function cleanupAfterFailedRegistration(
  deps: UploadDeps,
  error: unknown,
  prepared: PreparedAsset[],
  cleanupKeys: string[],
): Promise<void> {
  if (!isTransactionConflict(error)) {
    await deleteUnregisteredKeys(deps, cleanupKeys);
    return;
  }
  const ticketKeys = new Set(
    prepared
      .filter((asset) => asset.fromTicket)
      .map((asset) => asset.storageKey),
  );
  await deleteUnregisteredKeys(
    deps,
    cleanupKeys.filter((key) => !ticketKeys.has(key)),
  );
}

/**
 * Checks every staged file against its ticket and the stored bytes. On a refusal the files
 * of this request are removed, except any that something already uses.
 */
export async function prepareStagedAssets(
  deps: UploadDeps,
  refs: StagedAssetRef[],
  owner: AssetOwner,
  options: {
    allowSourceCopy?: boolean;
    validate?: () => void | Promise<void>;
  } = {},
): Promise<{ prepared: PreparedAsset[]; cleanupKeys: string[] }> {
  const hasTickets = refs.some((ref) => 'ticket' in ref);
  const secret = hasTickets ? requireUploadTicketSecret(deps.logger) : '';

  // First pass: verify every ticket and remember the first failure, so the keys of all
  // valid tickets are known before anything can throw.
  const verifiedTicketByField = new Map<
    string,
    ReturnType<typeof verifyUploadTicket>
  >();
  const stagedKeys: string[] = [];
  let firstError: Error | undefined;
  for (const ref of refs) {
    if ('sourceAssetId' in ref) {
      if (!options.allowSourceCopy && firstError === undefined) {
        firstError = new BadRequestException(
          'sourceAssetId is only supported when importing a template package',
        );
      }
      continue;
    }
    try {
      const claims = verifyUploadTicket(ref.ticket, secret);
      stagedKeys.push(claims.storageKey);
      verifiedTicketByField.set(ref.fieldName, claims);
    } catch (error) {
      if (firstError === undefined) {
        firstError =
          error instanceof Error
            ? error
            : new BadRequestException(UPLOAD_TICKET_ERROR);
      }
    }
  }

  // A ticket whose key is already registered is a replay: refuse it and never delete
  // that key, because it belongs to a stored asset.
  const registeredKeys = await findReferencedKeys(deps.prisma, stagedKeys);
  if (registeredKeys.size > 0 && firstError === undefined) {
    firstError = new BadRequestException(UPLOAD_TICKET_ERROR);
  }
  const cleanupKeys = stagedKeys.filter((key) => !registeredKeys.has(key));

  let prepared: PreparedAsset[];
  try {
    if (firstError !== undefined) throw firstError;
    await options.validate?.();

    prepared = await mapWithConcurrency(
      refs,
      STAGED_REGISTRATION_CONCURRENCY,
      async (ref): Promise<PreparedAsset> => {
        if ('sourceAssetId' in ref) {
          const source = await deps.prisma.templateAsset.findUnique({
            where: { id: ref.sourceAssetId },
            select: { id: true, storageKey: true, mimeType: true },
          });
          if (!source) {
            throw new BadRequestException('source asset not found');
          }
          const ext = extensionForContentType(ref.slot, source.mimeType);
          const newKey = deps.storage.generateKey(ext);
          // Recorded before the copy so a partial copy is cleaned up too.
          cleanupKeys.push(newKey);
          try {
            await deps.storage.copyObject(source.storageKey, newKey);
          } catch (error) {
            if (isObjectNotFoundError(error)) {
              throw new BadRequestException('source asset not found');
            }
            throw error;
          }

          const { size, detected } = await verifyStoredBlobAsset(
            deps.storage,
            newKey,
            ref.slot,
          );
          return {
            id: randomUUID(),
            slot: ref.slot,
            order: ref.order,
            mimeType: detected.mimeType,
            storageKey: newKey,
            size,
          };
        }

        const claims = verifiedTicketByField.get(ref.fieldName)!;
        assertTicketOwner(claims, owner);
        if (claims.slot !== ref.slot || claims.order !== ref.order) {
          throw new BadRequestException(UPLOAD_TICKET_ERROR);
        }

        const { size, detected } = await verifyStoredBlobAsset(
          deps.storage,
          claims.storageKey,
          ref.slot,
        );
        if (detected.mimeType !== claims.contentType) {
          throw new BadRequestException(
            'uploaded file content does not match declared type',
          );
        }
        return {
          id: randomUUID(),
          slot: ref.slot,
          order: ref.order,
          mimeType: detected.mimeType,
          storageKey: claims.storageKey,
          size,
          fromTicket: true,
        };
      },
    );
  } catch (error) {
    await deleteUnregisteredKeys(deps, cleanupKeys);
    throw error;
  }

  return { prepared, cleanupKeys };
}

export async function verifyStoredBlobAsset(
  storage: MediaStorageService,
  storageKey: string,
  slot: TemplateAssetSlot,
): Promise<{
  size: number;
  detected: { mimeType: string; extension: string };
}> {
  let size: number;
  try {
    size = await storage.getStoredSize(storageKey);
  } catch (error) {
    if (isObjectNotFoundError(error)) {
      throw new BadRequestException('uploaded file was not found in storage');
    }
    throw error;
  }

  let header: Buffer;
  try {
    header = await storage.readFirstBytes(storageKey, 64);
  } catch (error) {
    if (isObjectNotFoundError(error)) {
      throw new BadRequestException('uploaded file was not found in storage');
    }
    throw error;
  }

  const detected = detectTemplateAsset(header, slot);
  if (size > assetByteLimit(slot, detected.mimeType)) {
    throw new PayloadTooLargeException(`${slot} asset exceeds its size limit`);
  }
  return { size, detected };
}

export function detectTemplateAsset(buffer: Buffer, slot: TemplateAssetSlot) {
  const detected = detectSignature(buffer);
  if (!detected)
    throw new BadRequestException(
      'Unsupported or unrecognized asset file signature',
    );
  if (slot === 'music' && detected.mime !== 'audio/mpeg') {
    throw new BadRequestException('The music slot only accepts MP3 audio');
  }
  if (slot === 'video') {
    if (!['MP4', 'WEBM'].includes(detected.kind)) {
      throw new BadRequestException('video only accepts MP4 or WebM videos');
    }
    return { mimeType: detected.mime, extension: detected.extension };
  }
  if (slot === 'background') {
    if (!['PNG', 'JPEG', 'WEBP', 'MP4', 'WEBM'].includes(detected.kind)) {
      throw new BadRequestException(
        'background only accepts PNG, JPEG, WebP images or MP4/WebM videos',
      );
    }
    return { mimeType: detected.mime, extension: detected.extension };
  }
  if (slot !== 'music' && !['PNG', 'JPEG', 'WEBP'].includes(detected.kind)) {
    throw new BadRequestException(
      `${slot} only accepts PNG, JPEG, or WebP images`,
    );
  }
  return { mimeType: detected.mime, extension: detected.extension };
}

/** Slot, order, type and size rules for files that are about to be uploaded. */
export function checkUploadFiles(
  files: UploadTicketFileDto[],
): CheckedUploadFile[] {
  if (files.length > TEMPLATE_PACKAGE_LIMITS.files) {
    throw new BadRequestException(
      `A package can contain at most ${TEMPLATE_PACKAGE_LIMITS.files} assets`,
    );
  }

  const seenPositions = new Set<string>();
  return files.map((file) => {
    const { slot, order, size } = file;
    const contentType = file.contentType.trim().toLowerCase();

    if (
      (slot === 'video' || slot === 'videoPoster') &&
      order > TEMPLATE_PACKAGE_LIMITS.maxVideos - 1
    ) {
      throw new BadRequestException(
        `${slot} order must be between 0 and ${TEMPLATE_PACKAGE_LIMITS.maxVideos - 1}`,
      );
    }
    if (
      (slot === 'ornament' && order > 7) ||
      (slot === 'image' && order > 23) ||
      (!['ornament', 'image', 'video', 'videoPoster'].includes(slot) &&
        order !== 0)
    ) {
      throw new BadRequestException(
        'Only ornaments (maximum 8) and images (maximum 24) support multiple assets',
      );
    }

    const position = `${slot}:${order}`;
    if (seenPositions.has(position)) {
      throw new BadRequestException('Duplicate asset field or slot order');
    }
    seenPositions.add(position);

    const extension = extensionForContentType(slot, contentType);
    const maxBytes = assetByteLimit(slot, contentType);
    if (size > maxBytes) {
      throw new PayloadTooLargeException(
        `${slot} asset exceeds its size limit`,
      );
    }

    return { slot, order, contentType, size, extension, maxBytes };
  });
}

export async function issueStagedTickets(
  storage: MediaStorageService,
  secret: string,
  files: CheckedUploadFile[],
  owner: AssetOwner,
): Promise<Array<{ storageKey: string; clientToken: string; ticket: string }>> {
  const exp = Date.now() + UPLOAD_TICKET_TTL_MS;
  return Promise.all(
    files.map(async (item) => {
      const storageKey = storage.generateKey(item.extension);
      const clientToken = await storage.createClientUploadToken(
        storageKey,
        item.contentType,
        item.maxBytes,
      );
      const ticket = signUploadTicket(
        {
          storageKey,
          slot: item.slot,
          order: item.order,
          templateId: owner.templateId,
          ...(owner.eventId ? { eventId: owner.eventId } : {}),
          contentType: item.contentType,
          exp,
        },
        secret,
      );
      return { storageKey, clientToken, ticket };
    }),
  );
}

/** Files sent straight to the API (no Blob storage): checked, with a new key each. */
export function prepareUploadedFiles(
  storage: MediaStorageService,
  metadataRaw: string,
  files: Express.Multer.File[],
): PreparedAsset[] {
  if (files.length === 0) {
    throw new BadRequestException('No asset files uploaded');
  }
  if (files.length > TEMPLATE_PACKAGE_LIMITS.files) {
    throw new BadRequestException('Too many asset files uploaded');
  }
  const metadata = parseTemplateAssetMetadata(metadataRaw ?? '[]');
  if (metadata.length !== files.length) {
    throw new BadRequestException(
      'Asset metadata entries must match uploaded files',
    );
  }
  const metadataByField = new Map(
    metadata.map((item) => [item.fieldName, item]),
  );
  return files.map((file) => {
    const meta = metadataByField.get(file.fieldname);
    if (!meta) {
      throw new BadRequestException('An undeclared asset was uploaded');
    }
    const detected = detectTemplateAsset(file.buffer, meta.slot);
    if (file.size > assetByteLimit(meta.slot, detected.mimeType)) {
      throw new PayloadTooLargeException(
        `${meta.slot} asset exceeds its size limit`,
      );
    }
    return {
      id: randomUUID(),
      slot: meta.slot,
      order: meta.order,
      mimeType: detected.mimeType,
      storageKey: storage.generateKey(detected.extension),
      buffer: file.buffer,
      size: file.size,
    };
  });
}

/** Sizes of stored files. A file that is definitely gone holds no bytes. */
export async function storedFileSizes(
  storage: Pick<MediaStorageService, 'getStoredSize'>,
  keys: string[],
): Promise<number[]> {
  try {
    return await Promise.all(
      keys.map((key) =>
        storage.getStoredSize(key).catch((error: unknown) => {
          if (error instanceof StoredObjectNotFoundError) return 0;
          throw error;
        }),
      ),
    );
  } catch {
    throw new ServiceUnavailableException(
      'could not verify stored asset sizes',
    );
  }
}
