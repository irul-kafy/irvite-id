/**
 * Studio Blocks — block model and pure block operations.
 * No React, no DOM, no side effects. Every function returns new objects.
 */

import type {
  CanvasElement,
  CanvasWidgetKey,
  TemplateConfigV1,
} from './template-studio-model';
import { isKnownOrnamentLibraryKey } from './ornament-library';
import { interactionErrors } from './interaction-rules';
import { MUSIC_LIMITS, blockAllowsKind, canAddKind, clampMusicWidth, countKind, isFixedLayerElement, isNavMusicKind, navMusicCountErrors, navMusicErrors } from './nav-music-rules';
import { textStyleErrors } from './text-style';
import { widgetStyleErrors } from './widget-style';
import { sceneErrors } from './scene';
import type { BlockScene } from './scene-math';

export type AnchorY = 'top' | 'center' | 'bottom';

export type StudioBlockKind =
  | 'cover'
  | 'custom'
  | 'greeting'
  | 'eventDetails'
  | 'countdown'
  | 'gallery'
  | 'location'
  | 'rsvp'
  | 'guestQr'
  | 'gift'
  | 'wishes'
  | 'closing'
  | 'popup';

export interface BlockHeight {
  mode: 'auto' | 'screen' | 'fixed';
  px?: number;
  /** Minimum design height (120..2400) of an `auto` block; ignored in other modes. */
  minPx?: number;
}

export interface BlockOverlay {
  direction: 'none' | 'bottom' | 'top' | 'left' | 'right' | 'edges' | 'even';
  color: string;
  opacity: number;
  reach: number;
}

export interface BlockBackground {
  type: 'none' | 'color' | 'gradient' | 'image' | 'video';
  color?: string;
  gradient?: { from: string; to: string; angle: number };
  imageAssetOrder?: number;
  /** type 'video': template `video` asset order (0..2). */
  videoAssetOrder?: number;
  fit?: 'cover' | 'contain' | 'repeat';
  overlay?: BlockOverlay;
}

export interface StudioBlock {
  id: string;
  kind: StudioBlockKind;
  label: string;
  hidden?: boolean;
  height: BlockHeight;
  background?: BlockBackground;
  /** Panggung 3D (revision 2, `screen` height, not the cover or a popup). */
  scene?: BlockScene;
  elements: CanvasElement[];
}

export const BLOCK_LIMITS = {
  maxBlocks: 16,
  maxPopupBlocks: 5,
  maxElementsPerBlock: 40,
  maxElementsTotal: 240,
  maxConfigBytesBlocks: 262144,
  refWidth: 390,
  refHeight: 844,
  fixedHeightMin: 120,
  fixedHeightMax: 2400,
  maxImageAssets: 24,
  maxOrnamentAssets: 8,
  maxVideoAssets: 3,
  desktopColumnMax: 480,
} as const;

export const BLOCK_KIND_LABELS: Record<StudioBlockKind, string> = {
  cover: 'Sampul',
  custom: 'Bagian Baru',
  greeting: 'Salam',
  eventDetails: 'Detail Acara',
  countdown: 'Hitung Mundur',
  gallery: 'Galeri',
  location: 'Lokasi',
  rsvp: 'RSVP',
  guestQr: 'QR Tamu',
  gift: 'Hadiah',
  wishes: 'Ucapan',
  closing: 'Penutup',
  popup: 'Popup',
};

/** Ids of the non-hidden popup blocks: the only valid targets of an openPopup action. */
export function popupBlockIds(blocks: readonly Pick<StudioBlock, 'id' | 'kind' | 'hidden'>[]): string[] {
  return blocks.filter((b) => b.kind === 'popup' && !b.hidden).map((b) => b.id);
}

/**
 * Order of the block list (Bagian panel and rail): flow blocks first, then popups. Popups are not part of
 * the page flow, so they always list after it; each group keeps its stored order.
 */
export function blockListOrder<T extends Pick<StudioBlock, 'kind'>>(blocks: readonly T[]): T[] {
  return [...blocks.filter((b) => b.kind !== 'popup'), ...blocks.filter((b) => b.kind === 'popup')];
}

/** Indonesian widget names, shared with the Bagian names (same words as the Tambah panel). */
export const WIDGET_LABELS: Record<CanvasWidgetKey, string> = {
  eventDetails: BLOCK_KIND_LABELS.eventDetails,
  countdown: BLOCK_KIND_LABELS.countdown,
  gallery: BLOCK_KIND_LABELS.gallery,
  rsvp: BLOCK_KIND_LABELS.rsvp,
  rsvpQr: BLOCK_KIND_LABELS.rsvp,
  guestQr: BLOCK_KIND_LABELS.guestQr,
  gift: BLOCK_KIND_LABELS.gift,
  wishes: BLOCK_KIND_LABELS.wishes,
  map: 'Peta Lokasi',
  story: 'Cerita',
  schedule: 'Susunan acara',
};

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function newId(prefix: 'blk' | 'el' | 'grp'): string {
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
  }
  return `${prefix}_${out}`;
}

export function createBlock(kind: StudioBlockKind): StudioBlock {
  return {
    id: newId('blk'),
    kind,
    label: BLOCK_KIND_LABELS[kind],
    height: kind === 'cover' ? { mode: 'screen' } : { mode: 'auto' },
    elements: [],
  };
}

// ── Internal helpers ──

function blocksOf(config: TemplateConfigV1): StudioBlock[] {
  return config.blocks ?? [];
}

function withBlocks(config: TemplateConfigV1, blocks: StudioBlock[]): TemplateConfigV1 {
  return { ...config, blocks };
}

function mapBlock(
  config: TemplateConfigV1,
  blockId: string,
  fn: (block: StudioBlock) => StudioBlock,
): TemplateConfigV1 {
  const blocks = blocksOf(config);
  if (!blocks.some((b) => b.id === blockId)) return config;
  return withBlocks(config, blocks.map((b) => (b.id === blockId ? fn(b) : b)));
}

/** API range for free element x/y (design px). */
export const POSITION_MIN_PX = -200;
export const POSITION_MAX_PX = 2600;
export const clampPosition = (v: number): number =>
  Math.min(POSITION_MAX_PX, Math.max(POSITION_MIN_PX, Math.round(v) + 0));

/**
 * Drops `groupId` from elements whose group has fewer than 2 free members in the block
 * (and from non-free elements). Returns the same config when nothing changes.
 */
export function normalizeGroups(config: TemplateConfigV1): TemplateConfigV1 {
  const blocks = blocksOf(config);
  let changed = false;
  const nextBlocks = blocks.map((b) => {
    const freeCount = new Map<string, number>();
    for (const e of b.elements) {
      if (e.groupId && (e.positionMode ?? 'free') === 'free') {
        freeCount.set(e.groupId, (freeCount.get(e.groupId) ?? 0) + 1);
      }
    }
    let blockChanged = false;
    const elements = b.elements.map((e) => {
      if (!e.groupId) return e;
      const isFreeEl = (e.positionMode ?? 'free') === 'free';
      if (isFreeEl && (freeCount.get(e.groupId) ?? 0) >= 2) return e;
      blockChanged = true;
      const copy = { ...e };
      delete copy.groupId;
      return copy;
    });
    if (!blockChanged) return b;
    changed = true;
    return { ...b, elements };
  });
  return changed ? withBlocks(config, nextBlocks) : config;
}

function totalElements(config: TemplateConfigV1): number {
  return blocksOf(config).reduce((n, b) => n + b.elements.length, 0);
}

// ── Block operations ──

export function addBlock(
  config: TemplateConfigV1,
  kind: StudioBlockKind,
  afterBlockId?: string,
): { config: TemplateConfigV1; blockId: string } {
  const block = createBlock(kind);
  const blocks = blocksOf(config);
  // Popups are not in the page flow: they always go after every other block, and a flow block is never
  // stored after a popup (selected popup or no selection → right after the last flow block).
  let at = blocks.length;
  if (kind !== 'popup') {
    let lastFlow = -1;
    blocks.forEach((b, i) => {
      if (b.kind !== 'popup') lastFlow = i;
    });
    const afterIndex = afterBlockId ? blocks.findIndex((b) => b.id === afterBlockId) : -1;
    at = afterIndex >= 0 && blocks[afterIndex].kind !== 'popup' ? Math.min(afterIndex, lastFlow) + 1 : lastFlow + 1;
  }
  const next = [...blocks.slice(0, at), block, ...blocks.slice(at)];
  return { config: withBlocks(config, next), blockId: block.id };
}

/**
 * Detail Acara (the eventDetails block and widget) may be deleted or hidden only on revision 2
 * blocks templates. Revision 1 and legacy configs keep it as required content.
 */
export function eventDetailsOptional(
  config: Pick<TemplateConfigV1, 'layoutMode' | 'renderRevision'> | null | undefined,
): boolean {
  return config?.layoutMode === 'blocks' && config.renderRevision === 2;
}

export function removeBlock(config: TemplateConfigV1, blockId: string): TemplateConfigV1 {
  const target = blocksOf(config).find((b) => b.id === blockId);
  if (!target || target.kind === 'cover') return config;
  if (target.kind === 'eventDetails' && !eventDetailsOptional(config)) return config;
  return withBlocks(config, blocksOf(config).filter((b) => b.id !== blockId));
}

export function moveBlock(
  config: TemplateConfigV1,
  blockId: string,
  toIndex: number,
): TemplateConfigV1 {
  if (!Number.isFinite(toIndex)) return config;
  const blocks = blocksOf(config);
  const from = blocks.findIndex((b) => b.id === blockId);
  if (from < 0 || blocks[from].kind === 'cover') return config;
  const rest = blocks.filter((b) => b.id !== blockId);
  const to = Math.min(Math.max(1, Math.trunc(toIndex)), rest.length);
  return withBlocks(config, [...rest.slice(0, to), blocks[from], ...rest.slice(to)]);
}

function clampNum(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** Clamp background numbers to the ranges the API accepts (opacity 0..1, reach 10..100, angle 0..360). */
export function clampBackground(bg: BlockBackground): BlockBackground {
  const next: BlockBackground = { ...bg };
  if (bg.gradient) next.gradient = { ...bg.gradient, angle: clampNum(bg.gradient.angle, 0, 360, 180) };
  if (bg.overlay) {
    next.overlay = {
      ...bg.overlay,
      opacity: clampNum(bg.overlay.opacity, 0, 1, 0.5),
      reach: clampNum(bg.overlay.reach, 10, 100, 60),
    };
  }
  if (bg.imageAssetOrder !== undefined) {
    next.imageAssetOrder = Math.round(clampNum(bg.imageAssetOrder, 0, BLOCK_LIMITS.maxImageAssets - 1, 0));
  }
  if (bg.type !== 'video') delete next.videoAssetOrder;
  else if (bg.videoAssetOrder !== undefined) {
    next.videoAssetOrder = Math.round(clampNum(bg.videoAssetOrder, 0, BLOCK_LIMITS.maxVideoAssets - 1, 0));
  }
  return next;
}

/** Lowest unused `image` asset order (0..23), or null when all are taken. */
export function nextFreeImageOrder(orders: readonly number[]): number | null {
  const used = new Set(orders);
  for (let order = 0; order < BLOCK_LIMITS.maxImageAssets; order++) {
    if (!used.has(order)) return order;
  }
  return null;
}

/** Lowest unused `ornament` asset order (0..7), or null when all are taken. */
export function nextFreeOrnamentOrder(orders: readonly number[]): number | null {
  const used = new Set(orders);
  for (let order = 0; order < BLOCK_LIMITS.maxOrnamentAssets; order++) {
    if (!used.has(order)) return order;
  }
  return null;
}

export function updateBlock(
  config: TemplateConfigV1,
  blockId: string,
  patch: Partial<Omit<StudioBlock, 'id' | 'kind' | 'elements'>>,
): TemplateConfigV1 {
  let changed = false;
  const out = mapBlock(config, blockId, (b) => {
    const next = { ...b, ...patch };
    if (patch.background) next.background = clampBackground(patch.background);
    const hideLocked = b.kind === 'popup' || (b.kind === 'eventDetails' && !eventDetailsOptional(config));
    if (hideLocked && next.hidden) next.hidden = b.hidden;
    changed = (Object.keys(next) as (keyof StudioBlock)[]).some((k) => next[k] !== b[k]);
    return next;
  });
  // A patch that only asked for a blocked hide changes nothing: no new config, no history entry.
  return changed ? out : config;
}

/**
 * Switch a block to a photo background using the block's CURRENT background:
 * only type, imageAssetOrder and a default fit change (overlay and color are kept).
 */
export function setBlockImageBackground(config: TemplateConfigV1, blockId: string, imageAssetOrder: number): TemplateConfigV1 {
  const block = blocksOf(config).find((b) => b.id === blockId);
  if (!block) return config;
  const current = block.background;
  return updateBlock(config, blockId, {
    background: { ...current, type: 'image', imageAssetOrder, fit: current?.fit ?? 'cover' },
  });
}

// ── Element operations ──

export function widgetsInUse(config: TemplateConfigV1): Set<CanvasWidgetKey> {
  const used = new Set<CanvasWidgetKey>();
  for (const block of blocksOf(config)) {
    for (const element of block.elements) {
      if (element.kind === 'widget' && element.widgetKey) used.add(element.widgetKey);
    }
  }
  return used;
}

export function findBlockOfElement(
  config: TemplateConfigV1,
  elementId: string,
): StudioBlock | undefined {
  return blocksOf(config).find((b) => b.elements.some((e) => e.id === elementId));
}

export function addElementToBlock(
  config: TemplateConfigV1,
  blockId: string,
  element: CanvasElement,
): TemplateConfigV1 {
  const block = blocksOf(config).find((b) => b.id === blockId);
  if (!block) return config;
  if (block.elements.length >= BLOCK_LIMITS.maxElementsPerBlock) return config;
  if (totalElements(config) >= BLOCK_LIMITS.maxElementsTotal) return config;
  if (element.kind === 'widget' && element.widgetKey && widgetsInUse(config).has(element.widgetKey)) {
    return config;
  }
  // Menu and music button (Fase D3): revision 2 only, one menu, three buttons, never in a popup (menu not in the cover).
  if (isNavMusicKind(element.kind) && (!canAddKind(config, element.kind) || !blockAllowsKind(block, element.kind))) {
    return config;
  }
  return mapBlock(config, blockId, (b) => ({ ...b, elements: [...b.elements, element] }));
}

export function updateElementInBlock(
  config: TemplateConfigV1,
  blockId: string,
  elementId: string,
  patch: Partial<CanvasElement>,
): TemplateConfigV1 {
  return mapBlock(config, blockId, (b) => ({
    ...b,
    elements: b.elements.map((e) => (e.id === elementId ? { ...e, ...clampMusicWidth(e, patch), id: e.id } : e)),
  }));
}

export function removeElementFromBlock(
  config: TemplateConfigV1,
  blockId: string,
  elementId: string,
): TemplateConfigV1 {
  return mapBlock(config, blockId, (b) => ({
    ...b,
    elements: b.elements.filter((e) => e.id !== elementId),
  }));
}

/**
 * Points `toggleElements` targets that were copied along (old id in `idRemap`) at their copies, in place.
 * Targets outside the copied set keep their ids (Fase D2).
 */
export function remapToggleTargets(elements: CanvasElement[], idRemap: ReadonlyMap<string, string>): void {
  for (let i = 0; i < elements.length; i++) {
    const it = elements[i]!.interaction;
    if (it?.action === 'toggleElements' && it.targetIds) {
      elements[i] = { ...elements[i]!, interaction: { ...it, targetIds: it.targetIds.map((id) => idRemap.get(id) ?? id) } };
    }
  }
}

export function duplicateElementInBlock(
  config: TemplateConfigV1,
  blockId: string,
  elementId: string,
): { config: TemplateConfigV1; elementId: string } {
  const block = blocksOf(config).find((b) => b.id === blockId);
  const source = block?.elements.find((e) => e.id === elementId);
  if (!block || !source || source.kind === 'widget') return { config, elementId };
  if (isNavMusicKind(source.kind) && !canAddKind(config, source.kind)) return { config, elementId };
  if (block.elements.length >= BLOCK_LIMITS.maxElementsPerBlock) return { config, elementId };
  if (totalElements(config) >= BLOCK_LIMITS.maxElementsTotal) return { config, elementId };
  // A single copy is not a member of the source's group (a group needs one intent: Ctrl+G).
  const copy: CanvasElement = {
    ...source,
    id: newId('el'),
    x: clampPosition(source.x + 12),
    y: clampPosition(source.y + 12),
  };
  delete copy.groupId;
  const copies = [copy];
  remapToggleTargets(copies, new Map([[source.id, copy.id]]));
  return {
    config: mapBlock(config, blockId, (b) => ({ ...b, elements: [...b.elements, copies[0]!] })),
    elementId: copy.id,
  };
}

/**
 * Duplicates a non-cover block directly below the source block:
 * - remaps every element id and groupId to fresh ids;
 * - skips singleton widgets already in use;
 * - converts duplicated singleton block kinds (like eventDetails) to `custom`;
 * - respects maxBlocks and maxElementsTotal.
 */
const SINGLETON_WIDGET_BLOCK_KINDS: ReadonlySet<StudioBlockKind> = new Set<StudioBlockKind>([
  'eventDetails',
  'countdown',
  'gallery',
  'location',
  'rsvp',
  'guestQr',
  'gift',
  'wishes',
]);

export function duplicateBlock(
  config: TemplateConfigV1,
  blockId: string,
): { config: TemplateConfigV1; blockId: string | null } {
  const blocks = blocksOf(config);
  const idx = blocks.findIndex((b) => b.id === blockId);
  if (idx < 0) return { config, blockId: null };
  const source = blocks[idx]!;
  if (source.kind === 'cover') return { config, blockId: null };
  if (blocks.length >= BLOCK_LIMITS.maxBlocks) return { config, blockId: null };
  if (source.kind === 'popup' && blocks.filter((b) => b.kind === 'popup').length >= BLOCK_LIMITS.maxPopupBlocks) {
    return { config, blockId: null };
  }

  const usedWidgets = new Set(widgetsInUse(config));
  // A copy cannot hold a second menu or a fourth music button (Fase D3).
  let toggleCount = countKind(config, 'musicToggle');
  let navCount = countKind(config, 'navMenu');
  const groupRemap = new Map<string, string>();
  let remainingTotal = BLOCK_LIMITS.maxElementsTotal - totalElements(config);

  const clonedElements: CanvasElement[] = [];
  const idRemap = new Map<string, string>();
  for (const el of source.elements) {
    if (clonedElements.length >= BLOCK_LIMITS.maxElementsPerBlock) break;
    if (remainingTotal <= 0) break;
    if (el.kind === 'widget' && el.widgetKey) {
      const normalizedKey = el.widgetKey === 'rsvpQr' ? 'rsvp' : el.widgetKey;
      if (usedWidgets.has(el.widgetKey) || usedWidgets.has(normalizedKey)) {
        continue;
      }
      usedWidgets.add(el.widgetKey);
      usedWidgets.add(normalizedKey);
    }
    if (el.kind === 'navMenu') {
      if (navCount >= 1) continue;
      navCount += 1;
    } else if (el.kind === 'musicToggle') {
      if (toggleCount >= MUSIC_LIMITS.maxToggles) continue;
      toggleCount += 1;
    }
    let nextGroupId = el.groupId;
    if (nextGroupId) {
      const mapped = groupRemap.get(nextGroupId) ?? newId('grp');
      groupRemap.set(nextGroupId, mapped);
      nextGroupId = mapped;
    }
    const copy: CanvasElement = { ...el, id: newId('el') };
    if (nextGroupId) copy.groupId = nextGroupId;
    else delete copy.groupId;
    idRemap.set(el.id, copy.id);
    clonedElements.push(copy);
    remainingTotal -= 1;
  }

  remapToggleTargets(clonedElements, idRemap);

  const nextId = newId('blk');
  const baseLabel = source.label.replace(/\s*\(Salinan\)$/, '').trim() || BLOCK_KIND_LABELS[source.kind];
  const label = `${baseLabel} (Salinan)`.slice(0, 60);
  // Widget kinds name "the" block of a singleton widget (scroll-rsvp / scroll-map buttons find it by kind):
  // the copy cannot hold that widget, so it becomes a plain custom block.
  const clonedKind: StudioBlockKind = SINGLETON_WIDGET_BLOCK_KINDS.has(source.kind) ? 'custom' : source.kind;
  const clonedBlock: StudioBlock = {
    ...source,
    id: nextId,
    kind: clonedKind,
    label,
    height: { ...source.height },
    background: source.background
      ? {
          ...source.background,
          gradient: source.background.gradient ? { ...source.background.gradient } : undefined,
          overlay: source.background.overlay ? { ...source.background.overlay } : undefined,
        }
      : undefined,
    elements: clonedElements,
  };

  const nextBlocks = [...blocks];
  nextBlocks.splice(idx + 1, 0, clonedBlock);
  return { config: withBlocks(config, nextBlocks), blockId: nextId };
}

export function moveElementBetweenBlocks(
  config: TemplateConfigV1,
  fromBlockId: string,
  toBlockId: string,
  elementId: string,
  yPx: number,
): TemplateConfigV1 {
  const blocks = blocksOf(config);
  const from = blocks.find((b) => b.id === fromBlockId);
  const to = blocks.find((b) => b.id === toBlockId);
  const element = from?.elements.find((e) => e.id === elementId);
  if (!from || !to || !element) return config;
  if (fromBlockId === toBlockId) {
    return updateElementInBlock(config, fromBlockId, elementId, { y: yPx });
  }
  if (to.elements.length >= BLOCK_LIMITS.maxElementsPerBlock) return config;
  if (isNavMusicKind(element.kind) && !blockAllowsKind(to, element.kind)) return config;
  const moved: CanvasElement = { ...element, y: yPx };
  return withBlocks(
    config,
    blocks.map((b) => {
      if (b.id === fromBlockId) return { ...b, elements: b.elements.filter((e) => e.id !== elementId) };
      if (b.id === toBlockId) return { ...b, elements: [...b.elements, moved] };
      return b;
    }),
  );
}

export function anchorFromDropY(yPx: number, blockHeightPx: number): AnchorY {
  if (yPx < blockHeightPx / 3) return 'top';
  if (yPx > (blockHeightPx * 2) / 3) return 'bottom';
  return 'center';
}

export function setElementPositionMode(
  el: CanvasElement,
  mode: 'free' | 'flow' | 'sticky',
  blockHeightPx: number,
): CanvasElement {
  if (mode === 'flow') return { ...el, positionMode: 'flow' };
  if (mode === 'sticky') return { ...el, positionMode: 'sticky', stickyTopPx: el.stickyTopPx ?? 16 };
  const x = Number.isFinite(el.x) ? el.x : (BLOCK_LIMITS.refWidth - el.width) / 2;
  const y = Number.isFinite(el.y) ? el.y : 0;
  return { ...el, positionMode: 'free', x, y, anchorY: anchorFromDropY(y, blockHeightPx) };
}

/** Design-space height (px, 390-wide frame) of a block, used for anchoring. */
export function designHeightOfBlock(block: StudioBlock): number {
  if (block.height.mode === 'screen') return BLOCK_LIMITS.refHeight;
  if (block.height.mode === 'fixed' && typeof block.height.px === 'number') return block.height.px;
  let bottom = 0;
  for (const e of block.elements) {
    if ((e.positionMode ?? 'free') !== 'free' || isFixedLayerElement(e)) continue;
    bottom = Math.max(bottom, e.y + (e.heightPx ?? 60));
  }
  const min = block.height.mode === 'auto' && typeof block.height.minPx === 'number' ? block.height.minPx : 0;
  return Math.max(bottom, min, BLOCK_LIMITS.fixedHeightMin);
}

/**
 * Rough design-space height (px) of a block's flow content: margins plus each flow/sticky
 * element's height. Widgets have no stored height, so a typical rendered height is used.
 * Only an estimate: the real flow height is measured by the renderer.
 */
const WIDGET_HEIGHT_ESTIMATE: Record<CanvasWidgetKey, number> = {
  eventDetails: 360,
  countdown: 160,
  gallery: 420,
  rsvp: 520,
  rsvpQr: 520,
  guestQr: 360,
  gift: 320,
  wishes: 480,
  map: 360,
  story: 520,
  schedule: 520,
};
const FLOW_ELEMENT_HEIGHT_DEFAULT = 60;

export function estimateFlowHeightPx(block: StudioBlock): number {
  let total = 0;
  for (const e of block.elements) {
    if ((e.positionMode ?? 'free') === 'free' || e.hidden || isFixedLayerElement(e)) continue;
    const own =
      e.heightPx ??
      (e.kind === 'widget' && e.widgetKey ? WIDGET_HEIGHT_ESTIMATE[e.widgetKey] : FLOW_ELEMENT_HEIGHT_DEFAULT);
    total += (e.marginTopPx ?? 0) + own + (e.marginBottomPx ?? 0);
  }
  return total;
}

/**
 * Starting px when a block switches to a fixed ("Atur") height: its current height, so the
 * content is not clipped. 1 layar → one reference screen; Ikut isi → free-element bottom or
 * estimated flow content, whichever is taller. Clamped to the fixed-height range.
 */
export function fixedHeightSeedPx(block: StudioBlock): number {
  const raw =
    block.height.mode === 'auto'
      ? Math.max(designHeightOfBlock(block), estimateFlowHeightPx(block))
      : designHeightOfBlock(block);
  return Math.min(BLOCK_LIMITS.fixedHeightMax, Math.max(BLOCK_LIMITS.fixedHeightMin, Math.round(raw)));
}

// ── Validation ──

/** Same rule as the API DTO, config-validator and web-invitation normalizer. */
const GROUP_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;

export function validateBlocks(config: TemplateConfigV1): string[] {
  if (config.layoutMode !== 'blocks' || !config.blocks) return [];
  const blocks = config.blocks;
  const errors: string[] = [];

  if (blocks.length > BLOCK_LIMITS.maxBlocks) {
    errors.push(`Maksimal ${BLOCK_LIMITS.maxBlocks} bagian`);
  }

  const coverCount = blocks.filter((b) => b.kind === 'cover').length;
  if (coverCount !== 1 || blocks[0]?.kind !== 'cover') {
    errors.push('Bagian Sampul harus ada dan paling atas');
  }

  const popups = blocks.filter((b) => b.kind === 'popup');
  if (popups.length > BLOCK_LIMITS.maxPopupBlocks) {
    errors.push(`Maksimal ${BLOCK_LIMITS.maxPopupBlocks} popup`);
  }
  if (popups.some((b) => b.hidden === true)) {
    errors.push('Popup tidak boleh disembunyikan');
  }

  let total = 0;
  const counts = new Map<CanvasWidgetKey, number>();
  let badFixed = false;
  let badMin = false;
  let badGroup = false;
  let badLibrary = false;
  let toggleCount = 0;
  let navCount = 0;
  for (const block of blocks) {
    total += block.elements.length;
    if (block.elements.length > BLOCK_LIMITS.maxElementsPerBlock) {
      errors.push(`Bagian "${block.label}" melebihi ${BLOCK_LIMITS.maxElementsPerBlock} elemen`);
    }
    for (const e of block.elements) {
      if (e.groupId !== undefined && (typeof e.groupId !== 'string' || !GROUP_ID_PATTERN.test(e.groupId))) {
        badGroup = true;
      }
      if (e.libraryKey !== undefined && (e.kind !== 'ornament' || !isKnownOrnamentLibraryKey(e.libraryKey))) {
        badLibrary = true;
      }
      if (e.interaction !== undefined) errors.push(...interactionErrors(e, config.renderRevision === 2 ? 2 : 1));
      if (e.kind === 'musicToggle') toggleCount += 1;
      else if (e.kind === 'navMenu') navCount += 1;
      errors.push(...navMusicErrors(e, config.renderRevision === 2 ? 2 : 1, block.kind));
      errors.push(...textStyleErrors(e, config.renderRevision === 2 ? 2 : 1));
      errors.push(...widgetStyleErrors(e, config.renderRevision === 2 ? 2 : 1));
      if (e.startHidden !== undefined && typeof e.startHidden !== 'boolean') {
        errors.push(`Pengaturan awal tersembunyi pada elemen "${e.label}" tidak valid`);
      }
      if (e.kind === 'widget' && e.widgetKey) {
        // Legacy rsvpQr renders as rsvp: count them as one widget.
        const key: CanvasWidgetKey = e.widgetKey === 'rsvpQr' ? 'rsvp' : e.widgetKey;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    if (block.height.mode === 'auto' && block.height.minPx !== undefined) {
      const m = block.height.minPx;
      if (!Number.isFinite(m) || m < BLOCK_LIMITS.fixedHeightMin || m > BLOCK_LIMITS.fixedHeightMax) badMin = true;
    }
    if (block.height.mode === 'fixed') {
      const px = block.height.px;
      if (
        typeof px !== 'number' ||
        !Number.isFinite(px) ||
        px < BLOCK_LIMITS.fixedHeightMin ||
        px > BLOCK_LIMITS.fixedHeightMax
      ) {
        badFixed = true;
      }
    }
  }
  if (total > BLOCK_LIMITS.maxElementsTotal) {
    errors.push(`Maksimal ${BLOCK_LIMITS.maxElementsTotal} elemen`);
  }
  for (const [key, n] of counts) {
    if (n > 1) errors.push(`Widget ${WIDGET_LABELS[key] ?? key} dipakai lebih dari sekali`);
  }
  errors.push(...navMusicCountErrors(toggleCount, navCount));
  errors.push(...sceneErrors(config));
  if (badFixed) {
    errors.push(`Tinggi tetap harus ${BLOCK_LIMITS.fixedHeightMin}–${BLOCK_LIMITS.fixedHeightMax} px`);
  }
  if (badGroup) {
    errors.push('Ada elemen dengan ID grup yang tidak valid. Pisahkan grupnya lalu kelompokkan lagi.');
  }
  if (badLibrary) {
    errors.push('Ada hiasan pustaka yang tidak dikenal. Hapus hiasan itu lalu tambahkan lagi dari panel Tambah.');
  }
  if (badMin) {
    errors.push(`Tinggi minimum bagian harus ${BLOCK_LIMITS.fixedHeightMin}–${BLOCK_LIMITS.fixedHeightMax} px`);
  }
  return errors;
}

export function blockLabel(block: StudioBlock): string {
  return block.label?.trim() || BLOCK_KIND_LABELS[block.kind];
}

/**
 * Returns true when a template/event design has no visible body elements yet
 * so Studio can ask for confirmation before publishing.
 */
export function isDesignMostlyEmpty(config: TemplateConfigV1): boolean {
  if (config.layoutMode === 'blocks') {
    const visibleBlocks = (config.blocks ?? []).filter((b) => !b.hidden);
    if (visibleBlocks.length === 0) return true;
    const totalElements = visibleBlocks.reduce((sum, b) => sum + b.elements.length, 0);
    if (totalElements === 0) return true;
    const bodyBlocks = visibleBlocks.filter((b) => b.kind !== 'cover' && b.kind !== 'popup');
    const bodyElements = bodyBlocks.reduce((sum, b) => sum + b.elements.length, 0);
    return bodyElements === 0;
  }
  return (config.sections ?? []).filter((s) => s.enabled).length === 0;
}
