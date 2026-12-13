'use client';

import React, { createContext, useContext } from 'react';
import type { NormalizedCanvasElement } from '../../utils/config-normalizer';
import { photoFrameStyle } from './photo-frame-style';

export type FocalOverride = { focalX: number; focalY: number };

/** Preview-only: lets the crop-mode box feed a live focal point to the PhotoFrame nested in it. */
export const FocalOverrideContext = createContext<FocalOverride | null>(null);

/** Render revision 2 photo: fills the element box with its own shape, border, shadow and fit. */
export function PhotoFrame({
  src,
  element,
  primaryColor,
  focalOverride,
}: {
  src?: string;
  element: NormalizedCanvasElement;
  primaryColor: string;
  /** Live focal point while panning in the studio preview; the public page never passes it. */
  focalOverride?: FocalOverride;
}) {
  const contextOverride = useContext(FocalOverrideContext);
  const override = focalOverride ?? contextOverride;
  const { box, img } = photoFrameStyle(override ? { ...element, ...override } : element);
  return (
    <div style={box} data-photo-frame="" aria-hidden="true">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" draggable={false} style={img} />
      ) : (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ width: 64, height: 64, opacity: 0.18 }}>
            <path
              d="M32 8C32 8 14 20 14 36C14 45.941 22.059 54 32 54C41.941 54 50 45.941 50 36C50 20 32 8 32 8Z"
              fill={primaryColor}
              fillOpacity="0.6"
            />
            <path
              d="M24 30C24 30 26 36 32 38C38 40 40 34 40 34"
              stroke="white"
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
              opacity="0.6"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
