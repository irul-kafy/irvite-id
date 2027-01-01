import { BadRequestException } from '@nestjs/common';
import {
  CanvasElementDto,
  ElementInteractionDto,
  INTERACTION_ACTIONS,
  NAV_ICON_KEYS,
  TemplateConfigDto,
  SectionIdEnum,
} from '../dto/template-config.dto';
import { isKnownOrnamentLibraryKey } from './ornament-library-keys';
import { validateScenes } from './validate-scene';

/** Interaction id references (blockId, popupBlockId, targetIds): same cap as element/block ids (64). */
const INTERACTION_ID_REF = /^[a-zA-Z0-9_-]{1,64}$/;

export const BLOCK_LIMITS = {
  maxBlocks: 16,
  maxPopupBlocks: 5,
  maxToggleTargets: 10,
  maxElementsPerBlock: 40,
  maxElementsTotal: 240,
  maxConfigBytesBlocks: 262144,
  fixedHeightMin: 120,
  fixedHeightMax: 2400,
  maxMusicToggles: 3,
  maxNavMenus: 1,
  maxNavItems: 8,
  musicToggleWidthMin: 24,
  musicToggleWidthMax: 96,
  navLabelMax: 24,
} as const;

const LEGACY_MAX_BYTES = 65536;

/** Fase E1: text-only style fields (revision 2 blocks, kind 'text'). */
export const TEXT_STYLE_FIELDS = [
  'letterSpacingPx',
  'lineHeight',
  'textTransform',
  'textDecoration',
  'textShadowColor',
  'textShadowX',
  'textShadowY',
  'textShadowBlur',
] as const;

function validateLegacyCanvasElements(config: TemplateConfigDto): void {
  for (const el of config.canvasElements ?? []) {
    if (el.kind === 'musicToggle' || el.kind === 'navMenu') {
      throw new BadRequestException(
        `Canvas element ${el.id} cannot be a ${el.kind}`,
      );
    }
    if (el.interaction !== undefined) {
      throw new BadRequestException(
        `Canvas element ${el.id} cannot use interaction`,
      );
    }
    if (el.widgetStyle !== undefined) {
      throw new BadRequestException(
        `Canvas element ${el.id} cannot use widgetStyle`,
      );
    }
    if (el.scene !== undefined) {
      throw new BadRequestException(
        `Canvas element ${el.id} cannot use scene`,
      );
    }
    if (el.libraryKey !== undefined) {
      throw new BadRequestException(
        `Canvas element ${el.id} cannot use a library ornament`,
      );
    }
    if (el.startHidden !== undefined) {
      throw new BadRequestException(
        `Canvas element ${el.id} cannot use startHidden`,
      );
    }
    for (const field of TEXT_STYLE_FIELDS) {
      if (el[field] !== undefined) {
        throw new BadRequestException(
          `Canvas element ${el.id} cannot use ${field}`,
        );
      }
    }
    if (
      el.fontSizePx !== undefined &&
      (el.fontSizePx < 10 || el.fontSizePx > 72)
    ) {
      throw new BadRequestException(
        `Canvas element ${el.id} font size must be 10â€“72 px`,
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

const PRESS_STYLES = ['none', 'shrink', 'brighten', 'shadow'];
const PRESS_EFFECTS = ['none', 'shake', 'pulse', 'spin', 'bounce'];
const MUSIC_MODES: string[] = ['play', 'pause', 'toggle'];

/** Absent or empty means "still being filled in": savable, the runtime no-ops it. */
const isBlank = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

function validateInteraction(
  el: CanvasElementDto,
  interaction: ElementInteractionDto,
  renderRevision: number | undefined,
): void {
  if (
    el.kind === 'widget' ||
    el.kind === 'video' ||
    el.kind === 'musicToggle' ||
    el.kind === 'navMenu'
  ) {
    throw new BadRequestException(
      `Element ${el.id} is a ${el.kind} and cannot use interaction`,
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
  if (
    interaction.press !== undefined &&
    !PRESS_STYLES.includes(interaction.press)
  ) {
    throw new BadRequestException(
      `Element ${el.id} has an invalid interaction press`,
    );
  }
  if (
    interaction.pressEffect !== undefined &&
    !PRESS_EFFECTS.includes(interaction.pressEffect)
  ) {
    throw new BadRequestException(
      `Element ${el.id} has an invalid interaction pressEffect`,
    );
  }
  const limits: Array<[string, unknown, number]> = [
    ['message', interaction.message, 500],
    ['query', interaction.query, 200],
    ['text', interaction.text, 500],
  ];
  for (const [name, value, max] of limits) {
    if (
      value !== undefined &&
      (typeof value !== 'string' || value.length > max)
    ) {
      throw new BadRequestException(
        `Element ${el.id} interaction ${name} must be a string of at most ${max} characters`,
      );
    }
  }
  if (interaction.url !== undefined && typeof interaction.url !== 'string') {
    throw new BadRequestException(
      `Element ${el.id} interaction url must be a string`,
    );
  }
  if (!isBlank(interaction.url) && !isSafeHttpsUrl(interaction.url)) {
    throw new BadRequestException(
      `Element ${el.id} interaction needs a valid https url`,
    );
  }
  if (
    !isBlank(interaction.blockId) &&
    (typeof interaction.blockId !== 'string' ||
      !INTERACTION_ID_REF.test(interaction.blockId))
  ) {
    throw new BadRequestException(
      `Element ${el.id} interaction has an invalid blockId`,
    );
  }
  if (
    !isBlank(interaction.phone) &&
    (typeof interaction.phone !== 'string' ||
      !/^[0-9+()\-\s]{6,25}$/.test(interaction.phone))
  ) {
    throw new BadRequestException(
      `Element ${el.id} interaction has an invalid phone`,
    );
  }
  if (
    !isBlank(interaction.popupBlockId) &&
    (typeof interaction.popupBlockId !== 'string' ||
      !INTERACTION_ID_REF.test(interaction.popupBlockId))
  ) {
    throw new BadRequestException(
      `Element ${el.id} interaction has an invalid popupBlockId`,
    );
  }
  if (interaction.targetIds !== undefined) {
    const ids: unknown = interaction.targetIds;
    if (!Array.isArray(ids) || ids.length > BLOCK_LIMITS.maxToggleTargets) {
      throw new BadRequestException(
        `Element ${el.id} interaction targetIds must be a list of at most ${BLOCK_LIMITS.maxToggleTargets} ids`,
      );
    }
    for (const id of ids as unknown[]) {
      if (typeof id !== 'string' || !INTERACTION_ID_REF.test(id)) {
        throw new BadRequestException(
          `Element ${el.id} interaction has an invalid target id`,
        );
      }
    }
  }
  if (interaction.action === 'zoomPhoto' && el.kind !== 'photoFrame') {
    throw new BadRequestException(
      `Element ${el.id} can use zoomPhoto only on a photoFrame`,
    );
  }
  if (interaction.action === 'music') {
    if (renderRevision !== 2) {
      throw new BadRequestException(
        `Element ${el.id} can use the music action only on revision 2`,
      );
    }
    if (!MUSIC_MODES.includes(interaction.musicMode as string)) {
      throw new BadRequestException(
        `Element ${el.id} interaction music needs a musicMode`,
      );
    }
  }
}

/** Fase D3: musicToggle and navMenu rules that need no sibling context. */
function validateNavMusicElement(
  config: TemplateConfigDto,
  blockKind: string,
  el: CanvasElementDto,
): void {
  if (el.kind !== 'musicToggle' && el.kind !== 'navMenu') {
    return;
  }
  if (config.renderRevision !== 2) {
    throw new BadRequestException(
      `Element ${el.id} can use ${el.kind} only on revision 2`,
    );
  }
  if (blockKind === 'popup') {
    throw new BadRequestException(
      `Element ${el.id} cannot be inside a popup block`,
    );
  }
  if (el.kind === 'navMenu' && blockKind === 'cover') {
    throw new BadRequestException(
      `Element ${el.id} cannot be inside the cover`,
    );
  }
  if (el.kind === 'musicToggle') {
    if (
      typeof el.width !== 'number' ||
      el.width < BLOCK_LIMITS.musicToggleWidthMin ||
      el.width > BLOCK_LIMITS.musicToggleWidthMax
    ) {
      throw new BadRequestException(
        `Element ${el.id} width must be between ${BLOCK_LIMITS.musicToggleWidthMin} and ${BLOCK_LIMITS.musicToggleWidthMax} px`,
      );
    }
    return;
  }
  // navMenu: an absent or empty list is unfinished work; a present item must be complete.
  if (el.navItems === undefined) {
    return;
  }
  const items: unknown = el.navItems;
  if (!Array.isArray(items) || items.length > BLOCK_LIMITS.maxNavItems) {
    throw new BadRequestException(
      `Element ${el.id} navItems must be a list of at most ${BLOCK_LIMITS.maxNavItems} items`,
    );
  }
  for (const item of items as unknown[]) {
    const entry = item as Record<string, unknown> | null;
    if (
      entry === null ||
      typeof entry !== 'object' ||
      typeof entry.blockId !== 'string' ||
      !INTERACTION_ID_REF.test(entry.blockId) ||
      typeof entry.label !== 'string' ||
      entry.label.trim().length < 1 ||
      entry.label.length > BLOCK_LIMITS.navLabelMax ||
      (entry.icon !== undefined &&
        !(NAV_ICON_KEYS as readonly unknown[]).includes(entry.icon))
    ) {
      throw new BadRequestException(
        `Element ${el.id} has an invalid navItems entry`,
      );
    }
  }
}

function isSafeHttpsUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) {
    return false;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f]/.test(value) || !value.startsWith('https://')) {
    return false;
  }
  // The raw authority must not start with a delimiter (https:///x, https://@x).
  if (/^https:\/\/[/?#\\@]/.test(value)) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.length > 0 &&
      parsed.username === '' &&
      parsed.password === ''
    );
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
  const popups = blocks.filter((b) => b.kind === 'popup');
  if (popups.length > BLOCK_LIMITS.maxPopupBlocks) {
    throw new BadRequestException(
      `Maximum ${BLOCK_LIMITS.maxPopupBlocks} popup blocks allowed`,
    );
  }
  if (popups.some((b) => b.hidden === true)) {
    throw new BadRequestException('A popup block cannot be hidden');
  }
  let total = 0;
  let musicToggleCount = 0;
  let navMenuCount = 0;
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
      if (el.startHidden !== undefined && typeof el.startHidden !== 'boolean') {
        throw new BadRequestException(
          `Element ${el.id} startHidden must be a boolean`,
        );
      }
      if (config.renderRevision !== 2) {
        for (const field of TEXT_STYLE_FIELDS) {
          if (el[field] !== undefined) {
            throw new BadRequestException(
              `Element ${el.id} can use ${field} only on revision 2`,
            );
          }
        }
        if (
          el.fontSizePx !== undefined &&
          (el.fontSizePx < 10 || el.fontSizePx > 72)
        ) {
          throw new BadRequestException(
            `Element ${el.id} font size must be 10–72 px on revision 1`,
          );
        }
      }
      if (el.kind !== 'text') {
        for (const field of TEXT_STYLE_FIELDS) {
          if (el[field] !== undefined) {
            throw new BadRequestException(
              `Element ${el.id} can use ${field} only as text`,
            );
          }
        }
      }
      if (el.widgetStyle !== undefined) {
        if (config.renderRevision !== 2) {
          throw new BadRequestException(
            `Element ${el.id} can use widgetStyle only on revision 2`,
          );
        }
        if (
          el.kind !== 'widget' ||
          !el.widgetKey ||
          el.widgetKey === 'gallery'
        ) {
          throw new BadRequestException(
            `Element ${el.id} can use widgetStyle only as a widget other than gallery`,
          );
        }
        if (
          el.widgetStyle === null ||
          typeof el.widgetStyle !== 'object' ||
          Array.isArray(el.widgetStyle)
        ) {
          throw new BadRequestException(
            `Element ${el.id} has an invalid widgetStyle`,
          );
        }
      }
      validateNavMusicElement(config, block.kind, el);
      if (el.kind === 'musicToggle') {
        musicToggleCount += 1;
      } else if (el.kind === 'navMenu') {
        navMenuCount += 1;
      }
      if (el.interaction !== undefined) {
        validateInteraction(el, el.interaction, config.renderRevision);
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
  if (musicToggleCount > BLOCK_LIMITS.maxMusicToggles) {
    throw new BadRequestException(
      `Maximum ${BLOCK_LIMITS.maxMusicToggles} music toggles allowed`,
    );
  }
  if (navMenuCount > BLOCK_LIMITS.maxNavMenus) {
    throw new BadRequestException('Only one navMenu is allowed');
  }
  validateScenes(config);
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

  // Revision 2 blocks may drop Detail Acara; revision 1 and legacy keep it required.
  const eventDetailsOptional = isBlocks && config.renderRevision === 2;

  if (!eventDetailsOptional) {
    if (!hasEventDetails) {
      throw new BadRequestException('The eventDetails section must be present');
    }

    if (!isEventDetailsEnabled) {
      throw new BadRequestException('The eventDetails section must be enabled');
    }
  }

  if (config.music !== undefined) {
    if (!isBlocks || config.renderRevision !== 2) {
      throw new BadRequestException('music can be used only on revision 2');
    }
    if (config.music === null || typeof config.music !== 'object') {
      throw new BadRequestException('music must be an object');
    }
  }

  if (isBlocks) {
    validateBlocks(config);
  } else {
    validateLegacyCanvasElements(config);
  }
}
