/**
 * Legacy GENERIC config → blocks converter. Pure and side-effect free.
 */

import {
  BLOCK_KIND_LABELS,
  BLOCK_LIMITS,
  anchorFromDropY,
  createBlock,
  newId,
  type BlockBackground,
  type StudioBlock,
  type StudioBlockKind,
} from './studio-blocks';
import {
  createDefaultCanvasElements,
  type CanvasElement,
  type CanvasWidgetKey,
  type TemplateConfigV1,
} from './template-studio-model';

export function isBlocksConfig(config: TemplateConfigV1): boolean {
  return config.layoutMode === 'blocks';
}

const SECTION_KIND: Record<string, StudioBlockKind> = {
  hero: 'custom',
  greeting: 'greeting',
  eventDetails: 'eventDetails',
  countdown: 'countdown',
  gallery: 'gallery',
  location: 'location',
  rsvp: 'rsvp',
  guestQr: 'guestQr',
  closing: 'closing',
};

const WIDGET_BY_KIND: Partial<Record<StudioBlockKind, CanvasWidgetKey>> = {
  eventDetails: 'eventDetails',
  countdown: 'countdown',
  gallery: 'gallery',
  location: 'map',
  rsvp: 'rsvp',
  guestQr: 'guestQr',
  gift: 'gift',
  wishes: 'wishes',
};

function flowBase(
  kind: CanvasElement['kind'],
  label: string,
): Pick<CanvasElement, 'id' | 'kind' | 'label' | 'scope' | 'positionMode' | 'x' | 'y' | 'width' | 'zIndex' | 'opacity'> {
  return {
    id: newId('el'),
    kind,
    label,
    scope: 'page',
    positionMode: 'flow',
    x: 0,
    y: 0,
    width: BLOCK_LIMITS.refWidth,
    zIndex: 1,
    opacity: 1,
  };
}

function widgetElement(widgetKey: CanvasWidgetKey, label: string): CanvasElement {
  return { ...flowBase('widget', label), widgetKey };
}

// Legacy x/y are CENTER points in percent; blocks mode uses the TOP-LEFT corner in px.
function convertCoverElement(el: CanvasElement): CanvasElement {
  const widthPx = Math.round((el.width * BLOCK_LIMITS.refWidth) / 100);
  const centerY = (el.y * BLOCK_LIMITS.refHeight) / 100;
  return {
    ...el,
    positionMode: 'free',
    x: Math.round((el.x * BLOCK_LIMITS.refWidth) / 100 - widthPx / 2),
    y: Math.round(centerY - (el.heightPx ?? 60) / 2),
    width: widthPx,
    anchorY: anchorFromDropY(centerY, BLOCK_LIMITS.refHeight),
  };
}

function convertPageElement(el: CanvasElement): CanvasElement {
  return { ...el, positionMode: 'flow', x: 0, y: 0, width: BLOCK_LIMITS.refWidth };
}

function fillBlock(
  kind: StudioBlockKind,
  config: TemplateConfigV1,
  pageElements: CanvasElement[],
): StudioBlock {
  const block = createBlock(kind);
  const { primaryColor, textColor } = config.theme;
  const title = (label: string, text: string): CanvasElement => ({
    ...flowBase('text', label),
    text,
    bindingKey: 'none',
    fontFamily: 'heading',
    fontSizePx: 26,
    fontWeight: 'bold',
    textAlign: 'center',
    color: primaryColor,
  });
  const body = (label: string, bindingKey: CanvasElement['bindingKey'], heading = false): CanvasElement => ({
    ...flowBase('text', label),
    bindingKey,
    fontFamily: heading ? 'heading' : 'body',
    fontSizePx: heading ? 28 : 14,
    textAlign: 'center',
    color: heading ? primaryColor : textColor,
  });

  switch (kind) {
    case 'custom':
      block.label = 'Pembuka';
      block.elements = pageElements;
      break;
    case 'greeting':
      block.elements = [
        title('Judul Salam', BLOCK_KIND_LABELS.greeting),
        body('Teks Pengantar', 'introText'),
        { ...flowBase('photoFrame', 'Bingkai Foto'), frameShape: 'arch', shadow: 'drop' },
      ];
      break;
    case 'closing':
      block.elements = [
        body('Teks Penutup', 'closingText'),
        body('Nama Mempelai', 'coupleTitle', true),
      ];
      break;
    default: {
      const widgetKey = WIDGET_BY_KIND[kind];
      if (widgetKey) block.elements = [widgetElement(widgetKey, BLOCK_KIND_LABELS[kind])];
    }
  }
  return block;
}

// The legacy cover always sits on a dark backdrop (.gt-cover gradient), or on the
// template background image under a scrim. Blocks gradients have two stops, so the
// 4-stop legacy gradient is approximated by its darkest and lightest stops.
function legacyCoverBackground(config: TemplateConfigV1): BlockBackground {
  const mediaType = config.backgroundMedia?.type;
  // Absent backgroundMedia: the legacy cover still shows the template background asset if any.
  if (mediaType === 'image' || mediaType === undefined) {
    // 'none' lets the renderer draw the template background asset (fallbackCoverImage)
    // under the overlay; block backgrounds cannot reference that asset by order.
    const tone = config.layout?.bgOverlayTone === 'light' ? '#ffffff' : '#0a0f16';
    const opacity = config.layout?.bgOverlayOpacity ?? 0.35;
    return { type: 'none', overlay: { direction: 'even', color: tone, opacity, reach: 100 } };
  }
  // Video has no block equivalent in Tahap 1: fall back to the dark gradient.
  return { type: 'gradient', color: '#1a1208', gradient: { from: '#1a1208', to: '#3d2a10', angle: 160 } };
}

export function legacyConfigToBlocks(config: TemplateConfigV1): TemplateConfigV1 {
  if (isBlocksConfig(config)) return config;

  const source =
    Array.isArray(config.canvasElements) && config.canvasElements.length > 0
      ? config.canvasElements
      : createDefaultCanvasElements(config);

  let coverSource = source.filter((e) => e.scope === 'cover');
  if (coverSource.length === 0) {
    coverSource = createDefaultCanvasElements(config).filter((e) => e.scope === 'cover');
  }
  const pageSource = source.filter((e) => e.scope === 'page');

  // Section blocks first (de-duplicated by id, first wins), so widget keys
  // already owned by a block are known before filtering canvas elements.
  const seen = new Set<string>();
  const ordered = [...config.sections]
    .sort((a, b) => a.order - b.order)
    .filter((s) => SECTION_KIND[s.id] && (s.enabled || s.id === 'eventDetails'))
    .filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));

  const usedWidgets = new Set<CanvasWidgetKey>();
  const collect = (block: StudioBlock) => {
    for (const e of block.elements) if (e.widgetKey) usedWidgets.add(e.widgetKey);
    return block;
  };

  let tail = false;
  const sectionBlocks: StudioBlock[] = [];
  const pushTail = () => {
    if (tail) return;
    tail = true;
    sectionBlocks.push(collect(fillBlock('gift', config, [])), collect(fillBlock('wishes', config, [])));
  };
  let heroBlock: StudioBlock | undefined;
  for (const section of ordered) {
    const kind = SECTION_KIND[section.id];
    if (kind === 'closing') pushTail();
    const block = collect(fillBlock(kind, config, []));
    if (kind === 'custom') heroBlock = block;
    sectionBlocks.push(block);
  }
  pushTail();

  // Drop widget elements whose key is already used, then clamp counts.
  const dedupeWidgets = (els: CanvasElement[]): CanvasElement[] =>
    els.filter((e) => {
      if (e.kind !== 'widget' || !e.widgetKey) return true;
      if (usedWidgets.has(e.widgetKey)) return false;
      usedWidgets.add(e.widgetKey);
      return true;
    });

  const cover = createBlock('cover');
  cover.background = legacyCoverBackground(config);
  cover.elements = dedupeWidgets(coverSource.map(convertCoverElement)).slice(
    0,
    BLOCK_LIMITS.maxElementsPerBlock,
  );

  // The legacy renderer shows page-scope canvas elements only inside the hero
  // section, so with hero disabled/missing they are invisible today; keep dropping them.
  if (heroBlock) {
    heroBlock.elements = dedupeWidgets(pageSource.map(convertPageElement)).slice(
      0,
      BLOCK_LIMITS.maxElementsPerBlock,
    );
  }

  const blocks = [cover, ...sectionBlocks];
  let budget = BLOCK_LIMITS.maxElementsTotal;
  for (const block of blocks) {
    if (block.elements.length > budget) block.elements = block.elements.slice(0, budget);
    budget -= block.elements.length;
  }

  return { ...config, layoutMode: 'blocks', blocks };
}
