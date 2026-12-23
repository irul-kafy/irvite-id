import {
  BLOCK_LIMITS,
  type NormalizedBlock,
  type NormalizedBlockElement,
} from '../../utils/config-normalizer';
import { isFixedLayerElement } from './nav-model';

/** Height assumed for a free element that has no explicit heightPx. */
const ESTIMATED_ELEMENT_HEIGHT_PX = 60;

export function columnWidth(viewportWidth: number): number {
  return Math.min(viewportWidth, BLOCK_LIMITS.desktopColumnMax);
}

/** Margin (px) the popup card keeps from each screen edge; matches `.gt-popup__card` in blocks.css. */
export const POPUP_EDGE_MARGIN_PX = 12;

/**
 * Viewport a popup block lays out in: the card width (screen minus both margins, at most the
 * desktop column), so free elements scale to the card instead of overflowing it.
 */
export function popupViewport(viewport: { width: number; height: number }): { width: number; height: number } {
  const width = Math.min(viewport.width - POPUP_EDGE_MARGIN_PX * 2, BLOCK_LIMITS.desktopColumnMax);
  return { width: Math.max(1, width), height: viewport.height };
}

export function layoutScale(columnWidthPx: number): number {
  return columnWidthPx / BLOCK_LIMITS.refWidth;
}

/** Lowest edge (design px) of visible free elements; 0 when there are none. */
function maxFreeBottom(block: NormalizedBlock): number {
  let max = 0;
  for (const el of block.elements) {
    if (el.hidden || el.positionMode !== 'free' || isFixedLayerElement(el)) continue;
    max = Math.max(max, el.y + (el.heightPx ?? ESTIMATED_ELEMENT_HEIGHT_PX));
  }
  return max;
}

/** Design height (unscaled px) used to anchor free elements of an `auto` block. */
export function autoDesignHeightPx(block: NormalizedBlock): number {
  return Math.max(maxFreeBottom(block), block.height.minPx ?? BLOCK_LIMITS.fixedHeightMin);
}

export function blockHeightPx(
  block: NormalizedBlock,
  opts: { columnWidthPx: number; viewportHeightPx: number; flowHeightPx: number },
): number {
  const scale = layoutScale(opts.columnWidthPx);
  switch (block.height.mode) {
    case 'screen':
      return opts.viewportHeightPx;
    case 'fixed':
      return (block.height.px ?? BLOCK_LIMITS.fixedHeightMin) * scale;
    default:
      return Math.max(
        opts.flowHeightPx,
        maxFreeBottom(block) * scale,
        (block.height.minPx ?? BLOCK_LIMITS.fixedHeightMin) * scale,
      );
  }
}

export function freeElementBox(
  el: NormalizedBlockElement,
  opts: { scale: number; blockHeightPx: number; designHeightPx: number },
): { left: number; top: number; width: number } {
  const { scale, blockHeightPx: h, designHeightPx: design } = opts;
  let top: number;
  if (el.anchorY === 'bottom') top = h - (design - el.y) * scale;
  else if (el.anchorY === 'center') top = h / 2 + (el.y - design / 2) * scale;
  else top = el.y * scale;
  return { left: el.x * scale, top, width: el.width * scale };
}
