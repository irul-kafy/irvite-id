import type { CSSProperties } from 'react';
import type { NormalizedCanvasElement } from '../../utils/config-normalizer';

/** Shared with the legacy `data-shadow` CSS values in generic-theme.css. */
export const SHADOW_PRESETS: Record<NormalizedCanvasElement['shadow'], string> = {
  none: '',
  glow: '0 0 14px rgba(197, 163, 101, 0.55)',
  drop: '0 10px 18px rgba(0, 0, 0, 0.3)',
  float: '0 18px 28px rgba(0, 0, 0, 0.24)',
  outline: '0 0 0 2px rgba(25, 56, 44, 0.85)',
  hard: '4px 4px 0 rgba(25, 56, 44, 0.85)',
  soft: '0 8px 32px -8px rgba(26,18,8,0.12)',
};

type PhotoFrameElement = Pick<
  NormalizedCanvasElement,
  'frameShape' | 'cornerRadiusPx' | 'borderWidthPx' | 'borderColor' | 'shadow' | 'bgColor' | 'fit' | 'focalX' | 'focalY' | 'width' | 'heightPx'
>;

const DEFAULT_CORNER_RADIUS_PX = 16;

function borderRadiusFor(el: PhotoFrameElement): string | undefined {
  switch (el.frameShape) {
    case 'arch':
      return `${el.width / 2}px ${el.width / 2}px 0 0`;
    case 'circle':
      return '50%';
    case 'rounded':
      return `${el.cornerRadiusPx ?? DEFAULT_CORNER_RADIUS_PX}px`;
    default:
      return undefined;
  }
}

/** Pure mapping from the element's photo fields to CSS for the frame box and its image. */
export function photoFrameStyle(el: PhotoFrameElement): { box: CSSProperties; img: CSSProperties } {
  const box: CSSProperties = {
    width: '100%',
    height: `${el.heightPx ?? el.width}px`,
    overflow: 'hidden',
    boxSizing: 'border-box',
  };
  const radius = borderRadiusFor(el);
  if (radius) box.borderRadius = radius;
  if (el.borderWidthPx && el.borderWidthPx > 0) {
    box.border = `${el.borderWidthPx}px solid ${el.borderColor ?? 'transparent'}`;
  }
  const shadow = SHADOW_PRESETS[el.shadow];
  if (shadow) box.boxShadow = shadow;
  if (el.bgColor) box.background = el.bgColor;
  return {
    box,
    img: { width: '100%', height: '100%', display: 'block', objectFit: el.fit ?? 'cover',
      objectPosition: `${el.focalX ?? 50}% ${el.focalY ?? 50}%`,
    },
  };
}
