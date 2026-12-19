import React from 'react';
import type { BlockBackground as BlockBackgroundConfig, BlockOverlay } from '../../preview/preview-types';
import { LazyVideo } from './LazyVideo';

/** A resolved template `video` asset. */
export type ResolvedVideoAsset = { src: string; mimeType?: string };

function hexToRgba(hex: string, opacity: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

export function overlayBackground(overlay: BlockOverlay): string | undefined {
  const tint = hexToRgba(overlay.color, overlay.opacity);
  const linear = (dir: string) => `linear-gradient(${dir}, ${tint} 0%, transparent ${overlay.reach}%)`;
  switch (overlay.direction) {
    case 'bottom':
      return linear('to top');
    case 'top':
      return linear('to bottom');
    case 'left':
      return linear('to right');
    case 'right':
      return linear('to left');
    case 'edges':
      return `radial-gradient(ellipse at center, transparent ${100 - overlay.reach}%, ${tint} 100%)`;
    case 'even':
      return tint;
    default:
      return undefined;
  }
}

/** Bottom layer of a block: color / gradient / photo / video, plus an optional overlay. */
export function BlockBackground({
  background,
  resolveImageAsset,
  resolveVideoAsset,
  resolveVideoPoster,
  eager = false,
  fallbackImage,
}: {
  background?: BlockBackgroundConfig;
  resolveImageAsset: (order: number) => string | undefined;
  resolveVideoAsset?: (order: number) => ResolvedVideoAsset | undefined;
  resolveVideoPoster?: (order: number) => string | undefined;
  eager?: boolean;
  /** Shown when the background type is 'none' (cover uses the legacy background asset). */
  fallbackImage?: string;
}) {
  const type = background?.type ?? 'none';
  let fill: React.ReactNode = null;
  let color: string | undefined;

  if (type === 'color') {
    color = background?.color;
  } else if (type === 'gradient' && background?.gradient) {
    const { angle, from, to } = background.gradient;
    fill = <div className="gt-block__bg-fill" style={{ background: `linear-gradient(${angle}deg, ${from}, ${to})` }} />;
  } else if (type === 'image') {
    const src =
      background?.imageAssetOrder !== undefined ? resolveImageAsset(background.imageAssetOrder) : undefined;
    if (!src) {
      // Missing asset: fall back to the block color if one is set, else nothing.
      color = background?.color;
    } else if (background?.fit === 'repeat') {
      fill = (
        <div
          className="gt-block__bg-fill"
          style={{ backgroundImage: `url(${src})`, backgroundRepeat: 'repeat' }}
        />
      );
    } else {
      fill = (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="gt-block__bg-img"
          src={src}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          style={{ objectFit: background?.fit === 'contain' ? 'contain' : 'cover' }}
        />
      );
    }
  } else if (type === 'video') {
    const order = background?.videoAssetOrder;
    const video = order !== undefined ? resolveVideoAsset?.(order) : undefined;
    // The block color sits under the poster; with no resolvable video it is all there is.
    color = background?.color;
    if (video && order !== undefined) {
      fill = (
        <LazyVideo
          className="gt-block__bg-video"
          src={video.src}
          mimeType={video.mimeType}
          poster={resolveVideoPoster?.(order)}
          mode="background"
          fit="cover"
        />
      );
    } else if (order !== undefined && resolveVideoPoster?.(order)) {
      // Video missing but its poster is there: the poster is the fallback image.
      fill = (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="gt-block__bg-img" src={resolveVideoPoster(order)} alt="" loading="lazy" style={{ objectFit: 'cover' }} />
      );
    }
  } else if (type === 'none' && fallbackImage) {
    fill = (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="gt-block__bg-img" src={fallbackImage} alt="" loading="eager" style={{ objectFit: 'cover' }} />
    );
  }

  const overlay = background?.overlay ? overlayBackground(background.overlay) : undefined;
  if (!fill && !color && !overlay) return null;

  return (
    <div className="gt-block__bg" aria-hidden="true" style={color ? { backgroundColor: color } : undefined}>
      {fill}
      {overlay && <div className="gt-block__bg-overlay" style={{ background: overlay }} />}
    </div>
  );
}
