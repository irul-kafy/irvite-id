/**
 * Session-scoped clipboard for Template Studio (Fase C1.6).
 * Persists copied CanvasElements in sessionStorage so copy/paste works across
 * blocks AND across templates opened in the same browser session.
 */

import type { CanvasElement, CanvasElementKind, TemplateConfigV1 } from './template-studio-model';
import { fontSizeRange, TEXT_STYLE_FIELDS } from './text-style';
import { newId, remapToggleTargets, widgetsInUse } from './studio-blocks';
import { MUSIC_LIMITS, countKind } from './nav-music-rules';

export const CLIPBOARD_STORAGE_KEY = 'irvite_studio_clipboard_v1';

const POSITION_MIN_PX = -200;
const POSITION_MAX_PX = 2600;
const clampPos = (v: number): number =>
  Math.min(POSITION_MAX_PX, Math.max(POSITION_MIN_PX, Math.round(v) + 0));

interface ClipboardPayload {
  version: 1;
  /** Template the elements were copied from; asset orders only make sense there. */
  sourceTemplateId?: string;
  elements: CanvasElement[];
}

export interface ClipboardContents {
  elements: CanvasElement[];
  /** null for payloads written before the source was recorded. */
  sourceTemplateId: string | null;
}

const ELEMENT_KINDS: ReadonlySet<CanvasElementKind> = new Set<CanvasElementKind>([
  'text',
  'photoFrame',
  'button',
  'divider',
  'ornament',
  'widget',
  'shape',
  'gradientOverlay',
  'video',
  'musicToggle',
  'navMenu',
]);

const isFiniteNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);

function isValidElementShape(item: unknown): item is CanvasElement {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    typeof r.kind === 'string' &&
    ELEMENT_KINDS.has(r.kind as CanvasElementKind) &&
    typeof r.label === 'string' &&
    (r.scope === 'cover' || r.scope === 'page') &&
    isFiniteNum(r.x) &&
    isFiniteNum(r.y) &&
    isFiniteNum(r.width) &&
    (r.zIndex === undefined || isFiniteNum(r.zIndex)) &&
    (r.opacity === undefined || isFiniteNum(r.opacity))
  );
}

export function serializeClipboardElements(elements: readonly CanvasElement[], sourceTemplateId?: string): string {
  const payload: ClipboardPayload = {
    version: 1,
    ...(sourceTemplateId ? { sourceTemplateId } : {}),
    elements: elements.map((el) => ({ ...el })),
  };
  return JSON.stringify(payload);
}

export function parseClipboard(raw: string | null): ClipboardContents {
  const empty: ClipboardContents = { elements: [], sourceTemplateId: null };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return empty;
    const record = parsed as Record<string, unknown>;
    if (record.version !== 1 || !Array.isArray(record.elements)) return empty;
    const out: CanvasElement[] = [];
    for (const item of record.elements) {
      if (isValidElementShape(item)) out.push({ ...item });
      if (out.length >= 40) break;
    }
    const source = record.sourceTemplateId;
    const sourceTemplateId = typeof source === 'string' && source.length > 0 && source.length <= 120 ? source : null;
    return { elements: out, sourceTemplateId };
  } catch {
    return empty;
  }
}

export function parseClipboardElements(raw: string | null): CanvasElement[] {
  return parseClipboard(raw).elements;
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function copyElementsToSession(
  elements: readonly CanvasElement[],
  storage?: Storage,
  sourceTemplateId?: string,
): number {
  if (elements.length === 0) return 0;
  const target = resolveStorage(storage);
  if (!target) return 0;
  try {
    target.setItem(CLIPBOARD_STORAGE_KEY, serializeClipboardElements(elements, sourceTemplateId));
    return elements.length;
  } catch {
    return 0;
  }
}

export function readClipboardFromSession(storage?: Storage): ClipboardContents {
  const target = resolveStorage(storage);
  if (!target) return { elements: [], sourceTemplateId: null };
  try {
    return parseClipboard(target.getItem(CLIPBOARD_STORAGE_KEY));
  } catch {
    return { elements: [], sourceTemplateId: null };
  }
}

export function readElementsFromSession(storage?: Storage): CanvasElement[] {
  return readClipboardFromSession(storage).elements;
}

/** True when the element shows one of the template's own uploaded files (photo, video, ornament). */
export function usesTemplateAsset(el: CanvasElement): boolean {
  return (
    (el.kind === 'photoFrame' && el.imageAssetOrder !== undefined) ||
    (el.kind === 'video' && el.videoAssetOrder !== undefined) ||
    (el.kind === 'ornament' && el.assetOrder !== undefined)
  );
}

export interface PreparePasteOptions {
  offsetPx: number;
  /** Pasting into another template than the one copied from: asset-bound elements are skipped. */
  crossTemplate: boolean;
}

export interface PreparedPaste {
  elements: CanvasElement[];
  /** Singleton widgets already present in the target. */
  skippedWidgets: number;
  /** Photos/videos/ornaments that point at the source template's files. */
  skippedAssets: number;
  /** `jumpToBlock`, `openPopup` and `toggleElements` links removed on a cross-template paste (their targets are not in this template). A pasted menu loses its items and counts here too. */
  skippedLinks: number;
  /** Menus and music buttons left out: revision 1 target, a second menu, or a fourth music button (Fase D3). */
  skippedNavMusic: number;
}

/**
 * Clones clipboard elements for pasting into `existingConfig`:
 * - assigns fresh unique element ids;
 * - remaps any `groupId` to a fresh group id so copied groups stay grouped without colliding;
 * - skips singleton widgets that already exist in `existingConfig`;
 * - offsets free elements by `offsetPx` (clamped to API bounds).
 */
export function preparePastedElements(
  source: readonly CanvasElement[],
  existingConfig: TemplateConfigV1,
  offsetPx = 16,
): CanvasElement[] {
  return preparePaste(source, existingConfig, { offsetPx, crossTemplate: false }).elements;
}

/**
 * Same as `preparePastedElements`, plus: asset-bound elements are skipped on a cross-template
 * paste (their asset order would silently point at another file), pasted elements are
 * never hidden, and the skipped counts are reported for the toast.
 */
export function preparePaste(
  source: readonly CanvasElement[],
  existingConfig: TemplateConfigV1,
  opts: PreparePasteOptions,
): PreparedPaste {
  const { offsetPx, crossTemplate } = opts;
  const revision1Target = existingConfig.renderRevision !== 2;
  const usedWidgets = new Set(widgetsInUse(existingConfig));
  const groupRemap = new Map<string, string>();
  const out: CanvasElement[] = [];
  const idRemap = new Map<string, string>();
  let skippedWidgets = 0;
  let skippedAssets = 0;
  let skippedLinks = 0;
  let skippedNavMusic = 0;
  let toggleCount = countKind(existingConfig, 'musicToggle');
  let navCount = countKind(existingConfig, 'navMenu');

  for (const el of source) {
    if (el.kind === 'navMenu' || el.kind === 'musicToggle') {
      const full = el.kind === 'navMenu' ? navCount >= 1 : toggleCount >= MUSIC_LIMITS.maxToggles;
      if (revision1Target || full) {
        skippedNavMusic += 1;
        continue;
      }
      if (el.kind === 'navMenu') navCount += 1;
      else toggleCount += 1;
    }
    if (crossTemplate && usesTemplateAsset(el)) {
      skippedAssets += 1;
      continue;
    }
    if (el.kind === 'widget' && el.widgetKey) {
      const normalizedKey = el.widgetKey === 'rsvpQr' ? 'rsvp' : el.widgetKey;
      if (
        (revision1Target && normalizedKey === 'eventDetails') ||
        usedWidgets.has(el.widgetKey) ||
        usedWidgets.has(normalizedKey)
      ) {
        skippedWidgets += 1;
        continue;
      }
      usedWidgets.add(el.widgetKey);
      usedWidgets.add(normalizedKey);
    }

    let nextGroupId = el.groupId;
    if (nextGroupId) {
      const mapped = groupRemap.get(nextGroupId) ?? newId('grp');
      groupRemap.set(nextGroupId, mapped);
      nextGroupId = mapped;
    }

    const isFree = (el.positionMode ?? 'free') === 'free';
    const cloned: CanvasElement = {
      ...el,
      id: newId('el'),
      x: isFree ? clampPos((el.x ?? 0) + offsetPx) : el.x,
      y: isFree ? clampPos((el.y ?? 0) + offsetPx) : el.y,
    };
    if (revision1Target) {
      for (const field of TEXT_STYLE_FIELDS) delete cloned[field];
      delete cloned.widgetStyle;
      if (cloned.fontSizePx !== undefined) {
        const { min, max } = fontSizeRange(1);
        cloned.fontSizePx = Math.min(max, Math.max(min, cloned.fontSizePx));
      }
    }
    if (nextGroupId) cloned.groupId = nextGroupId;
    else delete cloned.groupId;
    delete cloned.hidden;
    const action = cloned.interaction?.action;
    if (crossTemplate && cloned.kind === 'navMenu') {
      // Its items point at blocks of another template.
      cloned.navItems = [];
      skippedLinks += 1;
    }
    if (crossTemplate && (action === 'jumpToBlock' || action === 'openPopup' || action === 'toggleElements')) {
      delete cloned.interaction;
      skippedLinks += 1;
    }
    idRemap.set(el.id, cloned.id);
    out.push(cloned);
  }
  // Same template: a toggle target that was copied along points at its copy; others keep their ids.
  remapToggleTargets(out, idRemap);
  return { elements: out, skippedWidgets, skippedAssets, skippedLinks, skippedNavMusic };
}
