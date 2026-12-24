import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  HttpException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  Logger,
  StreamableFile,
} from '@nestjs/common';
import * as path from 'path';
import { PrismaService } from '../database/prisma.service';
import {
  MediaStorageService,
  StoredObjectNotFoundError,
} from './media-storage.service';
import { CreateMediaDto, SLOT_REGEX } from './dto/create-media.dto';
import { UpdateMediaDto } from './dto/update-media.dto';
import { Role, MediaType, Prisma } from 'database';
import { detectSignature, type SignatureResult } from './media-signature';
import type { MediaUploadTicketDto } from './dto/media-upload.dto';
import {
  MEDIA_UPLOAD_TICKET_ERROR,
  MEDIA_UPLOAD_TICKET_TTL_MS,
  MIN_MEDIA_TICKET_SECRET_LENGTH,
  mediaExtension,
  mediaIdFromStorageKey,
  signMediaUploadTicket,
  verifyMediaUploadTicket,
} from './media-upload-ticket';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { TYPE_SIZE_LIMITS } from './media.constants';
import {
  GENERIC_TEMPLATE_DEFINITION,
  getTemplateDefinition,
} from '../templates/definitions';

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: MediaStorageService,
  ) {}

  private resolveTemplateDefinition(
    template?: { themeCode: string; renderer: string } | null,
  ) {
    return template?.renderer === 'GENERIC'
      ? GENERIC_TEMPLATE_DEFINITION
      : getTemplateDefinition(template?.themeCode);
  }

  private async assertEventAccessible(
    eventId: string,
    currentUserId: string,
    role: Role,
  ) {
    // Same tenant scope as events/guests: only SUPER_ADMIN crosses owners;
    // ADMIN may touch media of events they own (event.userId).
    const where: Prisma.EventWhereInput =
      role === Role.SUPER_ADMIN
        ? { id: eventId }
        : { id: eventId, userId: currentUserId };

    const event = await this.prisma.event.findFirst({
      where,
      select: {
        id: true,
        template: {
          select: {
            themeCode: true,
            renderer: true,
          },
        },
      },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    return event;
  }

  private safeSelect(): Prisma.MediaSelect {
    return {
      id: true,
      eventId: true,
      slot: true,
      type: true,
      order: true,
      createdAt: true,
    };
  }

  private async resolveFallbackBuffer(
    eventId: string,
    storageKey: string,
  ): Promise<Buffer | null> {
    try {
      const ev = await this.prisma.event.findFirst({
        where: { id: eventId },
        select: { content: true },
      });
      const contentObj =
        ev?.content &&
        typeof ev.content === 'object' &&
        !Array.isArray(ev.content)
          ? (ev.content as Record<string, unknown>)
          : null;
      const fallbackMap =
        contentObj?._mediaFallback &&
        typeof contentObj._mediaFallback === 'object' &&
        !Array.isArray(contentObj._mediaFallback)
          ? (contentObj._mediaFallback as Record<string, unknown>)
          : null;
      const base64Data = fallbackMap?.[storageKey];
      if (typeof base64Data === 'string' && base64Data.length > 0) {
        const buf = Buffer.from(base64Data, 'base64');
        if (buf.length > 0) {
          await this.storageService
            .writeFile(storageKey, buf)
            .catch(() => undefined);
          return buf;
        }
      }
    } catch {
      // Ignore fallback lookup errors
    }
    return null;
  }

  async previewFile(
    eventId: string,
    mediaId: string,
    userId: string,
    role: Role,
  ) {
    await this.assertEventAccessible(eventId, userId, role);

    const media = await this.prisma.media.findFirst({
      where: {
        id: mediaId,
        eventId,
      },
      select: {
        id: true,
        url: true,
        type: true,
      },
    });

    if (!media) {
      throw new NotFoundException('Media not found');
    }

    if (media.type !== MediaType.PHOTO && media.type !== MediaType.THUMBNAIL) {
      throw new NotFoundException('Image not found');
    }

    const types: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };

    const ext = path.extname(media.url).toLowerCase();
    const type = types[ext];
    if (!type) {
      throw new NotFoundException('Image not found');
    }

    try {
      const stat = await this.storageService.getFileStat(media.url);
      return new StreamableFile(
        this.storageService.createReadStream(media.url),
        { type, length: stat.size, disposition: 'inline' },
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        const fallbackBuffer = await this.resolveFallbackBuffer(
          eventId,
          media.url,
        );
        if (fallbackBuffer) {
          return new StreamableFile(fallbackBuffer, {
            type,
            length: fallbackBuffer.length,
            disposition: 'inline',
          });
        }
        throw new NotFoundException('Image not found');
      }
      throw error;
    }
  }

  /** Slot rules of the event's template: known slot, right type, size and free space. */
  private async resolveUploadSlot(
    event: {
      id: string;
      template: { themeCode: string; renderer: string } | null;
    },
    dto: Pick<CreateMediaDto, 'slot' | 'type'>,
    size: number,
  ): Promise<string> {
    // Normalize and validate slot
    const slot = dto.slot && dto.slot.trim() ? dto.slot.trim() : 'general';
    if (!SLOT_REGEX.test(slot)) {
      throw new BadRequestException(
        'slot must start with a lowercase letter and contain only lowercase alphanumeric characters and hyphens (max 50 chars)',
      );
    }

    const definition = this.resolveTemplateDefinition(event.template);

    if (definition) {
      if (slot !== 'general') {
        const slotDef = definition.mediaSlots.find((s) => s.key === slot);
        if (!slotDef) {
          throw new BadRequestException(
            `Slot '${slot}' is not declared in template definition`,
          );
        }

        if (dto.type !== slotDef.mediaType) {
          throw new BadRequestException(
            `Media type '${dto.type}' does not match slot '${slot}' type '${slotDef.mediaType}'`,
          );
        }

        if (slotDef.maxSizeBytes && size > slotDef.maxSizeBytes) {
          throw new PayloadTooLargeException(
            `File exceeds size limit for slot '${slot}'`,
          );
        }

        if (!slotDef.multiple) {
          const existingCount = await this.prisma.media.count({
            where: { eventId: event.id, slot },
          });
          if (existingCount > 0) {
            throw new ConflictException(
              `Slot '${slot}' already has media. Delete existing media first.`,
            );
          }
        } else {
          if (slotDef.maxItems !== undefined) {
            const existingCount = await this.prisma.media.count({
              where: { eventId: event.id, slot },
            });
            if (existingCount >= slotDef.maxItems) {
              throw new BadRequestException(
                `Slot '${slot}' exceeds limit of ${slotDef.maxItems} items`,
              );
            }
          }
        }
      }
    } else {
      if (slot !== 'general') {
        throw new BadRequestException(
          'Template does not support custom media slots',
        );
      }
    }

    return slot;
  }

  /** The first bytes decide what the file is, never its name or declared type. */
  private assertFileMatchesType(
    header: Buffer,
    type: MediaType,
    size: number,
  ): SignatureResult {
    const signature = detectSignature(header);
    if (!signature) {
      throw new BadRequestException('Unknown or unsupported file signature');
    }
    if (!mediaExtension(type, signature.mime)) {
      throw new BadRequestException(
        `File signature ${signature.mime} does not match requested MediaType ${type}`,
      );
    }
    if (size > TYPE_SIZE_LIMITS[type]) {
      throw new PayloadTooLargeException(`File exceeds size limit for ${type}`);
    }
    return signature;
  }

  private uploadTicketSecret(): string {
    const secret = process.env.TEMPLATE_UPLOAD_TICKET_SECRET?.trim() ?? '';
    if (secret.length < MIN_MEDIA_TICKET_SECRET_LENGTH) {
      this.logger.error(
        `TEMPLATE_UPLOAD_TICKET_SECRET is missing or shorter than ${MIN_MEDIA_TICKET_SECRET_LENGTH} characters; large media uploads are refused`,
      );
      throw new ServiceUnavailableException(
        'Unggahan file besar belum tersedia. Hubungi pengelola sistem.',
      );
    }
    return secret;
  }

  /** `direct` means: no Blob storage here, send the file in the request as usual. */
  async createUploadTicket(
    eventId: string,
    dto: MediaUploadTicketDto,
    currentUserId: string,
    role: Role,
  ): Promise<
    | { mode: 'direct' }
    | { mode: 'blob'; storageKey: string; clientToken: string; ticket: string }
  > {
    const event = await this.assertEventAccessible(
      eventId,
      currentUserId,
      role,
    );
    if (!this.storageService.blobEnabled) return { mode: 'direct' };
    const secret = this.uploadTicketSecret();

    const contentType = dto.contentType.trim().toLowerCase();
    const extension = mediaExtension(dto.type, contentType);
    if (!extension) {
      throw new BadRequestException(
        `File type ${contentType} does not match requested MediaType ${dto.type}`,
      );
    }
    if (dto.size > TYPE_SIZE_LIMITS[dto.type]) {
      throw new PayloadTooLargeException(
        `File exceeds size limit for ${dto.type}`,
      );
    }
    const slot = await this.resolveUploadSlot(event, dto, dto.size);

    const storageKey = this.storageService.generateKey(extension);
    const clientToken = await this.storageService.createClientUploadToken(
      storageKey,
      contentType,
      TYPE_SIZE_LIMITS[dto.type],
    );
    const ticket = signMediaUploadTicket(
      {
        storageKey,
        eventId,
        slot,
        type: dto.type,
        order: dto.order ?? 0,
        contentType,
        exp: Date.now() + MEDIA_UPLOAD_TICKET_TTL_MS,
      },
      secret,
    );
    return { mode: 'blob', storageKey, clientToken, ticket };
  }

  async registerUpload(
    eventId: string,
    ticket: string,
    currentUserId: string,
    role: Role,
  ) {
    const event = await this.assertEventAccessible(
      eventId,
      currentUserId,
      role,
    );
    const claims = verifyMediaUploadTicket(ticket, this.uploadTicketSecret());
    if (claims.eventId !== eventId) {
      throw new BadRequestException(MEDIA_UPLOAD_TICKET_ERROR);
    }
    const id = mediaIdFromStorageKey(claims.storageKey);
    const findRegistered = () =>
      this.prisma.media.findFirst({
        where: { id, eventId },
        select: this.safeSelect(),
      });

    // Sent again after the answer got lost: the file is already in the event.
    const registered = await findRegistered();
    if (registered) return registered;

    try {
      const size = await this.storageService.getStoredSize(claims.storageKey);
      const header = await this.storageService.readFirstBytes(
        claims.storageKey,
        64,
      );
      if (size === 0) throw new BadRequestException('File is empty');
      const signature = this.assertFileMatchesType(header, claims.type, size);
      if (signature.mime !== claims.contentType) {
        throw new BadRequestException(
          'Uploaded file content does not match its declared type',
        );
      }
      const slot = await this.resolveUploadSlot(event, claims, size);
      return await this.prisma.media.create({
        data: {
          id,
          eventId,
          slot,
          url: claims.storageKey,
          type: claims.type,
          order: claims.order,
        },
        select: this.safeSelect(),
      });
    } catch (error) {
      // The same ticket sent twice at once: the other request stored the row, and its
      // file must stay.
      const winner = await findRegistered();
      if (winner) return winner;
      if (error instanceof StoredObjectNotFoundError) {
        throw new BadRequestException(
          'File belum sampai di penyimpanan. Silakan unggah ulang.',
        );
      }
      // Only a refused file is removed. After an outage the same ticket can be retried.
      if (error instanceof HttpException && error.getStatus() < 500) {
        await this.storageService.deleteFile(claims.storageKey);
      }
      throw error;
    }
  }

  async create(
    eventId: string,
    dto: CreateMediaDto,
    file: Express.Multer.File,
    currentUserId: string,
    role: Role,
  ) {
    const event = await this.assertEventAccessible(
      eventId,
      currentUserId,
      role,
    );

    if (file.size === 0) {
      throw new BadRequestException('File is empty');
    }

    const slot = await this.resolveUploadSlot(event, dto, file.size);

    const { extension } = this.assertFileMatchesType(
      file.buffer,
      dto.type,
      file.size,
    );

    const key = this.storageService.generateKey(extension);

    // Write file first
    await this.storageService.writeFile(key, file.buffer);

    // Create DB record
    try {
      const media = await this.prisma.media.create({
        data: {
          eventId,
          slot,
          url: key,
          type: dto.type,
          order: dto.order ?? 0,
        },
        select: this.safeSelect(),
      });

      return media;
    } catch (error) {
      try {
        await this.storageService.deleteFile(key);
      } catch (cleanupError: unknown) {
        this.logger.error(
          `Failed to clean up orphaned media file ${key} after DB create error`,
          cleanupError instanceof Error
            ? cleanupError.stack
            : String(cleanupError),
        );
      }
      throw error;
    }
  }

  async findAll(
    eventId: string,
    query: PaginationQueryDto,
    currentUserId: string,
    role: Role,
  ) {
    await this.assertEventAccessible(eventId, currentUserId, role);

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const [total, data] = await Promise.all([
      this.prisma.media.count({ where: { eventId } }),
      this.prisma.media.findMany({
        where: { eventId },
        skip,
        take: limit,
        select: this.safeSelect(),
        orderBy: [
          { slot: 'asc' },
          { order: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
      }),
    ]);

    const lastPage = Math.ceil(total / limit);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        lastPage: total === 0 ? 0 : lastPage,
      },
    };
  }

  async findOne(
    eventId: string,
    mediaId: string,
    currentUserId: string,
    role: Role,
  ) {
    await this.assertEventAccessible(eventId, currentUserId, role);

    const media = await this.prisma.media.findFirst({
      where: {
        id: mediaId,
        eventId,
      },
      select: this.safeSelect(),
    });

    if (!media) {
      throw new NotFoundException('Media not found');
    }

    return media;
  }

  async update(
    eventId: string,
    mediaId: string,
    dto: UpdateMediaDto,
    currentUserId: string,
    role: Role,
  ) {
    const event = await this.assertEventAccessible(
      eventId,
      currentUserId,
      role,
    );

    const currentMedia = await this.prisma.media.findFirst({
      where: {
        id: mediaId,
        eventId,
      },
      select: {
        id: true,
        slot: true,
        type: true,
        url: true,
      },
    });

    if (!currentMedia) {
      throw new NotFoundException('Media not found');
    }

    const dataToUpdate: Prisma.MediaUpdateInput = {};

    if (dto.order !== undefined) {
      dataToUpdate.order = dto.order;
    }

    if (dto.slot !== undefined) {
      const newSlot = dto.slot.trim() || 'general';
      if (!SLOT_REGEX.test(newSlot)) {
        throw new BadRequestException(
          'slot must start with a lowercase letter and contain only lowercase alphanumeric characters and hyphens (max 50 chars)',
        );
      }

      if (newSlot !== currentMedia.slot) {
        const definition = this.resolveTemplateDefinition(event.template);
        if (definition) {
          if (newSlot !== 'general') {
            const slotDef = definition.mediaSlots.find(
              (s) => s.key === newSlot,
            );
            if (!slotDef) {
              throw new BadRequestException(
                `Slot '${newSlot}' is not declared in template definition`,
              );
            }
            if (currentMedia.type !== slotDef.mediaType) {
              throw new BadRequestException(
                `Media type '${currentMedia.type}' does not match slot '${newSlot}' type '${slotDef.mediaType}'`,
              );
            }
            if (slotDef.maxSizeBytes) {
              const stat = await this.storageService.getFileStat(
                currentMedia.url,
              );
              if (stat.size > slotDef.maxSizeBytes) {
                throw new BadRequestException(
                  `Existing file size (${stat.size} bytes) exceeds target slot maximum size of ${slotDef.maxSizeBytes} bytes`,
                );
              }
            }
            if (!slotDef.multiple) {
              const existingCount = await this.prisma.media.count({
                where: { eventId, slot: newSlot },
              });
              if (existingCount > 0) {
                throw new ConflictException(
                  `Slot '${newSlot}' already has media. Delete existing media first.`,
                );
              }
            } else if (slotDef.maxItems !== undefined) {
              const existingCount = await this.prisma.media.count({
                where: { eventId, slot: newSlot },
              });
              if (existingCount >= slotDef.maxItems) {
                throw new BadRequestException(
                  `Slot '${newSlot}' exceeds limit of ${slotDef.maxItems} items`,
                );
              }
            }
          }
        } else {
          if (newSlot !== 'general') {
            throw new BadRequestException(
              'Template does not support custom media slots',
            );
          }
        }
        dataToUpdate.slot = newSlot;
      }
    }

    try {
      const media = await this.prisma.media.update({
        where: {
          id: mediaId,
          eventId,
        },
        data: dataToUpdate,
        select: this.safeSelect(),
      });
      return media;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Media not found');
      }
      throw error;
    }
  }

  async remove(
    eventId: string,
    mediaId: string,
    currentUserId: string,
    role: Role,
  ) {
    await this.assertEventAccessible(eventId, currentUserId, role);

    const media = await this.prisma.media.findFirst({
      where: {
        id: mediaId,
        eventId,
      },
      select: { url: true },
    });

    if (!media) {
      throw new NotFoundException('Media not found');
    }

    const key = media.url;

    // 1. Delete from DB FIRST
    try {
      await this.prisma.media.delete({
        where: {
          id: mediaId,
          eventId,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Media not found');
      }
      throw error;
    }

    // 2. AFTER DB delete succeeds, delete physical file
    try {
      await this.storageService.deleteFile(key);
    } catch (error: unknown) {
      this.logger.error(
        `Failed to delete physical media file ${key} after DB deletion`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
