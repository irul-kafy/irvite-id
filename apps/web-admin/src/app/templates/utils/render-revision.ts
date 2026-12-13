/**
 * Upgrade a revision-1 blocks config to explicit revision-2 values, so the author keeps
 * seeing what revision-1 rendered while the renderer switches to the fixed behaviour.
 * Pure; imports only relative modules (a Playwright test imports it directly).
 */

import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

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

function upgradePhotoFrame(el: CanvasElement): CanvasElement {
  const next: CanvasElement = {
    ...el,
    frameShape: 'arch',
    width: LEGACY_ARCH.width,
    heightPx: LEGACY_ARCH.height,
    borderWidthPx: LEGACY_ARCH.borderWidthPx,
    borderColor: LEGACY_ARCH.borderColor,
    shadow: LEGACY_ARCH.shadow,
    bgColor: LEGACY_ARCH.bgColor,
    fit: 'cover',
  };
  if (el.positionMode === 'flow') {
    next.marginBottomPx = (el.marginBottomPx ?? 0) + LEGACY_ARCH.flowMarginBottomPx;
  } else {
    next.x = el.x + Math.round((el.width - LEGACY_ARCH.width) / 2);
  }
  return next;
}

function upgradeElement(el: CanvasElement, source: 'blocks' | 'legacy'): CanvasElement {
  const base = el.kind === 'photoFrame' ? upgradePhotoFrame(el) : { ...el };
  if (source === 'blocks') {
    return { ...base, enterTrigger: 'off', animation: 'none', textEffect: 'none' };
  }
  return { ...base, enterTrigger: base.enterTrigger ?? 'off' };
}

export function upgradeToRevision2(config: TemplateConfigV1, source: 'blocks' | 'legacy'): TemplateConfigV1 {
  if (config.renderRevision === 2) return config;
  return {
    ...config,
    renderRevision: 2,
    blocks: config.blocks?.map((block) => ({
      ...block,
      elements: block.elements.map((el) => upgradeElement(el, source)),
    })),
  };
}
