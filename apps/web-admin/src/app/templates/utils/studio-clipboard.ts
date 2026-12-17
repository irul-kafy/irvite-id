/**
 * Session-scoped clipboard for Template Studio (Fase C1.6).
 * Persists copied CanvasElements in sessionStorage so copy/paste works across
 * blocks AND across templates opened in the same browser session.
 */

import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';
import { newId, widgetsInUse } from './studio-blocks';

export const CLIPBOARD_STORAGE_KEY = 'irvite_studio_clipboard_v1';

const POSITION_MIN_PX = -200;
const POSITION_MAX_PX = 2600;
const clampPos = (v: number): number =>
  Math.min(POSITION_MAX_PX, Math.max(POSITION_MIN_PX, Math.round(v) + 0));

interface ClipboardPayload {
  version: 1;
  elements: CanvasElement[];
}

function isValidElementShape(item: unknown): item is CanvasElement {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    typeof r.kind === 'string' &&
    typeof r.label === 'string' &&
    (r.scope === 'cover' || r.scope === 'page')
  );
}

export function serializeClipboardElements(elements: readonly CanvasElement[]): string {
  const payload: ClipboardPayload = {
    version: 1,
    elements: elements.map((el) => ({ ...el })),
  };
  return JSON.stringify(payload);
}

export function parseClipboardElements(raw: string | null): CanvasElement[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return [];
    const record = parsed as Record<string, unknown>;
    if (record.version !== 1 || !Array.isArray(record.elements)) return [];
    const out: CanvasElement[] = [];
    for (const item of record.elements) {
      if (isValidElementShape(item)) out.push({ ...item });
      if (out.length >= 40) break;
    }
    return out;
  } catch {
    return [];
  }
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
): number {
  if (elements.length === 0) return 0;
  const target = resolveStorage(storage);
  if (!target) return 0;
  try {
    target.setItem(CLIPBOARD_STORAGE_KEY, serializeClipboardElements(elements));
    return elements.length;
  } catch {
    return 0;
  }
}

export function readElementsFromSession(storage?: Storage): CanvasElement[] {
  const target = resolveStorage(storage);
  if (!target) return [];
  try {
    return parseClipboardElements(target.getItem(CLIPBOARD_STORAGE_KEY));
  } catch {
    return [];
  }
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
  const usedWidgets = new Set(widgetsInUse(existingConfig));
  const groupRemap = new Map<string, string>();
  const out: CanvasElement[] = [];

  for (const el of source) {
    if (el.kind === 'widget' && el.widgetKey) {
      const normalizedKey = el.widgetKey === 'rsvpQr' ? 'rsvp' : el.widgetKey;
      if (
        normalizedKey === 'eventDetails' ||
        usedWidgets.has(el.widgetKey) ||
        usedWidgets.has(normalizedKey)
      ) {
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
    if (nextGroupId) cloned.groupId = nextGroupId;
    else delete cloned.groupId;
    out.push(cloned);
  }
  return out;
}
