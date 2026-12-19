import { BadRequestException } from '@nestjs/common';
import {
  CanvasElementDto,
  ElementInteractionDto,
  INTERACTION_ACTIONS,
  TemplateConfigDto,
  SectionIdEnum,
} from '../dto/template-config.dto';
import { isKnownOrnamentLibraryKey } from './ornament-library-keys';

export const BLOCK_LIMITS = {
  maxBlocks: 16,
  maxElementsPerBlock: 40,
  maxElementsTotal: 240,
  maxConfigBytesBlocks: 262144,
  fixedHeightMin: 120,
  fixedHeightMax: 2400,
} as const;

const LEGACY_MAX_BYTES = 65536;

function validateLegacyCanvasElements(config: TemplateConfigDto): void {
  for (const el of config.canvasElements ?? []) {
    if (el.interaction !== undefined) {
      throw new BadRequestException(
        `Canvas element ${el.id} cannot use interaction`,
      );
    }
    if (el.libraryKey !== undefined) {
      throw new BadRequestException(
        `Canvas element ${el.id} cannot use a library ornament`,
      );
    }
    if (
      el.x < -20 ||
      el.x > 120 ||
      el.y < -20 ||
      el.y > 120 ||
      el.width < 5 ||
      el.width > 100 ||
      el.opacity < 0.1
    ) {
      throw new BadRequestException(
        `Canvas element ${el.id} is outside the allowed percent ranges`,
      );
    }
  }
}

function validateInteraction(
  el: CanvasElementDto,
  interaction: ElementInteractionDto,
): void {
  if (el.kind === 'widget') {
    throw new BadRequestException(
      `Element ${el.id} is a widget and cannot use interaction`,
    );
  }
  if (
    interaction === null ||
    typeof interaction !== 'object' ||
    !(INTERACTION_ACTIONS as readonly string[]).includes(interaction.action)
  ) {
    throw new BadRequestException(
      `Element ${el.id} has an unknown interaction action`,
    );
  }
  const { action } = interaction;
  switch (action) {
    case 'openLink': {
      if (!isSafeHttpsUrl(interaction.url)) {
        throw new BadRequestException(
          `Element ${el.id} openLink needs a valid https url`,
        );
      }
      break;
    }
    case 'copyText': {
      if (
        typeof interaction.text !== 'string' ||
        interaction.text.length < 1 ||
        interaction.text.length > 500
      ) {
        throw new BadRequestException(
          `Element ${el.id} copyText needs text of 1 to 500 characters`,
        );
      }
      break;
    }
    case 'jumpToBlock': {
      if (
        typeof interaction.blockId !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(interaction.blockId)
      ) {
        throw new BadRequestException(
          `Element ${el.id} jumpToBlock needs a valid blockId`,
        );
      }
      break;
    }
    case 'whatsapp': {
      if (
        typeof interaction.phone !== 'string' ||
        !/^[0-9+()\-\s]{6,25}$/.test(interaction.phone)
      ) {
        throw new BadRequestException(
          `Element ${el.id} whatsapp needs a valid phone`,
        );
      }
      break;
    }
    case 'zoomPhoto': {
      if (el.kind !== 'photoFrame') {
        throw new BadRequestException(
          `Element ${el.id} can use zoomPhoto only on a photoFrame`,
        );
      }
      break;
    }
    default:
      break;
  }
}

function isSafeHttpsUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) {
    return false;
  }
  if (/\s/.test(value) || !value.startsWith('https://')) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function validateBlocks(config: TemplateConfigDto): void {
  const blocks = config.blocks;
  if (!Array.isArray(blocks)) {
    throw new BadRequestException('Blocks must be an array');
  }
  if (blocks.length > BLOCK_LIMITS.maxBlocks) {
    throw new BadRequestException(
      `Maximum ${BLOCK_LIMITS.maxBlocks} blocks allowed`,
    );
  }
  const coverCount = blocks.filter((b) => b.kind === 'cover').length;
  if (coverCount !== 1 || blocks[0]?.kind !== 'cover') {
    throw new BadRequestException(
      'Exactly one cover block is required and it must be first',
    );
  }
  let total = 0;
  const widgetCounts = new Map<string, number>();
  for (const block of blocks) {
    if (block.elements.length > BLOCK_LIMITS.maxElementsPerBlock) {
      throw new BadRequestException(
        `Maximum ${BLOCK_LIMITS.maxElementsPerBlock} elements per block allowed`,
      );
    }
    total += block.elements.length;
    for (const el of block.elements) {
      if (
        el.groupId !== undefined &&
        (typeof el.groupId !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,80}$/.test(el.groupId))
      ) {
        throw new BadRequestException(
          `Element ${el.id} has an invalid groupId`,
        );
      }
      if (el.interaction !== undefined) {
        validateInteraction(el, el.interaction);
      }
      if (el.libraryKey !== undefined) {
        if (el.kind !== 'ornament') {
          throw new BadRequestException(
            `Element ${el.id} can use libraryKey only as an ornament`,
          );
        }
        if (
          typeof el.libraryKey !== 'string' ||
          !isKnownOrnamentLibraryKey(el.libraryKey)
        ) {
          throw new BadRequestException(
            `Element ${el.id} has an unknown libraryKey`,
          );
        }
      }
      if (el.kind === 'widget' && el.widgetKey) {
        // The renderer normalizes legacy rsvpQr to rsvp: count them as one widget.
        const key = el.widgetKey === 'rsvpQr' ? 'rsvp' : el.widgetKey;
        widgetCounts.set(key, (widgetCounts.get(key) ?? 0) + 1);
      }
    }
    if (block.height.mode === 'fixed') {
      const px = block.height.px;
      if (
        typeof px !== 'number' ||
        px < BLOCK_LIMITS.fixedHeightMin ||
        px > BLOCK_LIMITS.fixedHeightMax
      ) {
        throw new BadRequestException(
          `Fixed block height must be between ${BLOCK_LIMITS.fixedHeightMin} and ${BLOCK_LIMITS.fixedHeightMax} px`,
        );
      }
    }
  }
  if (total > BLOCK_LIMITS.maxElementsTotal) {
    throw new BadRequestException(
      `Maximum ${BLOCK_LIMITS.maxElementsTotal} elements allowed`,
    );
  }
  for (const [key, count] of widgetCounts) {
    if (count > 1) {
      throw new BadRequestException(`Widget ${key} can be used only once`);
    }
  }
}

export function validateTemplateConfig(config: TemplateConfigDto): void {
  const isBlocks = config.layoutMode === 'blocks';

  // 1. Serialize and check size (64KB legacy, 256KB for blocks)
  const serialized = JSON.stringify(config);
  const maxBytes = isBlocks ? BLOCK_LIMITS.maxConfigBytesBlocks : LEGACY_MAX_BYTES;
  if (Buffer.byteLength(serialized, 'utf8') > maxBytes) {
    throw new BadRequestException(
      `Template configuration exceeds ${maxBytes / 1024}KB limit`,
    );
  }

  // 2. Validate sections array
  const { sections } = config;

  if (!sections || !Array.isArray(sections)) {
    throw new BadRequestException('Sections must be an array');
  }

  if (sections.length > 9) {
    throw new BadRequestException('Maximum 9 sections allowed');
  }

  const sectionIds = new Set<string>();
  const sectionOrders = new Set<number>();
  let hasEventDetails = false;
  let isEventDetailsEnabled = false;

  for (const section of sections) {
    // Check duplicates
    if (sectionIds.has(section.id)) {
      throw new BadRequestException(
        `Duplicate section ID found: ${section.id}`,
      );
    }
    sectionIds.add(section.id);

    if (sectionOrders.has(section.order)) {
      throw new BadRequestException(
        `Duplicate section order found: ${section.order}`,
      );
    }
    sectionOrders.add(section.order);

    // Check eventDetails invariant
    if (section.id === SectionIdEnum.eventDetails) {
      hasEventDetails = true;
      isEventDetailsEnabled = section.enabled;
    }
  }

  if (!hasEventDetails) {
    throw new BadRequestException('The eventDetails section must be present');
  }

  if (!isEventDetailsEnabled) {
    throw new BadRequestException('The eventDetails section must be enabled');
  }

  if (isBlocks) {
    validateBlocks(config);
  } else {
    validateLegacyCanvasElements(config);
  }
}
