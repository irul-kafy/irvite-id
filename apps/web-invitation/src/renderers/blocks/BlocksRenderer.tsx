'use client';

import React, { useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  BLOCK_LIMITS,
  type CoverTransitionId,
  type NormalizedBlock,
  type NormalizedBlockElement,
} from '../../utils/config-normalizer';
import type { AnchorY } from '../../preview/preview-types';
import { autoDesignHeightPx, blockHeightPx, columnWidth, freeElementBox, layoutScale, popupViewport } from './block-layout';
import { BlockBackground, type ResolvedVideoAsset } from './BlockBackground';
import { ElementMotion } from './ElementMotion';
import { InteractiveElement } from './InteractiveElement';
import { frameSize, PageFrameContext } from './page-frame';
import { PopupSheet } from './PopupSheet';
import { interactionLabel, runCoverOpen } from './interaction-handlers';
import { coverHasOpener } from './cover-opener';
import type { NormalizedInteraction } from '../../utils/config-normalizer';
import { rotatedBounds, type SnapGuide } from './snap-math';
import { elementHeightPx, measureElementHeights } from './group-drag';
import { FixedLayer, type DockedToggle } from './FixedLayer';
import { SceneDoor, SceneLayer, SceneStage } from './SceneStage';
import { needsTiltPermission, requestTiltPermission, sceneLengthPx } from './scene-motion';
import { NAV_BAR_HEIGHT_PX, isFixedLayerElement, resolveNavMenu, type NavTheme } from './nav-model';
import './blocks.css';
import './nav-music.css';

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
  /** Inline canvas text edit (double-click / double-tap). */
  text?: string;
};

export interface SelectLayerOptions {
  shiftKey?: boolean;
  memberOnly?: boolean;
}

/** Live offset of the elements a multi/group drag is moving (design px). */
export interface MultiDragDelta {
  dx: number;
  dy: number;
  /** Ids actually being moved; locked or hidden selected elements are not in it. */
  ids: readonly string[];
}

/** True when two snap-guide lists describe the exact same lines (avoids block re-renders while dragging). */
export function snapGuidesEqual(a: readonly SnapGuide[], b: readonly SnapGuide[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const g1 = a[i]!;
    const g2 = b[i]!;
    if (
      g1.axis !== g2.axis ||
      g1.pos !== g2.pos ||
      g1.start !== g2.start ||
      g1.end !== g2.end
    ) {
      return false;
    }
  }
  return true;
}

/** Followers of a multi/group drag get the live delta; everything else stays put. */
export function multiDragDeltaFor(delta: MultiDragDelta | null, elementId: string): MultiDragDelta | null {
  return delta && delta.ids.includes(elementId) ? delta : null;
}

export interface ElementTransformEntry {
  elementId: string;
  patch: ElementTransformPatch;
}

export interface FreeElementBoxProps {
  block: NormalizedBlock;
  element: NormalizedBlockElement;
  /** Scaled px box inside the block (from `freeElementBox`). */
  box: { left: number; top: number; width: number };
  scale: number;
  isPreview: boolean;
  isSelected: boolean;
  selectedIds: readonly string[];
  layoutLocked: boolean;
  multiDragDelta?: MultiDragDelta | null;
  /** Revision 2: hidden at runtime (`startHidden` / `toggleElements`); the box keeps `hidden` + `aria-hidden`. */
  runtimeHidden?: boolean;
  /** Studio outside Coba: a `startHidden` element stays visible and carries the "Awal tersembunyi" badge. */
  startHiddenBadge?: boolean;
  /** Render revision: sets the text font size range of the corner resize. */
  revision?: 1 | 2;
  onSelect?: (id: string, opts?: SelectLayerOptions) => void;
  onGuidesChange?: (guides: SnapGuide[]) => void;
  onMultiDragDelta?: (delta: MultiDragDelta | null) => void;
  onTransformElement?: (blockId: string, elementId: string, patch: ElementTransformPatch) => void;
  onTransformElements?: (blockId: string, transforms: ElementTransformEntry[]) => void;
  children: React.ReactNode;
}

function elementTransform(el: NormalizedBlockElement): string | undefined {
  const parts: string[] = [];
  if (el.rotation) parts.push(`rotate(${el.rotation}deg)`);
  if (el.flipX) parts.push('scaleX(-1)');
  if (el.flipY) parts.push('scaleY(-1)');
  return parts.length ? parts.join(' ') : undefined;
}

/** Studio-only badge on a `startHidden` element (Fase D2). */
export function StartHiddenBadge() {
  return <span className="gt-start-hidden-badge">Awal tersembunyi</span>;
}

/** Static absolutely-positioned box for a free element. Task 7 swaps in an interactive one. */
export function FreeElementBox({ element, box, scale, isPreview, isSelected, runtimeHidden = false, startHiddenBadge = false, onSelect, children }: FreeElementBoxProps) {
  return (
    <div
      className={`gt-free-el${isSelected ? ' gt-free-el--selected' : ''}`}
      data-element-id={element.id}
      hidden={runtimeHidden || undefined}
      aria-hidden={runtimeHidden || undefined}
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
            onSelect(element.id, { shiftKey: e.shiftKey });
          }
          : undefined
      }
    >
      <div className="gt-free-el__content" style={{ width: `${element.width}px`, zoom: scale }}>
        {children}
      </div>
      {startHiddenBadge && <StartHiddenBadge />}
    </div>
  );
}

type ViewportSize = { width: number; height: number };

const DEFAULT_VIEWPORT: ViewportSize = { width: BLOCK_LIMITS.refWidth, height: BLOCK_LIMITS.refHeight };
/** Last size per screen: React needs the same object back until the size really changes. */
const viewportSnapshots = new WeakMap<object, ViewportSize>();

function readViewport(frame: HTMLElement | null): ViewportSize {
  const key = frame ?? window;
  const last = viewportSnapshots.get(key);
  const size = frameSize(frame, window);
  if (!size || (last && last.width === size.width && last.height === size.height)) return last ?? DEFAULT_VIEWPORT;
  viewportSnapshots.set(key, size);
  return size;
}

/** Size of the screen the page is shown on; 390×844 on the server and at hydration so markup is deterministic. */
export function useViewportSize(): ViewportSize {
  const frame = useContext(PageFrameContext);
  const subscribe = useCallback(
    (onChange: () => void) => {
      window.addEventListener('resize', onChange);
      const observer = frame && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onChange) : null;
      if (frame) observer?.observe(frame);
      return () => {
        window.removeEventListener('resize', onChange);
        observer?.disconnect();
      };
    },
    [frame],
  );
  return useSyncExternalStore(subscribe, () => readViewport(frame), () => DEFAULT_VIEWPORT);
}

export interface BlocksRendererProps {
  blocks: NormalizedBlock[];
  isOpened: boolean;
  /** 2 = run Gerak animations; 1 (default) renders no motion. */
  renderRevision?: 1 | 2;
  onOpenCover(): void;
  /** Runs synchronously in the click that opens the cover, before the exit transition (Fase D3). */
  onOpenCoverStart?(): void;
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
  selectedLayerIds?: string[];
  layoutLocked?: boolean;
  selectedBlockId: string | null;
  scrollToBlockId: string | null;
  coverTransition?: CoverTransitionId;
  onSelectBlock?(id: string): void;
  onSelectLayer?(id: string, opts?: SelectLayerOptions): void;
  onMultiSelect?(blockId: string, elementIds: string[]): void;
  onTransformElement?(blockId: string, elementId: string, patch: ElementTransformPatch): void;
  onTransformElements?(blockId: string, transforms: ElementTransformEntry[]): void;
  /** Override for free elements (Task 7 interactive box). Defaults to `FreeElementBox`. */
  renderFreeElement?(props: FreeElementBoxProps): React.ReactNode;
  /** Studio "Coba" mode: interactions run inside the preview. Ignored outside the preview. */
  interactionsLive?: boolean;
  /** Runs an element's click action; `openCover` plays the cover exit transition first. */
  onInteraction?(
    el: NormalizedBlockElement,
    interaction: NormalizedInteraction,
    ctx: { openCover: () => void; coverClosed: boolean; trigger: HTMLElement | null },
  ): void;
  /**
   * Revision 2: element ids hidden right now (initially the `startHidden` ones; `toggleElements` flips them).
   * The studio passes none outside Coba so authors can still see and edit those elements.
   */
  hiddenElementIds?: ReadonlySet<string>;
  /** Revision 2: id of the popup block shown in the modal sheet, or null. */
  openPopupId?: string | null;
  onClosePopup?(): void;
  /** Element that opened the popup; focus returns to it on close. */
  popupReturnFocus?: HTMLElement | null;
  /** Studio edit mode: converts the fallback cover opener into a real editable button element. */
  onMaterializeDefaultOpener?(): void;
  /** Colours the menu derives from, and the font class of its `navFontFamily` (Fase D3). */
  navTheme?: NavTheme & { fontClass(family: NormalizedBlockElement['navFontFamily']): string };
  /** Studio edit mode: where the timeline of a Panggung 3D block stands. */
  scenePoint?: { blockId: string; at: number } | null;
}

/**
 * The interaction the wrapper runs: revision 2 only, never on widgets or video (own controls). Legacy `buttonAction`
 * buttons are not wrapped: their own `<button>` keeps the exact old behaviour and markup.
 */
export function wrappedInteraction(el: NormalizedBlockElement, revision: 1 | 2): NormalizedInteraction | null {
  if (revision !== 2 || el.kind === 'widget' || el.kind === 'video' || isFixedLayerElement(el) || !el.interaction) return null;
  return el.interaction;
}

/** Widgets that show the couple's own data and so may have nothing to show. */
const COUPLE_DATA_WIDGETS: readonly NormalizedBlockElement['widgetKey'][] = ['map', 'gallery', 'gift', 'story', 'schedule'];

/** True when everything visible in the block comes from the couple's data. */
function holdsOnlyCoupleData(block: NormalizedBlock): boolean {
  const shown = block.elements.filter((el) => !el.hidden && !isFixedLayerElement(el));
  return (
    shown.length > 0 &&
    shown.every((el) =>
      el.kind === 'widget' ? COUPLE_DATA_WIDGETS.includes(el.widgetKey) : el.kind === 'text' && el.bindingKey !== 'none',
    )
  );
}

interface BlockViewProps extends BlocksRendererProps {
  block: NormalizedBlock;
  viewport: ViewportSize;
  eagerBackground: boolean;
  hasCover: boolean;
  openCover: () => void;
  /** A top menu covers the start of the screen: sticky elements stop below it. */
  belowTopNav?: boolean;
}

interface MarqueeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function stickyTop(px: number, belowTopNav: boolean): string {
  return belowTopNav ? `calc(${px + NAV_BAR_HEIGHT_PX}px + env(safe-area-inset-top, 0px))` : `${px}px`;
}

function BlockView({
  block,
  viewport,
  eagerBackground,
  hasCover,
  openCover,
  belowTopNav = false,
  renderElement,
  isOpened,
  renderRevision = 1,
  resolveImageAsset,
  resolveVideoAsset,
  resolveVideoPoster,
  fallbackCoverImage,
  isPreview,
  selectedLayerId,
  selectedLayerIds,
  layoutLocked = false,
  selectedBlockId,
  onSelectBlock,
  onSelectLayer,
  onMultiSelect,
  onTransformElement,
  onTransformElements,
  renderFreeElement,
  interactionsLive = false,
  onInteraction,
  hiddenElementIds,
  scenePoint = null,
}: BlockViewProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const suppressClickRef = useRef(false);
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [multiDragDelta, setMultiDragDelta] = useState<MultiDragDelta | null>(null);
  const handleGuidesChange = useCallback(
    (next: SnapGuide[]) => setGuides((prev) => (snapGuidesEqual(prev, next) ? prev : next)),
    [],
  );
  const handleMultiDragDelta = useCallback((next: MultiDragDelta | null) => {
    setMultiDragDelta((prev) => {
      if (prev === next) return prev;
      if (prev === null || next === null) return next;
      if (
        prev.dx === next.dx &&
        prev.dy === next.dy &&
        prev.ids.length === next.ids.length &&
        prev.ids.every((id, i) => id === next.ids[i])
      ) {
        return prev;
      }
      return next;
    });
  }, []);
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null);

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
  const scene = renderRevision === 2 ? block.scene : undefined;
  const sceneLive = scene !== undefined && (!isPreview || interactionsLive);
  const sceneLength = scene ? sceneLengthPx(scene.screens, scale) : 0;

  const activeSelectedIds =
    selectedLayerIds && selectedLayerIds.length > 0
      ? selectedLayerIds
      : selectedLayerId
        ? [selectedLayerId]
        : [];

  const handleSectionPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!isPreview || !onMultiSelect || e.button !== 0 || e.pointerType === 'touch') return;
    // A marquee that ended outside the section leaves no click to consume the flag.
    suppressClickRef.current = false;
    if (e.target instanceof Element && e.target.closest('[data-element-id]')) return;
    const section = sectionRef.current;
    if (!section || scale <= 0) return;
    const bounds = section.getBoundingClientRect();
    const startX = (e.clientX - bounds.left) / scale;
    const startY = (e.clientY - bounds.top) / scale;
    let dragged = false;
    let latest: MarqueeBox | null = null;

    const onMove = (ev: PointerEvent) => {
      const curX = (ev.clientX - bounds.left) / scale;
      const curY = (ev.clientY - bounds.top) / scale;
      if (!dragged && Math.hypot((curX - startX) * scale, (curY - startY) * scale) < 4) return;
      dragged = true;
      latest = {
        x: Math.min(startX, curX),
        y: Math.min(startY, curY),
        width: Math.abs(curX - startX),
        height: Math.abs(curY - startY),
      };
      setMarquee(latest);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setMarquee(null);
      if (!dragged || !latest) return;
      suppressClickRef.current = true;
      const mLeft = latest.x;
      const mRight = latest.x + latest.width;
      const mTop = latest.y;
      const mBottom = latest.y + latest.height;
      // A drag that ends off the section never fires its click; drop the flag after this event.
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      const measured = measureElementHeights(section, scale);
      const picked: string[] = [];
      for (const el of block.elements) {
        if (el.hidden || el.positionMode !== 'free' || isFixedLayerElement(el)) continue;
        if (scene) {
          // Layers are moved by the camera: compare with what is really on screen.
          const node = section.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(el.id)}"]`);
          if (!node || getComputedStyle(node).visibility === 'hidden') continue;
          const r = node.getBoundingClientRect();
          const left = (r.left - bounds.left) / scale;
          const top = (r.top - bounds.top) / scale;
          if (left + r.width / scale >= mLeft && left <= mRight && top + r.height / scale >= mTop && top <= mBottom) picked.push(el.id);
          continue;
        }
        const h = elementHeightPx(el, measured.get(el.id));
        const aabb = rotatedBounds({ x: el.x, y: el.y, width: el.width, height: h, rotation: el.rotation ?? 0 });
        if (aabb.right >= mLeft && aabb.left <= mRight && aabb.bottom >= mTop && aabb.top <= mBottom) {
          picked.push(el.id);
        }
      }
      onMultiSelect(block.id, picked);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const flow: React.ReactNode[] = [];
  const free: React.ReactNode[] = [];
  for (const el of block.elements) {
    if (el.hidden || isFixedLayerElement(el)) continue;
    const rawContent = renderElement(el, openCover);
    if (rawContent === null || rawContent === undefined || rawContent === false) continue;
    const motion = (
      <ElementMotion
        el={el}
        revision={renderRevision}
        isOpened={isOpened || !hasCover || block.kind === 'popup'}
        isCoverBlock={block.kind === 'cover'}
        isPreview={isPreview}
      >
        {rawContent}
      </ElementMotion>
    );
    const interaction = wrappedInteraction(el, renderRevision);
    const inner = interaction ? (
      <InteractiveElement
        interaction={interaction}
        live={!isPreview || interactionsLive}
        label={interactionLabel(interaction, el.kind === 'text' && el.bindingKey === 'none' ? el.text : undefined)}
        nativeButton={el.kind === 'button'}
        onTrigger={(trigger) =>
          onInteraction?.(el, interaction, { openCover, coverClosed: hasCover && !isOpened, trigger })
        }
      >
        {motion}
      </InteractiveElement>
    ) : (
      motion
    );
    const isSelected = Boolean(isPreview && activeSelectedIds.includes(el.id));
    // Shown again = `display` back from none, which restarts the CSS enter animation (`gt-enter--play`).
    const runtimeHidden = renderRevision === 2 && Boolean(hiddenElementIds?.has(el.id));
    const startHiddenBadge = renderRevision === 2 && isPreview && !interactionsLive && Boolean(el.startHidden);

    if (el.positionMode === 'free') {
      const props: FreeElementBoxProps = {
        block,
        element: el,
        // Depth layers hang from the middle of the screen, so they keep fitting together on every phone.
        box: freeElementBox(el.scene?.passAt !== undefined ? { ...el, anchorY: 'center' } : el, {
          scale,
          blockHeightPx: heightPx,
          designHeightPx,
        }),
        scale,
        isPreview,
        isSelected,
        selectedIds: activeSelectedIds,
        layoutLocked,
        multiDragDelta: multiDragDeltaFor(multiDragDelta, el.id),
        runtimeHidden,
        startHiddenBadge,
        revision: renderRevision,
        onSelect: onSelectLayer,
        onGuidesChange: handleGuidesChange,
        onMultiDragDelta: handleMultiDragDelta,
        onTransformElement,
        onTransformElements,
        children: scene ? <SceneDoor scene={el.scene}>{inner}</SceneDoor> : inner,
      };
      const freeBox = renderFreeElement ? renderFreeElement(props) : <FreeElementBox {...props} />;
      free.push(
        scene ? (
          <SceneLayer key={el.id} element={el}>
            {freeBox}
          </SceneLayer>
        ) : (
          <React.Fragment key={el.id}>{freeBox}</React.Fragment>
        ),
      );
      continue;
    }

    const isWidget = el.kind === 'widget';
    flow.push(
      <div
        key={el.id}
        className={`gt-flow-el${isSelected ? ' gt-free-el--selected' : ''}${startHiddenBadge ? ' gt-flow-el--start-hidden' : ''}`}
        data-element-id={el.id}
        hidden={runtimeHidden || undefined}
        aria-hidden={runtimeHidden || undefined}
        style={{
          alignSelf: isWidget ? 'stretch' : el.textAlign === 'left' ? 'flex-start' : el.textAlign === 'right' ? 'flex-end' : 'center',
          marginTop: `${el.marginTopPx * scale}px`,
          marginBottom: `${el.marginBottomPx * scale}px`,
          position: el.positionMode === 'sticky' ? 'sticky' : undefined,
          top: el.positionMode === 'sticky' ? stickyTop(el.stickyTopPx ?? 0, belowTopNav) : undefined,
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
        {isWidget ? inner : <div style={{ width: `${el.width}px`, zoom: scale }}>{inner}</div>}
        {startHiddenBadge && <StartHiddenBadge />}
      </div>,
    );
  }

  // None of the couple's data for this block is filled in: guests get no blank strip. The section itself stays,
  // so a menu item that points here still scrolls to this place in the page.
  const collapsed =
    flow.length === 0 &&
    free.length === 0 &&
    block.kind !== 'cover' &&
    block.kind !== 'popup' &&
    !exact &&
    !(isPreview && !interactionsLive) &&
    holdsOnlyCoupleData(block);

  const classes = ['gt-block', `gt-block--${block.kind}`];
  if (exact) classes.push('gt-block--exact');
  if (block.hidden) classes.push('gt-block--hidden');
  if (isPreview && selectedBlockId === block.id) classes.push('gt-block--selected');

  const content = (
    <>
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
      {isPreview && guides.length > 0 && (
        <div className="gt-block__guides" aria-hidden="true">
          {guides.map((g, idx) =>
            g.axis === 'x' ? (
              <span
                key={`gx-${idx}`}
                className="gt-snap-guide gt-snap-guide--x"
                style={{
                  left: `${g.pos * scale}px`,
                  top: `${Math.max(0, g.start) * scale}px`,
                  height: `${Math.max(12, g.end - Math.max(0, g.start)) * scale}px`,
                }}
              />
            ) : (
              <span
                key={`gy-${idx}`}
                className="gt-snap-guide gt-snap-guide--y"
                style={{
                  top: `${g.pos * scale}px`,
                  left: `${Math.max(0, g.start) * scale}px`,
                  width: `${Math.max(12, g.end - Math.max(0, g.start)) * scale}px`,
                }}
              />
            ),
          )}
        </div>
      )}
      {isPreview && marquee && (
        <div
          className="gt-marquee"
          aria-hidden="true"
          style={{
            left: `${marquee.x * scale}px`,
            top: `${marquee.y * scale}px`,
            width: `${marquee.width * scale}px`,
            height: `${marquee.height * scale}px`,
          }}
        />
      )}
    </>
  );

  return (
    <section
      ref={sectionRef}
      data-block-id={block.id}
      id={`blk-${block.id}`}
      className={classes.join(' ')}
      style={exact ? { height: `${heightPx + (sceneLive ? sceneLength : 0)}px` } : { minHeight: collapsed ? 0 : `${heightPx}px` }}
      onPointerDown={handleSectionPointerDown}
      onClick={
        isPreview && onSelectBlock
          ? () => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                return;
              }
              onSelectBlock(block.id);
            }
          : undefined
      }
    >
      {scene ? (
        <SceneStage
          scene={scene}
          elements={block.elements}
          widthPx={colWidth}
          heightPx={heightPx}
          scale={scale}
          lengthPx={sceneLength}
          live={sceneLive}
          editAt={scenePoint?.blockId === block.id ? scenePoint.at : 0}
          isOpened={isOpened || !hasCover}
        >
          {content}
        </SceneStage>
      ) : (
        content
      )}
    </section>
  );
}

const LEGACY_COVER_BACKDROP = 'linear-gradient(160deg, #1a1208 0%, #2d1e08 40%, #3d2a10 70%, #1a1208 100%)';

export function BlocksRenderer(props: BlocksRendererProps) {
  const {
    blocks,
    isOpened,
    onOpenCover,
    onOpenCoverStart,
    themeBackground,
    isPreview,
    scrollToBlockId,
    coverTransition = 'slide-up',
    renderRevision = 1,
    interactionsLive = false,
    openPopupId = null,
    onClosePopup,
    popupReturnFocus = null,
  } = props;
  const viewport = useViewportSize();
  const [exiting, setExiting] = useState(false);

  const openCover = useCallback(() => {
    if (!isPreview && renderRevision === 2 && needsTiltPermission(blocks)) requestTiltPermission();
    runCoverOpen({ start: onOpenCoverStart, setExiting, opened: onOpenCover });
  }, [onOpenCover, onOpenCoverStart, isPreview, renderRevision, blocks]);

  useEffect(() => {
    if (!scrollToBlockId) return;
    const timer = setTimeout(() => {
      document.getElementById(`blk-${scrollToBlockId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => clearTimeout(timer);
  }, [scrollToBlockId]);

  // Popup blocks never sit in the page flow (and count for nothing there); revision 1 never shows them.
  const visible = blocks.filter((b) => b.kind !== 'popup' && (isPreview || !b.hidden));
  const popups = renderRevision === 2 ? blocks.filter((b) => b.kind === 'popup') : [];
  const editing = isPreview && !interactionsLive;
  const selectedIds = new Set([...(props.selectedLayerIds ?? []), ...(props.selectedLayerId ? [props.selectedLayerId] : [])]);
  // Studio (Coba off): the popup being edited shows in place, after the flow, as a card on a dark band.
  const editedPopup = editing
    ? popups.find(
        (p) =>
          p.id === props.selectedBlockId ||
          p.id === scrollToBlockId ||
          p.elements.some((el) => selectedIds.has(el.id)),
      )
    : undefined;
  const sheetPopup = !editing ? popups.find((p) => p.id === openPopupId && !p.hidden) : undefined;
  const cover = visible[0]?.kind === 'cover' ? visible[0] : undefined;
  const rest = cover ? visible.slice(1) : visible;
  const eagerBlockId = rest[0]?.id;
  // Fase E4: a revision 2 cover may have no opener, so guests get a default button instead of being trapped.
  const needsDefaultOpener = renderRevision === 2 && Boolean(cover) && !coverHasOpener(blocks, 2);

  // Legacy revision 1 covers with no fill and no template image would show the ivory theme color
  // under light cover text; keep the dark backdrop there, while revision 2 shows clean themeBackground.
  const coverNeedsDarkBackdrop =
    renderRevision !== 2 &&
    (cover?.background?.type ?? 'none') === 'none' &&
    !props.fallbackCoverImage;
  const coverBackdrop = coverNeedsDarkBackdrop ? LEGACY_COVER_BACKDROP : themeBackground;

  // Fase D3: the menu and docked music buttons, drawn beside the page (see FixedLayer).
  const menu = resolveNavMenu(blocks, { isPreview, editing });
  const toggles: DockedToggle[] = visible.flatMap((block) =>
    block.elements
      .filter((el) => el.kind === 'musicToggle' && !el.hidden && isFixedLayerElement(el))
      .map((el) => ({ el, fromCover: block.kind === 'cover', content: props.renderElement(el, openCover) }))
      .filter((t) => Boolean(t.content)),
  );
  const coverClosed = Boolean(cover) && !isOpened;
  const navDock = menu?.el.navDock ?? 'bottom';

  // A closed cover is a modal dialog: what the guest can press on it must sit inside that dialog.
  const coverHoldsToggles = coverClosed && toggles.some((t) => t.fromCover);
  const renderFixedLayer = (part: 'all' | 'cover' | 'page') => (
    <FixedLayer
      part={part}
      menu={menu}
      toggles={toggles}
      order={rest.map((b) => b.id)}
      theme={props.navTheme ?? { primaryColor: '#111827', backgroundColor: themeBackground }}
      fontClass={props.navTheme?.fontClass(menu?.el.navFontFamily) ?? ''}
      editing={editing}
      coverClosed={coverClosed}
      popupOpen={Boolean(sheetPopup)}
      selectedIds={selectedIds}
      hiddenElementIds={props.hiddenElementIds}
      onSelectLayer={props.onSelectLayer}
      onNavigate={(el, blockId, trigger) =>
        props.onInteraction?.(el, { action: 'jumpToBlock', blockId }, { openCover, coverClosed, trigger })
      }
      startHiddenBadge={<StartHiddenBadge />}
    />
  );
  const dialogProps = { role: 'dialog', 'aria-label': 'Undangan Digital', 'aria-modal': true } as const;
  const coverScreen = coverClosed && cover && (
    <div
      className={`gt-cover gt-blocks-cover gt-cover--tx-${coverTransition}${exiting ? ' gt-cover--exiting' : ''}`}
      style={{ background: coverBackdrop }}
      {...(coverHoldsToggles ? {} : dialogProps)}
    >
      <div className="gt-blocks-column" style={{ maxWidth: `${BLOCK_LIMITS.desktopColumnMax}px` }}>
        <BlockView {...props} block={cover} viewport={viewport} eagerBackground hasCover={Boolean(cover)} openCover={openCover} />
      </div>
      {needsDefaultOpener && (
        editing && props.onMaterializeDefaultOpener ? (
          <div className="gt-cover-default-open gt-cover-default-open--editable">
            <button
              type="button"
              className="gt-cover__cta gt-cover-default-open__btn"
              data-default-opener=""
              aria-label="Edit tombol Buka Undangan bawaan"
              title="Klik untuk mengedit tombol Buka Undangan"
              onClick={(e) => {
                e.stopPropagation();
                props.onMaterializeDefaultOpener?.();
              }}
            >
              Buka Undangan
            </button>
            <span className="gt-cover-default-open__hint" aria-hidden="true">
              Bawaan · klik untuk edit
            </span>
          </div>
        ) : (
          <div className={`gt-cover-default-open${editing ? ' gt-cover-default-open--mock' : ''}`}>
            <button
              type="button"
              className="gt-cover__cta gt-cover-default-open__btn"
              data-default-opener=""
              aria-label="Buka undangan"
              {...(editing ? { tabIndex: -1, 'aria-hidden': true } : { onClick: openCover })}
            >
              Buka Undangan
            </button>
          </div>
        )
      )}
    </div>
  );

  return (
    <>
      {coverHoldsToggles ? (
        // Beside the cover, not in it: the cover scrolls, clips and slides, the button stays put.
        <div {...dialogProps}>
          {coverScreen}
          {!editing && renderFixedLayer('cover')}
        </div>
      ) : (
        coverScreen
      )}
      <main
        className={`gt-blocks-column${menu ? ` gt-has-nav-${navDock}` : ''}`}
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
            belowTopNav={menu !== null && navDock === 'top'}
          />
        ))}
        {editedPopup && (
          <div className="gt-popup-edit">
            <div className="gt-popup-edit__card">
              <span className="gt-popup__close gt-popup__close--mock" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </span>
              <BlockView
                {...props}
                block={editedPopup}
                viewport={popupViewport(viewport)}
                eagerBackground
                hasCover={Boolean(cover)}
                openCover={openCover}
              />
            </div>
          </div>
        )}
      </main>
      {/* The studio keeps one layer: a page button picked in the layer list can show beside the cover's own. */}
      {renderFixedLayer(coverHoldsToggles && !editing ? 'page' : 'all')}
      {sheetPopup && (
        <PopupSheet
          block={sheetPopup}
          open
          onClose={() => onClosePopup?.()}
          returnFocus={popupReturnFocus}
          renderBlock={(b) => (
            <BlockView
              {...props}
              block={b}
              viewport={popupViewport(viewport)}
              eagerBackground
              hasCover={Boolean(cover)}
              openCover={openCover}
            />
          )}
        />
      )}
    </>
  );
}
