import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
  PayloadTooLargeException,
  ServiceUnavailableException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateTemplateDto } from './dto/create-template.dto';
import { UpdateTemplateDto } from './dto/update-template.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { validateTemplateConfig } from './utils/config-validator';
import { assertBlocksAllowed } from './utils/studio-feature-flag';
import {
  GENERIC_TEMPLATE_DEFINITION,
  getTemplateDefinition,
} from './definitions';
import { TEMPLATE_STATUS } from './template-status';
import {
  APPROVED_TEMPLATE_SEEDS,
  isBuiltInTemplate,
  syncTemplateIdentities,
} from './sync-templates';
import { Prisma } from 'database';
import { BlobNotFoundError } from '@vercel/blob';
import {
  MediaStorageService,
  StoredObjectNotFoundError,
} from '../media/media-storage.service';
import { detectSignature } from '../media/media-signature';
import {
  assertManifestAssetDeclarationsMatch,
  parseTemplateAssetMetadata,
  parseTemplatePackageManifest,
  TEMPLATE_PACKAGE_LIMITS,
  TemplateAssetSlot,
  TemplatePackageManifest,
} from './template-package';
import { randomUUID } from 'crypto';
import {
  extensionForContentType,
  signUploadTicket,
  UPLOAD_TICKET_ERROR,
  UPLOAD_TICKET_TTL_MS,
  verifyUploadTicket,
} from './upload-tickets';
import type { UploadTicketsDto } from './dto/upload-tickets.dto';
import {
  isPrimaryKeyViolation,
  packageTemplateId,
} from './package-template-id';
import { parseStagedAssetRefs, type StagedAssetRef } from './staged-assets';
import { mapWithConcurrency } from './utils/map-with-concurrency';

const TOTAL_ASSET_BYTES_MESSAGE = 'template assets exceed 150 MB in total';
const UPLOAD_UNAVAILABLE_MESSAGE = 'Upload is temporarily unavailable';
const MIN_UPLOAD_TICKET_SECRET_LENGTH = 32;
const STAGED_REGISTRATION_CONCURRENCY = 4;

type PreparedAsset = {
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

// MySQL deadlock (1213) and serialization failure (40001) codes, which Prisma
// reports as P2034 or, from raw queries, as meta.code.
const TRANSACTION_CONFLICT_DB_CODES = new Set(['1213', '40001']);

function isTransactionConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code === 'P2034') return true;
  const dbCode = (error.meta as { code?: unknown } | undefined)?.code;
  return TRANSACTION_CONFLICT_DB_CODES.has(String(dbCode));
}

/**
 * The insert hit the unique index on template_assets.storage_key: another request
 * registered the same staged key first. InnoDB makes a duplicate insert wait for the
 * other transaction, so the winner has committed by the time this error is raised.
 */
function isStorageKeyUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code !== 'P2002') return false;
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  const targets = Array.isArray(target) ? target : [target];
  return targets.some(
    (entry) =>
      typeof entry === 'string' &&
      (entry.includes('storage_key') || entry === 'storageKey'),
  );
}

function isObjectNotFoundError(error: unknown): boolean {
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

function assetByteLimit(slot: TemplateAssetSlot, mimeType: string): number {
  if (slot === 'music') return TEMPLATE_PACKAGE_LIMITS.audioBytes;
  if (slot === 'video') return TEMPLATE_PACKAGE_LIMITS.videoBytes;
  if (slot === 'background' && mimeType.startsWith('video/'))
    return TEMPLATE_PACKAGE_LIMITS.legacyBackgroundVideoBytes;
  return TEMPLATE_PACKAGE_LIMITS.imageBytes;
}

@Injectable()
export class TemplatesService implements OnModuleInit {
  private readonly logger = new Logger(TemplatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MediaStorageService,
  ) {}

  async onModuleInit() {
    try {
      await this.prisma.template.deleteMany({
        where: {
          themeCode: 'KUSUMA_PARAHYANGAN',
          events: { none: {} },
        },
      });
      await syncTemplateIdentities(this.prisma);
      this.logger.log('Template identities synchronized successfully');
    } catch (err) {
      this.logger.warn(
        `Template identity synchronization skipped or deferred: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async findAll(query: PaginationQueryDto) {
    const { page = 1, limit = 10 } = query;
    const skip = (page - 1) * limit;

    const [rawTemplates, total] = await Promise.all([
      this.prisma.template.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { events: true },
          },
        },
      }),
      this.prisma.template.count(),
    ]);

    const data = rawTemplates.map(({ _count, ...rest }) => ({
      ...rest,
      eventUsageCount: _count?.events ?? 0,
    }));

    return {
      data,
      meta: {
        total,
        page,
        limit,
        lastPage: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const template = await this.prisma.template.findUnique({
      where: { id },
      include: {
        assets: {
          select: { id: true, slot: true, order: true, mimeType: true },
        },
        _count: {
          select: { events: true },
        },
      },
    });

    if (!template) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }

    const { _count, ...rest } = template;
    return {
      ...rest,
      eventUsageCount: _count?.events ?? 0,
    };
  }

  async create(createTemplateDto: CreateTemplateDto) {
    if (createTemplateDto.config) {
      assertBlocksAllowed(createTemplateDto.config);
      validateTemplateConfig(createTemplateDto.config);
    }

    const newTemplate = await this.prisma.template.create({
      data: {
        name: createTemplateDto.name,
        themeCode: createTemplateDto.themeCode,
        config: createTemplateDto.config
          ? (createTemplateDto.config as object)
          : undefined,
        previewImageUrl: createTemplateDto.previewImageUrl,
        renderer:
          createTemplateDto.themeCode === 'GENERIC' ? 'GENERIC' : 'CODED',
      },
    });

    return newTemplate;
  }

  async importPackage(
    manifestJson: string,
    assetMetadataJson: string,
    files: Express.Multer.File[],
  ) {
    const manifest = parseTemplatePackageManifest(manifestJson);
    assertBlocksAllowed(manifest.config);
    const metadata = parseTemplateAssetMetadata(assetMetadataJson);
    assertManifestAssetDeclarationsMatch(manifest, metadata);
    if (
      files.length !== metadata.length ||
      new Set(files.map((file) => file.fieldname)).size !== files.length
    ) {
      throw new BadRequestException(
        'Every uploaded asset must be declared exactly once',
      );
    }
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > TEMPLATE_PACKAGE_LIMITS.totalAssetBytes) {
      throw new PayloadTooLargeException(TOTAL_ASSET_BYTES_MESSAGE);
    }

    const existing = await this.prisma.template.findFirst({
      where: { themeCode: manifest.themeCode },
      select: { id: true },
    });
    if (existing)
      throw new ConflictException(
        'themeCode is already used by another template',
      );

    const metadataByField = new Map(
      metadata.map((item) => [item.fieldName, item]),
    );
    const prepared: PreparedAsset[] = files.map((file) => {
      const meta = metadataByField.get(file.fieldname);
      if (!meta)
        throw new BadRequestException('An undeclared asset was uploaded');
      const detected = this.detectTemplateAsset(file.buffer, meta.slot);
      if (file.size > assetByteLimit(meta.slot, detected.mimeType))
        throw new PayloadTooLargeException(
          `${meta.slot} asset exceeds its size limit`,
        );
      return {
        id: randomUUID(),
        slot: meta.slot,
        order: meta.order,
        mimeType: detected.mimeType,
        storageKey: this.storage.generateKey(detected.extension),
        size: file.size,
        buffer: file.buffer,
      };
    });

    return this.persistPackageAssets(manifest, prepared, []);
  }

  async importPackageStaged(manifestJson: string, refsJson: string) {
    // Refs first: the tickets say which staged keys belong to this request, so a
    // rejected manifest below can still delete them (refs that do not parse cannot).
    const refs = parseStagedAssetRefs(refsJson);

    let parsedManifest: TemplatePackageManifest | undefined;
    const { prepared, cleanupKeys } = await this.prepareStagedAssets(
      refs,
      null,
      true,
      () => {
        const candidate = parseTemplatePackageManifest(manifestJson);
        assertBlocksAllowed(candidate.config);
        assertManifestAssetDeclarationsMatch(candidate, refs);
        parsedManifest = candidate;
      },
    );
    const manifest = parsedManifest!;
    try {
      const videoCount = prepared.filter((a) => a.slot === 'video').length;
      if (videoCount > TEMPLATE_PACKAGE_LIMITS.maxVideos) {
        throw new BadRequestException(
          `A template can hold at most ${TEMPLATE_PACKAGE_LIMITS.maxVideos} videos`,
        );
      }
      const totalBytes = prepared.reduce((sum, a) => sum + a.size, 0);
      if (totalBytes > TEMPLATE_PACKAGE_LIMITS.totalAssetBytes) {
        throw new PayloadTooLargeException(TOTAL_ASSET_BYTES_MESSAGE);
      }

      const existing = await this.prisma.template.findFirst({
        where: { themeCode: manifest.themeCode },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          'themeCode is already used by another template',
        );
      }
    } catch (error) {
      await this.deleteUnregisteredKeys(cleanupKeys);
      throw error;
    }

    return this.persistPackageAssets(manifest, prepared, cleanupKeys);
  }

  /**
   * Returns the ticket secret, or refuses with a neutral 503 when it is missing or weak.
   * The env var name is logged on the server only.
   */
  private requireUploadTicketSecret(): string {
    const secret = process.env.TEMPLATE_UPLOAD_TICKET_SECRET?.trim() ?? '';
    if (secret.length < MIN_UPLOAD_TICKET_SECRET_LENGTH) {
      this.logger.error(
        `TEMPLATE_UPLOAD_TICKET_SECRET is missing or shorter than ${MIN_UPLOAD_TICKET_SECRET_LENGTH} characters; Blob uploads are refused`,
      );
      throw new ServiceUnavailableException(UPLOAD_UNAVAILABLE_MESSAGE);
    }
    return secret;
  }

  /** Storage keys among `keys` that a TemplateAsset row already references (any template). */
  private async findRegisteredKeys(keys: string[]): Promise<Set<string>> {
    if (keys.length === 0) return new Set();
    const rows = await this.prisma.templateAsset.findMany({
      where: { storageKey: { in: keys } },
      select: { storageKey: true },
    });
    const wanted = new Set(keys);
    return new Set(
      rows
        .map((row) => row.storageKey)
        .filter((key): key is string => wanted.has(key)),
    );
  }

  /**
   * Deletes keys created by this request, skipping any key a stored asset references
   * (for example one registered by a concurrent request). If the check itself fails,
   * nothing is deleted: an orphan is cheaper than a broken live asset.
   */
  private async deleteUnregisteredKeys(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    let registered: Set<string>;
    try {
      registered = await this.findRegisteredKeys(keys);
    } catch (error) {
      this.logger.warn(
        `Skipped cleanup of ${keys.length} staged upload(s): ${(error as Error)?.message ?? 'unknown error'}`,
      );
      return;
    }
    await Promise.allSettled(
      keys
        .filter((key) => !registered.has(key))
        .map((key) => this.storage.deleteFile(key)),
    );
  }

  /**
   * Cleanup after a failed registration. On a transaction conflict the winner may not
   * have committed yet, so a ticket key cannot be proven unused: keep it (an orphan is
   * cheaper than a broken live asset). Keys this request created itself are removed.
   */
  private async cleanupAfterFailedRegistration(
    error: unknown,
    prepared: PreparedAsset[],
    cleanupKeys: string[],
  ): Promise<void> {
    if (!isTransactionConflict(error)) {
      await this.deleteUnregisteredKeys(cleanupKeys);
      return;
    }
    const ticketKeys = new Set(
      prepared
        .filter((asset) => asset.fromTicket)
        .map((asset) => asset.storageKey),
    );
    await this.deleteUnregisteredKeys(
      cleanupKeys.filter((key) => !ticketKeys.has(key)),
    );
  }

  private async prepareStagedAssets(
    refs: StagedAssetRef[],
    expectedTemplateId: string | null,
    allowSourceCopy: boolean,
    validate?: () => void | Promise<void>,
  ): Promise<{ prepared: PreparedAsset[]; cleanupKeys: string[] }> {
    const hasTickets = refs.some((ref) => 'ticket' in ref);
    const secret = hasTickets ? this.requireUploadTicketSecret() : '';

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
        if (!allowSourceCopy && firstError === undefined) {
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
    const registeredKeys = await this.findRegisteredKeys(stagedKeys);
    if (registeredKeys.size > 0 && firstError === undefined) {
      firstError = new BadRequestException(UPLOAD_TICKET_ERROR);
    }
    const cleanupKeys = stagedKeys.filter((key) => !registeredKeys.has(key));

    let prepared: PreparedAsset[];
    try {
      if (firstError !== undefined) throw firstError;
      await validate?.();

      prepared = await mapWithConcurrency(
        refs,
        STAGED_REGISTRATION_CONCURRENCY,
        async (ref): Promise<PreparedAsset> => {
          if ('sourceAssetId' in ref) {
            const source = await this.prisma.templateAsset.findUnique({
              where: { id: ref.sourceAssetId },
              select: { id: true, storageKey: true, mimeType: true },
            });
            if (!source) {
              throw new BadRequestException('source asset not found');
            }
            const ext = extensionForContentType(ref.slot, source.mimeType);
            const newKey = this.storage.generateKey(ext);
            // Recorded before the copy so a partial copy is cleaned up too.
            cleanupKeys.push(newKey);
            try {
              await this.storage.copyObject(source.storageKey, newKey);
            } catch (error) {
              if (isObjectNotFoundError(error)) {
                throw new BadRequestException('source asset not found');
              }
              throw error;
            }

            const { size, detected } = await this.verifyStoredBlobAsset(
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
          if (
            claims.templateId !== expectedTemplateId ||
            claims.slot !== ref.slot ||
            claims.order !== ref.order
          ) {
            throw new BadRequestException(UPLOAD_TICKET_ERROR);
          }

          const { size, detected } = await this.verifyStoredBlobAsset(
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
      await this.deleteUnregisteredKeys(cleanupKeys);
      throw error;
    }

    return { prepared, cleanupKeys };
  }

  private async verifyStoredBlobAsset(
    storageKey: string,
    slot: TemplateAssetSlot,
  ): Promise<{
    size: number;
    detected: { mimeType: string; extension: string };
  }> {
    let size: number;
    try {
      size = await this.storage.getStoredSize(storageKey);
    } catch (error) {
      if (isObjectNotFoundError(error)) {
        throw new BadRequestException('uploaded file was not found in storage');
      }
      throw error;
    }

    let header: Buffer;
    try {
      header = await this.storage.readFirstBytes(storageKey, 64);
    } catch (error) {
      if (isObjectNotFoundError(error)) {
        throw new BadRequestException('uploaded file was not found in storage');
      }
      throw error;
    }

    const detected = this.detectTemplateAsset(header, slot);
    if (size > assetByteLimit(slot, detected.mimeType)) {
      throw new PayloadTooLargeException(
        `${slot} asset exceeds its size limit`,
      );
    }
    return { size, detected };
  }

  private async persistPackageAssets(
    manifest: TemplatePackageManifest,
    prepared: PreparedAsset[],
    initialCleanupKeys: string[],
  ) {
    const thumbnail = prepared.find((asset) => asset.slot === 'thumbnail');
    const writtenKeys: string[] = [];
    try {
      for (const asset of prepared) {
        if (asset.buffer) {
          writtenKeys.push(asset.storageKey);
          await this.storage.writeFile(asset.storageKey, asset.buffer);
        }
      }

      return await this.prisma.$transaction(async (tx) => {
        if (
          await tx.template.findFirst({
            where: { themeCode: manifest.themeCode },
            select: { id: true },
          })
        ) {
          throw new ConflictException(
            'themeCode is already used by another template',
          );
        }
        // The id is derived from themeCode, so a simultaneous import of the same
        // package loses on the primary key. A template that was imported earlier
        // and then renamed still owns that id: fall back to a random one.
        const stableId = packageTemplateId(manifest.themeCode);
        const idTaken = await tx.template.findFirst({
          where: { id: stableId },
          select: { id: true },
        });
        const template = await tx.template.create({
          data: {
            id: idTaken ? randomUUID() : stableId,
            name: manifest.name,
            themeCode: manifest.themeCode,
            renderer: 'GENERIC',
            status: TEMPLATE_STATUS.HIDDEN,
            // Validated DTO (whitelisted, nested), so a JSON round trip keeps
            // layoutMode/blocks and every other allowed field.
            config: JSON.parse(JSON.stringify(manifest.config)) as object,
            previewImageUrl: thumbnail
              ? `/templates/assets/${thumbnail.id}/file`
              : undefined,
          },
        });
        if (prepared.length > 0) {
          await tx.templateAsset.createMany({
            data: prepared.map((asset) => ({
              id: asset.id,
              slot: asset.slot,
              order: asset.order,
              mimeType: asset.mimeType,
              storageKey: asset.storageKey,
              templateId: template.id,
            })),
          });
        }
        return { ...template, assetCount: prepared.length };
      });
    } catch (error) {
      await Promise.allSettled(
        writtenKeys.map((key) => this.storage.deleteFile(key)),
      );
      await this.cleanupAfterFailedRegistration(
        error,
        prepared,
        initialCleanupKeys,
      );
      if (isTransactionConflict(error) || isPrimaryKeyViolation(error)) {
        throw new ConflictException(
          'Another template import is in progress. Check the catalog before retrying.',
        );
      }
      if (isStorageKeyUniqueViolation(error)) {
        throw new BadRequestException(UPLOAD_TICKET_ERROR);
      }
      throw error;
    }
  }

  async deleteAsset(templateId: string, assetId: string) {
    const asset = await this.prisma.templateAsset.findFirst({
      where: { id: assetId, templateId },
      select: { id: true, slot: true, storageKey: true },
    });
    if (!asset) {
      throw new NotFoundException('Template asset not found');
    }
    await this.prisma.templateAsset.delete({ where: { id: asset.id } });
    if (asset.slot === 'thumbnail') {
      await this.prisma.template.update({
        where: { id: templateId },
        data: { previewImageUrl: null },
      });
    }
    await this.storage.deleteFile(asset.storageKey).catch(() => undefined);
    return { deleted: true, id: asset.id };
  }

  async getAssetFile(assetId: string): Promise<
    | { storageKey: string; mimeType: string; redirectUrl: string }
    | {
        storageKey: string;
        size: number;
        mimeType: string;
        createStream: (range?: {
          start: number;
          end: number;
        }) => ReturnType<MediaStorageService['createReadStream']>;
      }
  > {
    const asset = await this.prisma.templateAsset.findUnique({
      where: { id: assetId },
      select: { storageKey: true, mimeType: true },
    });
    if (!asset) throw new NotFoundException('Template asset not found');
    const { storageKey } = asset;

    if (this.storage.blobEnabled) {
      let redirectUrl: string;
      try {
        redirectUrl = await this.storage.publicUrl(storageKey);
      } catch (error) {
        if (isObjectNotFoundError(error)) {
          throw new NotFoundException('Template asset file not found');
        }
        throw error;
      }
      return {
        storageKey,
        mimeType: asset.mimeType,
        redirectUrl,
      };
    }

    const stat = await this.storage.getFileStat(storageKey).catch(() => null);
    if (!stat) throw new NotFoundException('Template asset file not found');
    return {
      storageKey,
      size: stat.size,
      mimeType: asset.mimeType,
      createStream: (range?: { start: number; end: number }) =>
        this.storage.createReadStream(storageKey, range),
    };
  }

  /**
   * Enforces the per-template video count and the total size of every stored
   * asset after this upload. An asset replaced at the same slot and order no
   * longer counts. It runs outside the write transaction, so concurrent
   * uploads to one template can overshoot the total slightly.
   */
  private async assertAssetBudget(
    templateId: string,
    incoming: Array<{ slot: TemplateAssetSlot; order: number; size: number }>,
  ) {
    const incomingPositions = new Set(
      incoming.map((asset) => `${asset.slot}:${asset.order}`),
    );
    const kept = (
      await this.prisma.templateAsset.findMany({
        where: { templateId },
        select: { slot: true, order: true, storageKey: true },
      })
    ).filter((asset) => !incomingPositions.has(`${asset.slot}:${asset.order}`));

    const videoCount =
      kept.filter((asset) => asset.slot === 'video').length +
      incoming.filter((asset) => asset.slot === 'video').length;
    if (videoCount > TEMPLATE_PACKAGE_LIMITS.maxVideos) {
      throw new BadRequestException(
        `A template can hold at most ${TEMPLATE_PACKAGE_LIMITS.maxVideos} videos`,
      );
    }

    let keptSizes: number[];
    try {
      keptSizes = await Promise.all(
        kept.map((asset) =>
          this.storage.getStoredSize(asset.storageKey).catch((error) => {
            // A file that is definitely gone holds no bytes; it must not block uploads forever.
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
    const total =
      keptSizes.reduce((sum, size) => sum + size, 0) +
      incoming.reduce((sum, asset) => sum + asset.size, 0);
    if (total > TEMPLATE_PACKAGE_LIMITS.totalAssetBytes) {
      throw new PayloadTooLargeException(TOTAL_ASSET_BYTES_MESSAGE);
    }
  }

  private detectTemplateAsset(buffer: Buffer, slot: TemplateAssetSlot) {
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

  async issueUploadTickets(dto: UploadTicketsDto): Promise<
    | { mode: 'direct' }
    | {
        mode: 'blob';
        files: Array<{
          storageKey: string;
          clientToken: string;
          ticket: string;
        }>;
      }
  > {
    if (!this.storage.blobEnabled) {
      return { mode: 'direct' };
    }

    const files = dto.files ?? [];
    if (files.length === 0) {
      return { mode: 'blob', files: [] };
    }

    const secret = this.requireUploadTicketSecret();

    if (files.length > TEMPLATE_PACKAGE_LIMITS.files) {
      throw new BadRequestException(
        `A package can contain at most ${TEMPLATE_PACKAGE_LIMITS.files} assets`,
      );
    }

    const seenPositions = new Set<string>();
    const prepared = files.map((file) => {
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

    if (dto.templateId) {
      await this.findOne(dto.templateId);
      await this.assertAssetBudget(dto.templateId, prepared);
    } else {
      const videoCount = prepared.filter((a) => a.slot === 'video').length;
      if (videoCount > TEMPLATE_PACKAGE_LIMITS.maxVideos) {
        throw new BadRequestException(
          `A template can hold at most ${TEMPLATE_PACKAGE_LIMITS.maxVideos} videos`,
        );
      }
      const total = prepared.reduce((sum, a) => sum + a.size, 0);
      if (total > TEMPLATE_PACKAGE_LIMITS.totalAssetBytes) {
        throw new PayloadTooLargeException(TOTAL_ASSET_BYTES_MESSAGE);
      }
    }

    const exp = Date.now() + UPLOAD_TICKET_TTL_MS;
    const templateId = dto.templateId ?? null;
    const issued = await Promise.all(
      prepared.map(async (item) => {
        const storageKey = this.storage.generateKey(item.extension);
        const clientToken = await this.storage.createClientUploadToken(
          storageKey,
          item.contentType,
          item.maxBytes,
        );
        const ticket = signUploadTicket(
          {
            storageKey,
            slot: item.slot,
            order: item.order,
            templateId,
            contentType: item.contentType,
            exp,
          },
          secret,
        );
        return { storageKey, clientToken, ticket };
      }),
    );

    return { mode: 'blob', files: issued };
  }

  async replaceAssets(
    id: string,
    assetMetadataRaw: string,
    files: Express.Multer.File[],
  ) {
    const template = await this.findOne(id);
    if (files.length === 0) {
      throw new BadRequestException('No asset files uploaded');
    }
    if (files.length > TEMPLATE_PACKAGE_LIMITS.files) {
      throw new BadRequestException('Too many asset files uploaded');
    }
    const metadata = parseTemplateAssetMetadata(assetMetadataRaw ?? '[]');
    if (metadata.length !== files.length) {
      throw new BadRequestException(
        'Asset metadata entries must match uploaded files',
      );
    }
    const metadataByField = new Map(
      metadata.map((item) => [item.fieldName, item]),
    );
    const prepared: PreparedAsset[] = files.map((file) => {
      const meta = metadataByField.get(file.fieldname);
      if (!meta) {
        throw new BadRequestException('An undeclared asset was uploaded');
      }
      const detected = this.detectTemplateAsset(file.buffer, meta.slot);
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
        storageKey: this.storage.generateKey(detected.extension),
        buffer: file.buffer,
        size: file.size,
      };
    });
    await this.assertAssetBudget(template.id, prepared);
    return this.persistReplacedAssets(template.id, prepared, []);
  }

  async replaceAssetsStaged(id: string, refsJson: string) {
    const refs = parseStagedAssetRefs(refsJson ?? '[]');
    if (refs.length === 0) {
      throw new BadRequestException('No asset files uploaded');
    }

    // The template lookup runs inside the cleanup scope, so a template deleted in
    // another tab (404) still removes this request's staged uploads.
    const { prepared, cleanupKeys } = await this.prepareStagedAssets(
      refs,
      id,
      false,
      async () => {
        await this.findOne(id);
      },
    );
    try {
      await this.assertAssetBudget(id, prepared);
    } catch (error) {
      await this.deleteUnregisteredKeys(cleanupKeys);
      throw error;
    }
    return this.persistReplacedAssets(id, prepared, cleanupKeys);
  }

  private async persistReplacedAssets(
    templateId: string,
    prepared: PreparedAsset[],
    initialCleanupKeys: string[],
  ) {
    const writtenKeys: string[] = [];
    const oldKeysToDelete: string[] = [];
    const newKeys = new Set(prepared.map((asset) => asset.storageKey));
    try {
      for (const asset of prepared) {
        if (asset.buffer) {
          writtenKeys.push(asset.storageKey);
          await this.storage.writeFile(asset.storageKey, asset.buffer);
        }
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        for (const asset of prepared) {
          const existing = await tx.templateAsset.findUnique({
            where: {
              templateId_slot_order: {
                templateId,
                slot: asset.slot,
                order: asset.order,
              },
            },
            select: { id: true, storageKey: true },
          });
          if (existing) {
            // A replaced row never takes a key that one of the new rows uses.
            if (!newKeys.has(existing.storageKey)) {
              oldKeysToDelete.push(existing.storageKey);
            }
            await tx.templateAsset.delete({ where: { id: existing.id } });
          }
          await tx.templateAsset.create({
            data: {
              id: asset.id,
              templateId,
              slot: asset.slot,
              order: asset.order,
              mimeType: asset.mimeType,
              storageKey: asset.storageKey,
            },
          });
        }
        const newThumb = prepared.find((a) => a.slot === 'thumbnail');
        return tx.template.update({
          where: { id: templateId },
          data: newThumb
            ? {
                previewImageUrl: `/api/v1/templates/assets/${newThumb.id}/file`,
              }
            : {},
          include: {
            assets: {
              select: { id: true, slot: true, order: true, mimeType: true },
              orderBy: { order: 'asc' },
            },
          },
        });
      });

      await Promise.allSettled(
        oldKeysToDelete.map((key) => this.storage.deleteFile(key)),
      );
      return updated;
    } catch (error) {
      await Promise.allSettled(
        writtenKeys.map((key) => this.storage.deleteFile(key)),
      );
      await this.cleanupAfterFailedRegistration(
        error,
        prepared,
        initialCleanupKeys,
      );
      if (isTransactionConflict(error)) {
        throw new ConflictException(
          'Another asset update for this template is in progress. Reload before retrying.',
        );
      }
      if (isStorageKeyUniqueViolation(error)) {
        throw new BadRequestException(UPLOAD_TICKET_ERROR);
      }
      throw error;
    }
  }

  async update(id: string, updateTemplateDto: UpdateTemplateDto) {
    // Check if exists
    const current = await this.findOne(id);
    if (
      current.renderer === 'GENERIC' &&
      updateTemplateDto.themeCode !== undefined &&
      updateTemplateDto.themeCode !== current.themeCode
    ) {
      throw new BadRequestException(
        'Imported template themeCode cannot be changed',
      );
    }

    const data: import('@prisma/client').Prisma.TemplateUpdateInput = {
      name: updateTemplateDto.name,
      themeCode: updateTemplateDto.themeCode,
      previewImageUrl: updateTemplateDto.previewImageUrl,
      status: updateTemplateDto.status,
    };
    if (updateTemplateDto.config !== undefined) {
      assertBlocksAllowed(updateTemplateDto.config);
      validateTemplateConfig(updateTemplateDto.config);
      data.config = updateTemplateDto.config as object;
    }

    const updatedTemplate = await this.prisma.template.update({
      where: { id },
      data,
    });

    return updatedTemplate;
  }

  async permanentDelete(id: string) {
    // 1. find template
    const template = await this.prisma.template.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        themeCode: true,
        status: true,
        assets: { select: { storageKey: true } },
      },
    });

    // 2. 404 if missing
    if (!template) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }

    // 3. reject built-in template with ConflictException (409)
    if (isBuiltInTemplate(template.themeCode)) {
      throw new ConflictException(
        'Built-in system templates cannot be permanently deleted. Archive the template instead.',
      );
    }

    // 4. require status === ARCHIVED
    if (template.status !== TEMPLATE_STATUS.ARCHIVED) {
      throw new BadRequestException(
        `Only archived templates can be permanently deleted. Current status is ${template.status}. Archive the template first.`,
      );
    }

    // 5. verify zero event references (template or any of its versions) and delete inside a single transaction
    try {
      await this.prisma.$transaction(async (tx) => {
        const eventUsageCount = await tx.event.count({
          where: {
            OR: [{ templateId: id }, { templateVersion: { templateId: id } }],
          },
        });

        if (eventUsageCount > 0) {
          throw new ConflictException(
            `Cannot delete template: it is referenced by ${eventUsageCount} event(s). Templates with event references cannot be permanently deleted.`,
          );
        }

        if (template.assets.length > 0) {
          await tx.templateAsset.deleteMany({ where: { templateId: id } });
        }

        await tx.templateVersion.deleteMany({ where: { templateId: id } });
        await tx.template.delete({ where: { id } });
      });

      if (this.storage && template.assets.length > 0) {
        const cleanup = await Promise.allSettled(
          template.assets.map((asset) =>
            this.storage.deleteFile(asset.storageKey),
          ),
        );
        if (cleanup.some((result) => result.status === 'rejected')) {
          this.logger.error(
            `One or more asset files for template ${id} could not be removed`,
          );
        }
      }

      return {
        status: 'success',
        message: `Template "${template.name}" permanently deleted successfully`,
        data: {
          id: template.id,
          name: template.name,
          themeCode: template.themeCode,
        },
      };
    } catch (error: unknown) {
      if (
        (error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2003') ||
        (error &&
          typeof error === 'object' &&
          (error as { code?: string }).code === 'P2003')
      ) {
        throw new ConflictException(
          'Cannot delete template: it is referenced by one or more events.',
        );
      }
      throw error;
    }
  }

  async getDefinition(id: string) {
    const template = await this.prisma.template.findUnique({
      where: { id },
      select: { id: true, themeCode: true, renderer: true },
    });

    if (!template) {
      throw new NotFoundException(`Template with ID ${id} not found`);
    }

    const definition =
      template.renderer === 'GENERIC'
        ? GENERIC_TEMPLATE_DEFINITION
        : getTemplateDefinition(template.themeCode);
    if (!definition) {
      throw new NotFoundException(
        `No structured definition found for template theme "${template.themeCode}"`,
      );
    }

    return {
      templateId: template.id,
      themeCode: definition.themeCode,
      schemaVersion: definition.schemaVersion,
      contentFields: definition.contentFields,
      mediaSlots: definition.mediaSlots,
    };
  }

  async getPublicAvailability() {
    const dbTemplates = await this.prisma.template.findMany({
      select: {
        themeCode: true,
        status: true,
      },
      orderBy: { themeCode: 'asc' },
    });

    const existingCodes = new Set(
      dbTemplates.map((t) => t.themeCode?.trim().toUpperCase()),
    );
    const missingApproved = APPROVED_TEMPLATE_SEEDS.filter(
      (seed) => !existingCodes.has(seed.themeCode.trim().toUpperCase()),
    ).map((seed) => ({
      themeCode: seed.themeCode,
      status: seed.initialStatus || 'AVAILABLE',
    }));

    return [...dbTemplates, ...missingApproved];
  }

  async getPublicPackages() {
    return this.prisma.template.findMany({
      where: { renderer: 'GENERIC', status: TEMPLATE_STATUS.AVAILABLE },
      select: { id: true, name: true, themeCode: true, previewImageUrl: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPublicPackage(id: string) {
    const template = await this.prisma.template.findFirst({
      where: { id, renderer: 'GENERIC', status: TEMPLATE_STATUS.AVAILABLE },
      select: {
        name: true,
        themeCode: true,
        config: true,
        assets: {
          select: { id: true, slot: true, mimeType: true, order: true },
          orderBy: { order: 'asc' },
        },
      },
    });
    if (!template) throw new NotFoundException('Published template not found');
    return {
      ...template,
      assets: template.assets.map(({ id: assetId, ...asset }) => ({
        ...asset,
        src: `/templates/assets/${assetId}/file`,
      })),
    };
  }
}
