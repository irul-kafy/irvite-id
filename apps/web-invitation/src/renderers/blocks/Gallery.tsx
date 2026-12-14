'use client';

import React from 'react';
import type { GalleryLayout } from '../../preview/preview-types';
import {
  effectiveAspect,
  gallerySettings,
  placeholderCount,
  type EffectiveGalleryAspect,
  type GalleryElementFields,
  type GalleryPhoto,
} from './gallery-model';

export interface GalleryProps {
  element: GalleryElementFields;
  photos: GalleryPhoto[];
  /** No photos in the studio preview: show `placeholderCount` empty cells. */
  isPlaceholder: boolean;
  /** Studio editing: taps select the element, so cells never open a photo. */
  editing: boolean;
  onOpenPhoto(index: number): void;
}

type GridLayout = Extract<GalleryLayout, 'grid2' | 'grid3' | 'masonry'>;

/** Slide layouts render as grid2 until the slide renderer lands. */
const gridLayoutFor = (layout: GalleryLayout): GridLayout =>
  layout === 'grid3' || layout === 'masonry' ? layout : 'grid2';

const aspectCss = (aspect: EffectiveGalleryAspect): string =>
  aspect === 'original' ? 'auto' : aspect.replace(':', ' / ');

function PlaceholderArt() {
  return (
    <svg viewBox="0 0 80 60" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
      <rect width="80" height="60" fill="currentColor" opacity="0.06" />
      <circle cx="30" cy="24" r="8" fill="currentColor" opacity="0.15" />
      <path d="M4 52 L24 30 L40 46 L56 34 L76 52 Z" fill="currentColor" opacity="0.12" />
    </svg>
  );
}

export function Gallery({ element, photos, isPlaceholder, editing, onOpenPhoto }: GalleryProps) {
  const settings = gallerySettings(element);
  const layout = gridLayoutFor(settings.layout);
  const aspect = effectiveAspect(layout, settings.aspect);
  const style = {
    ['--gt-gallery-gap' as string]: `${settings.gapPx}px`,
    ['--gt-gallery-radius' as string]: `${settings.radiusPx}px`,
    ['--gt-gallery-aspect' as string]: aspectCss(aspect),
  } as React.CSSProperties;

  return (
    <div className={`gt-gallery__grid gt-gallery__grid--${layout}`} style={style}>
      {isPlaceholder
        ? Array.from({ length: placeholderCount(settings.layout) }, (_, i) => (
            <div key={i} className="gt-gallery__cell gt-gallery__cell--placeholder" aria-hidden="true">
              <PlaceholderArt />
            </div>
          ))
        : photos.map((photo, i) => (
            <button
              key={`${i}-${photo.src}`}
              type="button"
              className="gt-gallery__cell"
              onClick={() => {
                if (!editing) onOpenPhoto(i);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="gt-gallery__img" src={photo.src} alt={photo.alt} loading="lazy" decoding="async" />
            </button>
          ))}
    </div>
  );
}
