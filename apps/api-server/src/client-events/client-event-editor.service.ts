import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'database';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import type { ClientSession } from '../client-auth/client-session.guard';
import { PrismaService } from '../database/prisma.service';
import {
  copyTemplateDesignToEvent,
  DESIGN_COPY_TX_OPTIONS,
  lockTemplateRow,
  removeEventDesign,
} from '../event-designs/event-design-copy';
import { contentTemplateOf } from '../event-designs/own-design';
import { deleteUnreferencedFiles } from '../event-designs/shared-files';
import {
  DEFAULT_TIME_ZONE,
  EVENT_TEXT_LENGTH,
  firstCeremony,
  parseEventDate,
} from '../events/event-schedule';
import { EventsService } from '../events/events.service';
import { stripUnsafeTextChars } from '../events/unsafe-text';
import { MediaStorageService } from '../media/media-storage.service';
import { unusedMediaOf } from '../media/platform-slots';
import {
  resolveTemplateDefinition,
  validateEventContent,
  type TemplateDefinition,
} from '../templates/definitions';
import { recordClientActivity } from './client-activity';
import {
  CONTENT_GROUPS,
  explainContentError,
  groupOfField,
  type ContentGroup,
} from './content-groups';
import { convertContent, isUsableLink } from './convert-content';
import type { SaveContentGroupDto } from './dto/edit-client-event.dto';
import {
  assertWritable,
  lockOwnedEvent,
  type Content,
  type OwnedEvent,
} from '../events/owned-event';

type Tx = Prisma.TransactionClient;

const DAY_MS = 86_400_000;
/** How long an invitation without a written active period stays open after its date. */
const DEFAULT_ACTIVE_DAYS = 30;
const DRAFT_TAG = /\s*\((?:Draf Klien|PENGAJUAN KLIEN)\s*#[A-Za-z0-9-]+\)\s*$/i;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set([
  'admin',
  'akun',
  'api',
  'bantuan',
  'baru',
  'demo',
  'draft',
  'irvite',
  'irvite-id',
  'kelola',
  'login',
  'masuk',
  'media',
  'pratinjau',
  'studio',
  'templates',
  'undangan',
  'undangan-saya',
]);

const activated = (message: string) =>
  new ConflictException({ statusCode: 409, code: 'ACTIVATED', message });

@Injectable()
export class ClientEventEditorService {
  private readonly logger = new Logger(ClientEventEditorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLogs: ActivityLogsService,
    private readonly events: EventsService,
    private readonly storage: MediaStorageService,
  ) {}

  /** Replaces one group of the content; the others stay as they are in the database. */
  async saveContent(
    client: ClientSession,
    eventId: string,
    groupName: string,
    dto: SaveContentGroupDto,
  ): Promise<void> {
    const group = CONTENT_GROUPS.find((known) => known === groupName);
    if (!group) throw new NotFoundException('Bagian ini tidak ada.');

    await this.prisma.$transaction(async (tx) => {
      const event = await lockOwnedEvent(tx, eventId, client.id);
      assertWritable(event);
      const definition = await this.definitionOf(tx, event);
      if (!definition) {
        throw new ConflictException({
          statusCode: 409,
          code: 'NO_TEMPLATE',
          message: 'Pilih desain undangan dulu di menu Tampilan.',
        });
      }
      const content = mergeGroup(event.content, dto.values, group, definition);
      await tx.event.update({
        where: { id: event.id },
        data: {
          content: content as Prisma.InputJsonObject,
          ...(group === 'mempelai' && titleFor(event, content)),
          ...(group === 'acara' && scheduleFor(event, content, dto)),
        },
      });
    });
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_EVENT_CONTENT',
      { group },
    );
  }

  async changeSlug(
    client: ClientSession,
    eventId: string,
    wanted: string,
  ): Promise<{ slug: string }> {
    const slug = wanted.trim().toLowerCase();
    if (slug.length < 3 || slug.length > 50 || !SLUG.test(slug)) {
      throw new BadRequestException(
        'Nama link memakai huruf kecil, angka, dan tanda hubung, 3 sampai 50 karakter.',
      );
    }
    if (RESERVED_SLUGS.has(slug)) {
      throw new BadRequestException('Nama link ini tidak bisa dipakai.');
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        const event = await lockOwnedEvent(tx, eventId, client.id);
        assertWritable(event);
        if (event.isActivated) {
          throw activated(
            'Undangan sudah aktif, jadi nama link tidak bisa diganti: tamu mungkin sudah menerimanya.',
          );
        }
        await tx.event.update({ where: { id: event.id }, data: { slug } });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          statusCode: 409,
          code: 'SLUG_TAKEN',
          message: 'Nama link ini sudah dipakai undangan lain.',
        });
      }
      throw error;
    }
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_EVENT_SLUG',
      { slug },
    );
    return { slug };
  }

  /** What changing to this design would leave behind; changes nothing. */
  async previewTemplateChange(
    client: ClientSession,
    eventId: string,
    target: string | { themeCode?: string; templateId?: string },
  ) {
    const { change } = await this.prisma.$transaction((tx) =>
      this.planTemplateChange(tx, client, eventId, target),
    );
    return change;
  }

  async changeTemplate(
    client: ClientSession,
    eventId: string,
    target: string | { themeCode?: string; templateId?: string },
  ): Promise<void> {
    let designFiles: string[] = [];
    const changed = await this.prisma.$transaction(async (tx) => {
      const { event, template, content, change } =
        await this.planTemplateChange(tx, client, eventId, target);
      if (template.renderer === 'GENERIC') {
        await lockTemplateRow(tx, template.id);
      }
      const nextVersionId = await this.events.latestPublishedVersionId(
        template.id,
      );
      await tx.event.update({
        where: { id: event.id },
        data: {
          templateId: template.id,
          templateVersionId: nextVersionId,
          content: content as Prisma.InputJsonObject,
        },
      });
      if (change.removesDesign) {
        designFiles = await removeEventDesign(tx, event.id);
      }
      if (template.renderer === 'GENERIC') {
        await copyTemplateDesignToEvent(tx, {
          eventId: event.id,
          templateId: template.id,
          templateVersionId: nextVersionId,
          createdBy: client.id,
        });
      }
      return {
        themeCode: template.themeCode,
        ...(template.renderer === 'GENERIC' ? { templateId: template.id } : {}),
      };
    }, DESIGN_COPY_TX_OPTIONS);
    if (designFiles.length > 0) {
      await deleteUnreferencedFiles(
        this.prisma,
        this.storage,
        designFiles,
        this.logger,
      );
    }
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_EVENT_TEMPLATE',
      changed,
    );
  }

  private async planTemplateChange(
    tx: Tx,
    client: ClientSession,
    eventId: string,
    target: string | { themeCode?: string; templateId?: string },
  ) {
    const event = await lockOwnedEvent(tx, eventId, client.id);
    assertWritable(event);
    if (event.isActivated) {
      throw activated(
        'Undangan sudah aktif, jadi desainnya tidak bisa diganti. Hubungi admin kalau perlu.',
      );
    }
    const templateId =
      typeof target === 'string' ? undefined : target.templateId?.trim();
    const themeCode =
      typeof target === 'string' ? target : (target.themeCode ?? '');
    const template = templateId
      ? await tx.template.findFirst({
          where: {
            id: templateId,
            renderer: 'GENERIC',
            status: 'AVAILABLE',
          },
          select: { id: true, themeCode: true, renderer: true },
        })
      : await tx.template.findFirst({
          where: {
            themeCode: themeCode.trim().toUpperCase().replace(/-/g, '_'),
            status: 'AVAILABLE',
          },
          select: { id: true, themeCode: true, renderer: true },
        });
    const definition =
      template && (templateId || template.renderer !== 'GENERIC')
        ? resolveTemplateDefinition(template)
        : undefined;
    if (!template || !definition) {
      throw new BadRequestException('Desain ini sedang tidak tersedia.');
    }

    const current = await this.templateOf(tx, event);
    const { content, lost } = convertContent(
      event.content,
      resolveTemplateDefinition(current),
      definition,
    );
    const media = await tx.media.findMany({
      where: { eventId: event.id },
      select: { id: true, slot: true },
      orderBy: [{ slot: 'asc' }, { order: 'asc' }, { createdAt: 'asc' }],
    });
    return {
      event,
      template,
      content,
      change: {
        lostFields: lost,
        unusedPhotos: unusedMediaOf(media, definition).length,
        removesDesign: current?.renderer === 'GENERIC',
      },
    };
  }

  private async templateOf(tx: Tx, event: OwnedEvent) {
    const template = event.templateId
      ? await tx.template.findUnique({
          where: { id: event.templateId },
          select: { themeCode: true, renderer: true },
        })
      : null;
    return contentTemplateOf(tx, { id: event.id, template });
  }

  private async definitionOf(tx: Tx, event: OwnedEvent) {
    return resolveTemplateDefinition(await this.templateOf(tx, event));
  }
}

/** Names and account details also end up in admin print views: no markup in them. */
const SINGLE_LINE_FIELDS = new Set([
  'partnerOneName',
  'partnerTwoName',
  'partnerOneFullName',
  'partnerTwoFullName',
  'giftAccounts',
]);

function cleanValue(key: string, value: unknown): unknown {
  if (!SINGLE_LINE_FIELDS.has(key)) return value;
  if (typeof value === 'string') return stripUnsafeTextChars(value);
  if (!Array.isArray(value)) return value;
  return value.map((item: unknown) =>
    item && typeof item === 'object'
      ? Object.fromEntries(
          Object.entries(item).map(([name, text]) => [
            name,
            typeof text === 'string' ? stripUnsafeTextChars(text) : text,
          ]),
        )
      : item,
  );
}

function mergeGroup(
  current: Content,
  values: Content,
  group: ContentGroup,
  definition: TemplateDefinition,
): Content {
  const fields = definition.contentFields.filter(
    (field) => groupOfField(field.key) === group,
  );
  const allowed = new Set(fields.map((field) => field.key));
  if (Object.keys(values).some((key) => !allowed.has(key))) {
    throw new BadRequestException(
      'Isian ini tidak dikenal desain yang dipakai. Muat ulang halaman, lalu coba lagi.',
    );
  }

  const known = new Set(definition.contentFields.map((field) => field.key));
  const next: Content = {};
  const internal: Content = {};
  for (const [key, value] of Object.entries(current)) {
    if (!known.has(key)) internal[key] = value;
    else if (!allowed.has(key)) next[key] = value;
  }
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== '') next[key] = cleanValue(key, value);
  }
  if (known.has('timeZone')) next.timeZone ??= DEFAULT_TIME_ZONE;
  if (group !== 'mempelai' && !(next.partnerOneName && next.partnerTwoName)) {
    throw new BadRequestException(
      'Isi nama kedua mempelai dulu di bagian Mempelai.',
    );
  }

  for (const field of fields) {
    const items = Array.isArray(next[field.key])
      ? (next[field.key] as Content[])
      : [];
    items.forEach((item, index) => {
      for (const child of field.fields ?? []) {
        const value = item?.[child.key];
        if (
          typeof value === 'string' &&
          value.trim() &&
          !isUsableLink(child, value)
        ) {
          const policy =
            child.urlPolicy === 'google-maps' ? 'Google Maps ' : '';
          throw new BadRequestException(
            explainContentError(
              `Field ${field.key}[${index}].${child.key} must be a valid ${policy}HTTPS URL`,
              definition,
              group,
            ),
          );
        }
      }
    });
  }
  let validated: Content | null;
  try {
    validated = validateEventContent(next, {
      themeCode: definition.themeCode,
      renderer: definition.themeCode,
    });
  } catch (error) {
    if (!(error instanceof BadRequestException)) throw error;
    throw new BadRequestException(
      explainContentError(error.message, definition, group),
    );
  }
  delete internal._schemaVersion;
  return { ...validated, ...internal };
}

/** A title made from the names follows them; one somebody chose stays. */
function titleFor(event: OwnedEvent, content: Content): { title?: string } {
  const automatic = (from: Content) =>
    `Pernikahan ${String(from.partnerOneName)} & ${String(from.partnerTwoName)}`;
  const tag = event.title.match(DRAFT_TAG)?.[0] ?? '';
  const title = event.title.slice(0, event.title.length - tag.length);
  return title === automatic(event.content) && title !== automatic(content)
    ? { title: automatic(content) + tag }
    : {};
}

function scheduleFor(
  event: OwnedEvent,
  content: Content,
  dto: SaveContentGroupDto,
): Prisma.EventUpdateInput {
  const ceremony = firstCeremony(content);
  const eventDate =
    ceremony?.eventDate ??
    (dto.eventDate ? parseEventDate(dto.eventDate) : undefined);
  const locationDetails = ceremony
    ? ceremony.locationDetails
    : dto.locationDetails?.trim().slice(0, EVENT_TEXT_LENGTH);
  const changes: Prisma.EventUpdateInput = {
    ...(locationDetails !== undefined && {
      locationDetails: locationDetails || null,
    }),
  };
  if (!eventDate || eventDate.getTime() === event.eventDate.getTime()) {
    return changes;
  }
  changes.eventDate = eventDate;
  if (!event.isActivated) return changes;

  const activeUntil =
    event.activeUntil ??
    new Date(event.eventDate.getTime() + DEFAULT_ACTIVE_DAYS * DAY_MS);
  if (eventDate > activeUntil) {
    const until = activeUntil.toLocaleDateString('id-ID', {
      dateStyle: 'long',
      timeZone: DEFAULT_TIME_ZONE,
    });
    throw new ConflictException({
      statusCode: 409,
      code: 'DATE_BEYOND_ACTIVE',
      message: `Tanggal ini melewati masa aktif undangan (sampai ${until}). Hubungi admin untuk memperpanjang.`,
    });
  }
  // Without this, moving the date would also move the end of the active period.
  if (!event.activeUntil) changes.activeUntil = activeUntil;
  return changes;
}
