import { Prisma } from 'database';
import { parseDesignAssets } from './event-design-copy';
import { OWN_DESIGN_TEMPLATE } from './own-design';

export interface PublicTemplate {
  themeCode: string;
  config: unknown;
  assets?: Array<{
    slot: string;
    mimeType: string;
    order: number;
    src: string;
  }>;
}

interface EventWithTemplate {
  id: string;
  templateVersionId?: string | null;
  templateVersion?: { config: unknown } | null;
  template: {
    themeCode: string;
    renderer?: string | null;
    config: unknown;
    assets?: Array<{
      id: string;
      slot: string;
      mimeType: string;
      order: number;
    }>;
  } | null;
}

/** The design the event shares with its template: how every event worked before design copies. */
function templateDesign(
  event: EventWithTemplate,
  template: NonNullable<EventWithTemplate['template']>,
): PublicTemplate {
  return {
    themeCode: template.themeCode,
    config:
      event.templateVersionId !== null && event.templateVersionId !== undefined
        ? (event.templateVersion?.config ?? null)
        : template.config,
    ...(template.assets?.length
      ? {
          assets: template.assets.map((asset) => ({
            slot: asset.slot,
            mimeType: asset.mimeType,
            order: asset.order,
            src: `/templates/assets/${asset.id}/file`,
          })),
        }
      : {}),
  };
}

async function findEventDesign(
  prisma: Pick<Prisma.TransactionClient, 'eventDesignVersion'>,
  logger: { warn(message: string): void },
  eventId: string,
  status: 'PUBLISHED' | 'DRAFT',
) {
  try {
    return await prisma.eventDesignVersion.findFirst({
      where: { eventId, status },
      orderBy: { versionNo: 'desc' },
      select: {
        config: true,
        assets: true,
        event: {
          select: { designAssets: { select: { id: true, mimeType: true } } },
        },
      },
    });
  } catch (error) {
    // The code can go live moments before the migration: keep invitations open.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2021'
    ) {
      logger.warn('Event design tables are missing; using the template design');
      return null;
    }
    throw error;
  }
}

/** The `template` part of a guest page: the event's own design, else the template's. */
export async function resolvePublicTemplate(
  prisma: Pick<Prisma.TransactionClient, 'eventDesignVersion'>,
  logger: { warn(message: string): void },
  event: EventWithTemplate,
  options: { includeDraft?: boolean } = {},
): Promise<PublicTemplate | null> {
  const { template } = event;
  if (template && template.renderer !== 'GENERIC') {
    return templateDesign(event, template);
  }
  let design = await findEventDesign(prisma, logger, event.id, 'PUBLISHED');
  let isDraft = false;
  if (!design && options.includeDraft) {
    design = await findEventDesign(prisma, logger, event.id, 'DRAFT');
    isDraft = design !== null;
  }
  if (!design) return template ? templateDesign(event, template) : null;

  const mimeTypes = new Map(
    design.event.designAssets.map((asset) => [asset.id, asset.mimeType]),
  );
  const assets = parseDesignAssets(design.assets)
    .flatMap(({ slot, order, assetId }) => {
      const mimeType = mimeTypes.get(assetId);
      return mimeType
        ? [
            {
              slot,
              mimeType,
              order,
              src: isDraft
                ? `/client/events/${event.id}/design/assets/${assetId}/file`
                : `/events/public/design-assets/${assetId}/file`,
            },
          ]
        : [];
    })
    .sort((a, b) => a.slot.localeCompare(b.slot) || a.order - b.order);
  return {
    themeCode: (template ?? OWN_DESIGN_TEMPLATE).themeCode,
    config: design.config,
    ...(assets.length > 0 ? { assets } : {}),
  };
}
