'use client';

import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  BLOCK_LIMITS,
  type NormalizedBlock,
  type NormalizedBlockElement,
} from '../../utils/config-normalizer';
import type { AnchorY } from '../../preview/preview-types';
import { autoDesignHeightPx, blockHeightPx, columnWidth, freeElementBox, layoutScale } from './block-layout';
import { BlockBackground, type ResolvedVideoAsset } from './BlockBackground';
import { ElementMotion } from './ElementMotion';
import './blocks.css';

/** Pixel transform reported by the studio preview (Task 7). */
export type ElementTransformPatch = {
  x?: number;
  y?: number;
  width?: number;
  heightPx?: number;
  fontSizePx?: number;
  rotation?: number;
  anchorY?: AnchorY;
  /** Photo focal point, percent 0..100. */
  focalX?: number;
  focalY?: number;
};

export interface FreeElementBoxProps {
  block: NormalizedBlock;
  element: NormalizedBlockElement;
  /** Scaled px box inside the block (from `freeElementBox`). */
  box: { left: number; top: number; width: number };
  scale: number;
  isPreview: boolean;
  isSelected: boolean;
  onSelect?: (id: string) => void;
  onTransformElement?: (blockId: string, elementId: string, patch: ElementTransformPatch) => void;
  children: React.ReactNode;
}

function elementTransform(el: NormalizedBlockElement): string | undefined {
  const parts: string[] = [];
  if (el.rotation) parts.push(`rotate(${el.rotation}deg)`);
  if (el.flipX) parts.push('scaleX(-1)');
  if (el.flipY) parts.push('scaleY(-1)');
  return parts.length ? parts.join(' ') : undefined;
}

/** Static absolutely-positioned box for a free element. Task 7 swaps in an interactive one. */
export function FreeElementBox({ element, box, scale, isPreview, isSelected, onSelect, children }: FreeElementBoxProps) {
  return (
    <div
      className={`gt-free-el${isSelected ? ' gt-free-el--selected' : ''}`}
      data-element-id={element.id}
      style={{
        position: 'absolute',
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: element.heightPx !== undefined ? `${element.heightPx * scale}px` : undefined,
        zIndex: element.zIndex,
        opacity: element.opacity,
        transform: elementTransform(element),
      }}
      onClick={
        isPreview && onSelect
          ? (e) => {
            e.stopPropagation();
            onSelect(element.id);
          }
          : undefined
      }
    >
      <div className="gt-free-el__content" style={{ width: `${element.width}px`, zoom: scale }}>
        {children}
      </div>
    </div>
  );
}

type ViewportSize = { width: number; height: number };

const DEFAULT_VIEWPORT: ViewportSize = { width: BLOCK_LIMITS.refWidth, height: BLOCK_LIMITS.refHeight };
let viewportSnapshot: ViewportSize = DEFAULT_VIEWPORT;

function readViewport(): ViewportSize {
  const { innerWidth: width, innerHeight: height } = window;
  if (viewportSnapshot.width !== width || viewportSnapshot.height !== height) {
    viewportSnapshot = { width, height };
  }
  return viewportSnapshot;
}

function subscribeViewport(onChange: () => void): () => void {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

/** Window size; 390×844 on the server and at hydration so markup is deterministic. */
export function useViewportSize(): ViewportSize {
  return useSyncExternalStore(subscribeViewport, readViewport, () => DEFAULT_VIEWPORT);
}

export interface BlocksRendererProps {
  blocks: NormalizedBlock[];
  isOpened: boolean;
  /** 2 = run Gerak animations; 1 (default) renders no motion. */
  renderRevision?: 1 | 2;
  onOpenCover(): void;
  /** `openCover` runs the cover exit transition, then `onOpenCover`. */
  renderElement(el: NormalizedBlockElement, openCover: () => void): React.ReactNode;
  /** Widget elements (`kind: 'widget'`); receives the element so widgets can read their settings. */
  renderWidget(el: NormalizedBlockElement): React.ReactNode | null;
  resolveImageAsset(order: number): string | undefined;
  /** Template `video` asset by order (video block backgrounds). */
  resolveVideoAsset?(order: number): ResolvedVideoAsset | undefined;
  /** Template `videoPoster` image by order. */
  resolveVideoPoster?(order: number): string | undefined;
  fallbackCoverImage?: string;
  themeBackground: string;
  isPreview: boolean;
  selectedLayerId: string | null;
  selectedBlockId: string | null;
  scrollToBlockId: string | null;
  coverTransition?: 'slide-up' | 'fade-zoom' | 'split-curtain';
  onSelectBlock?(id: string): void;
  onSelectLayer?(id: string): void;
  onTransformElement?(blockId: string, elementId: string, patch: ElementTransformPatch): void;
  /** Override for free elements (Task 7 interactive box). Defaults to `FreeElementBox`. */
  renderFreeElement?(props: FreeElementBoxProps): React.ReactNode;
}

interface BlockViewProps extends BlocksRendererProps {
  block: NormalizedBlock;
  viewport: ViewportSize;
  eagerBackground: boolean;
  hasCover: boolean;
  openCover: () => void;
}

function BlockView({
  block,
  viewport,
  eagerBackground,
  hasCover,
  openCover,
  renderElement,
  isOpened,
  renderRevision = 1,
  resolveImageAsset,
  resolveVideoAsset,
  resolveVideoPoster,
  fallbackCoverImage,
  isPreview,
  selectedLayerId,
  selectedBlockId,
  onSelectBlock,
  onSelectLayer,
  onTransformElement,
  renderFreeElement,
}: BlockViewProps) {
  const colWidth = columnWidth(viewport.width);
  const scale = layoutScale(colWidth);
  const heightPx = blockHeightPx(block, {
    columnWidthPx: colWidth,
    viewportHeightPx: viewport.height,
    flowHeightPx: 0,
  });
  const designHeightPx =
    block.height.mode === 'screen'
      ? BLOCK_LIMITS.refHeight
      : block.height.mode === 'fixed'
        ? (block.height.px ?? BLOCK_LIMITS.fixedHeightMin)
        : autoDesignHeightPx(block);
  const exact = block.height.mode !== 'auto';

  const flow: React.ReactNode[] = [];
  const free: React.ReactNode[] = [];
  for (const el of block.elements) {
    if (el.hidden) continue;
    const rawContent = renderElement(el, openCover);
    if (rawContent === null || rawContent === undefined || rawContent === false) continue;
    const content = (
      <ElementMotion
        el={el}
        revision={renderRevision}
        isOpened={isOpened || !hasCover}
        isCoverBlock={block.kind === 'cover'}
        isPreview={isPreview}
      >
        {rawContent}
      </ElementMotion>
    );
    const isSelected = Boolean(isPreview && selectedLayerId === el.id);

    if (el.positionMode === 'free') {
      const props: FreeElementBoxProps = {
        block,
        element: el,
        box: freeElementBox(el, { scale, blockHeightPx: heightPx, designHeightPx }),
        scale,
        isPreview,
        isSelected,
        onSelect: onSelectLayer,
        onTransformElement,
        children: content,
      };
      free.push(
        <React.Fragment key={el.id}>
          {renderFreeElement ? renderFreeElement(props) : <FreeElementBox {...props} />}
        </React.Fragment>,
      );
      continue;
    }

    const isWidget = el.kind === 'widget';
    flow.push(
      <div
        key={el.id}
        className={`gt-flow-el${isSelected ? ' gt-free-el--selected' : ''}`}
        data-element-id={el.id}
        style={{
          alignSelf: isWidget ? 'stretch' : el.textAlign === 'left' ? 'flex-start' : el.textAlign === 'right' ? 'flex-end' : 'center',
          marginTop: `${el.marginTopPx * scale}px`,
          marginBottom: `${el.marginBottomPx * scale}px`,
          position: el.positionMode === 'sticky' ? 'sticky' : undefined,
          top: el.positionMode === 'sticky' ? `${el.stickyTopPx ?? 0}px` : undefined,
          zIndex: el.zIndex,
          opacity: el.opacity,
        }}
        onClick={
          isPreview && onSelectLayer
            ? (e) => {
              e.stopPropagation();
              onSelectLayer(el.id);
            }
            : undefined
        }
      >
        {isWidget ? content : <div style={{ width: `${el.width}px`, zoom: scale }}>{content}</div>}
      </div>,
    );
  }

  const classes = ['gt-block', `gt-block--${block.kind}`];
  if (exact) classes.push('gt-block--exact');
  if (block.hidden) classes.push('gt-block--hidden');
  if (isPreview && selectedBlockId === block.id) classes.push('gt-block--selected');

  return (
    <section
      data-block-id={block.id}
      id={`blk-${block.id}`}
      className={classes.join(' ')}
      style={exact ? { height: `${heightPx}px` } : { minHeight: `${heightPx}px` }}
      onClick={isPreview && onSelectBlock ? () => onSelectBlock(block.id) : undefined}
    >
      <BlockBackground
        background={block.background}
        resolveImageAsset={resolveImageAsset}
        resolveVideoAsset={resolveVideoAsset}
        resolveVideoPoster={resolveVideoPoster}
        eager={eagerBackground}
        fallbackImage={block.kind === 'cover' ? fallbackCoverImage : undefined}
      />
      {block.hidden && isPreview && <span className="gt-block__hidden-label">Disembunyikan</span>}
      {flow.length > 0 && <div className="gt-block__flow">{flow}</div>}
      {free.length > 0 && <div className="gt-block__free">{free}</div>}
    </section>
  );
}

const LEGACY_COVER_BACKDROP = 'linear-gradient(160deg, #1a1208 0%, #2d1e08 40%, #3d2a10 70%, #1a1208 100%)';

export function BlocksRenderer(props: BlocksRendererProps) {
  const { blocks, isOpened, onOpenCover, themeBackground, isPreview, scrollToBlockId, coverTransition = 'slide-up' } = props;
  const viewport = useViewportSize();
  const [exiting, setExiting] = useState(false);

  const openCover = useCallback(() => {
    setExiting(true);
    setTimeout(() => {
      onOpenCover();
      setExiting(false);
    }, 680);
  }, [onOpenCover]);

  useEffect(() => {
    if (!scrollToBlockId) return;
    const timer = setTimeout(() => {
      document.getElementById(`blk-${scrollToBlockId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => clearTimeout(timer);
  }, [scrollToBlockId]);

  const visible = blocks.filter((b) => isPreview || !b.hidden);
  const cover = visible[0]?.kind === 'cover' ? visible[0] : undefined;
  const rest = cover ? visible.slice(1) : visible;
  const eagerBlockId = rest[0]?.id;

  // A cover with no fill and no template image would show the ivory theme color
  // under light cover text; use the legacy dark backdrop instead (cover only).
  const coverNeedsDarkBackdrop = (cover?.background?.type ?? 'none') === 'none' && !props.fallbackCoverImage;
  const coverBackdrop = coverNeedsDarkBackdrop ? LEGACY_COVER_BACKDROP : themeBackground;

  return (
    <>
      {cover && !isOpened && (
        <div
          className={`gt-cover gt-blocks-cover gt-cover--tx-${coverTransition}${exiting ? ' gt-cover--exiting' : ''}`}
          style={{ background: coverBackdrop }}
          role="dialog"
          aria-label="Undangan Digital"
          aria-modal="true"
        >
          <div className="gt-blocks-column" style={{ maxWidth: `${BLOCK_LIMITS.desktopColumnMax}px` }}>
            <BlockView {...props} block={cover} viewport={viewport} eagerBackground hasCover={Boolean(cover)} openCover={openCover} />
          </div>
        </div>
      )}
      <main
        className="gt-blocks-column"
        style={{ maxWidth: `${BLOCK_LIMITS.desktopColumnMax}px`, backgroundColor: themeBackground }}
      >
        {rest.map((block) => (
          <BlockView
            key={block.id}
            {...props}
            block={block}
            viewport={viewport}
            eagerBackground={block.id === eagerBlockId}
            hasCover={Boolean(cover)}
            openCover={openCover}
          />
        ))}
      </main>
    </>
  );
}
