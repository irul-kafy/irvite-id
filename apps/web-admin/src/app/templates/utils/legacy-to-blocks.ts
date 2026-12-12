/**
 * Legacy GENERIC config → blocks converter. Pure and side-effect free.
 */

import {
  BLOCK_KIND_LABELS,
  BLOCK_LIMITS,
  anchorFromDropY,
  createBlock,
  newId,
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

export function legacyConfigToBlocks(config: TemplateConfigV1): TemplateConfigV1 {
  if (isBlocksConfig(config)) return config;

  const source =
    Array.isArray(config.canvasElements) && config.canvasElements.length > 0
      ? config.canvasElements
      : createDefaultCanvasElements(config);

  const cover = createBlock('cover');
  cover.background = { type: 'none' };
  cover.elements = source.filter((e) => e.scope === 'cover').map(convertCoverElement);
  if (cover.elements.length === 0) {
    cover.elements = createDefaultCanvasElements(config)
      .filter((e) => e.scope === 'cover')
      .map(convertCoverElement);
  }
  const pageElements = source.filter((e) => e.scope === 'page').map(convertPageElement);

  const blocks: StudioBlock[] = [cover];
  const ordered = [...config.sections]
    .filter((s) => SECTION_KIND[s.id] && (s.enabled || s.id === 'eventDetails'))
    .sort((a, b) => a.order - b.order);

  let tail = false;
  const pushTail = () => {
    if (tail) return;
    tail = true;
    blocks.push(fillBlock('gift', config, []), fillBlock('wishes', config, []));
  };
  for (const section of ordered) {
    const kind = SECTION_KIND[section.id];
    if (kind === 'closing') pushTail();
    blocks.push(fillBlock(kind, config, kind === 'custom' ? pageElements : []));
  }
  pushTail();

  return { ...config, layoutMode: 'blocks', blocks };
}
