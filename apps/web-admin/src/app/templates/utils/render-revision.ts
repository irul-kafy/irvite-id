/**
 * Upgrade a revision-1 blocks config to explicit revision-2 values, so the author keeps
 * seeing what revision-1 rendered while the renderer switches to the fixed behaviour.
 * Pure; imports only relative modules (a Playwright test imports it directly).
 */

import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';
import type { StudioBlock } from './studio-blocks';

/** What revision 1 drew for every photoFrame on a mobile viewport (<= 480 px). */
export const LEGACY_ARCH = {
  width: 150,
  height: 200,
  borderWidthPx: 3,
  borderColor: '#C9A84C40',
  shadow: 'soft',
  bgColor: '#C9A84C14',
  flowMarginBottomPx: 32,
} as const;

type LegacyShape = Pick<CanvasElement, 'frameShape' | 'cornerRadiusPx'>;

/**
 * Revision-1 themes reshaped the hero arch via `.gt-root[data-photo-frame=...]`:
 * circle = 999px radius on the 150x200 box (clamps to a 75px pill), oval = 50%,
 * rounded = var(--gt-radius) which generic.tsx derives from layout.cornerRadius.
 */
function legacyShape(layout: TemplateConfigV1['layout']): LegacyShape {
  switch (layout?.photoFrame) {
    case 'circle':
      return { frameShape: 'rounded', cornerRadiusPx: LEGACY_ARCH.width / 2 };
    case 'oval':
      return { frameShape: 'circle' };
    case 'rounded':
      return {
        frameShape: 'rounded',
        cornerRadiusPx: layout.cornerRadius === 'sharp' ? 4 : layout.cornerRadius === 'rounded' ? 24 : 14,
      };
    default:
      return { frameShape: 'arch' };
  }
}

function upgradePhotoFrame(el: CanvasElement, shape: LegacyShape): CanvasElement {
  const next: CanvasElement = {
    ...el,
    ...shape,
    width: LEGACY_ARCH.width,
    heightPx: LEGACY_ARCH.height,
    borderWidthPx: LEGACY_ARCH.borderWidthPx,
    borderColor: LEGACY_ARCH.borderColor,
    shadow: LEGACY_ARCH.shadow,
    bgColor: LEGACY_ARCH.bgColor,
    fit: 'cover',
  };
  // Sticky photos render in the flow layer like flow ones (x ignored, old arch had margin 0 auto 2rem).
  if (el.positionMode === 'flow' || el.positionMode === 'sticky') {
    next.marginBottomPx = (el.marginBottomPx ?? 0) + LEGACY_ARCH.flowMarginBottomPx;
  } else {
    // Old arch was a fixed 150px box with margin auto: narrower elements overflowed right, not left.
    next.x = el.x + Math.max(0, Math.round((el.width - LEGACY_ARCH.width) / 2));
  }
  return next;
}

function upgradeElement(el: CanvasElement, source: 'blocks' | 'legacy', shape: LegacyShape): CanvasElement {
  const base = el.kind === 'photoFrame' ? upgradePhotoFrame(el, shape) : { ...el };
  if (source === 'blocks') {
    return { ...base, enterTrigger: 'off', animation: 'none', textEffect: 'none' };
  }
  return { ...base, enterTrigger: base.enterTrigger ?? 'off' };
}

/** Mirrors the renderer's block-layout.ts (not imported across apps). */
const ESTIMATED_ELEMENT_HEIGHT_PX = 60;
const FIXED_HEIGHT_MIN_PX = 120;
const FIXED_HEIGHT_MAX_PX = 2400;

function autoDesignHeight(elements: CanvasElement[]): number {
  let max = 0;
  for (const el of elements) {
    if (el.hidden || (el.positionMode ?? 'free') !== 'free') continue;
    max = Math.max(max, el.y + (el.heightPx ?? ESTIMATED_ELEMENT_HEIGHT_PX));
  }
  return Math.max(max, FIXED_HEIGHT_MIN_PX);
}

function upgradeBlock(block: StudioBlock, source: 'blocks' | 'legacy', shape: LegacyShape): StudioBlock {
  const elements = block.elements.map((el) => upgradeElement(el, source, shape));
  const next: StudioBlock = { ...block, elements };
  if (block.height.mode !== 'auto') return next;
  const before = autoDesignHeight(block.elements);
  const after = autoDesignHeight(elements);
  // A shorter photo would shrink the block (and its background). Pin the old height as an
  // explicit minimum; flow content can still grow it, so nothing can overflow.
  // If the block would GROW (a legacy photo without heightPx counted 60, now 200) we leave
  // it: content below it already grows the block naturally, and the photo needs the room.
  if (after < before) next.height = { mode: 'auto', minPx: Math.min(before, FIXED_HEIGHT_MAX_PX) };
  return next;
}

export function upgradeToRevision2(config: TemplateConfigV1, source: 'blocks' | 'legacy'): TemplateConfigV1 {
  if (config.renderRevision === 2) return config;
  const shape = legacyShape(config.layout);
  return {
    ...config,
    renderRevision: 2,
    blocks: config.blocks?.map((block) => upgradeBlock(block, source, shape)),
  };
}
