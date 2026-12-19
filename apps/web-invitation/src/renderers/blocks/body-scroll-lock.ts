/**
 * Shared, ref-counted page scroll lock (popup sheet, photo viewer). Each holder gets its own release
 * function; the value from before the first lock comes back only when the last holder releases, so
 * unmounting several holders in one commit never leaves the page stuck on `overflow: hidden`.
 */
interface ScrollLockBody {
  style: { overflow: string };
}

const locks = new WeakMap<ScrollLockBody, { count: number; previous: string }>();

export function lockBodyScroll(body: ScrollLockBody): () => void {
  let state = locks.get(body);
  if (!state) {
    state = { count: 0, previous: body.style.overflow };
    locks.set(body, state);
    body.style.overflow = 'hidden';
  }
  state.count += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = locks.get(body);
    if (!current) return;
    current.count -= 1;
    if (current.count > 0) return;
    locks.delete(body);
    body.style.overflow = current.previous;
  };
}

/** Minimal DOM surface for `inertSiblings`, so it can be unit tested without a browser. */
interface InertNode {
  inert: boolean;
  matches?(selector: string): boolean;
}

interface InertSheet extends InertNode {
  parentElement: { children: ArrayLike<object> } | null;
}

const inertHolds = new WeakMap<InertNode, { count: number; previous: boolean }>();

/** Live regions stay outside `inert` so toasts raised from inside the sheet are still announced. */
const LIVE_REGION_SELECTOR = '[aria-live], [role="status"], [role="alert"]';

/**
 * Makes the page behind a modal sheet inert (Fase D2): every sibling of `sheet` except live regions.
 * Ref-counted per node like the scroll lock: a node's own `inert` value comes back only when its last
 * holder releases, and releasing twice is a no-op. Portals on `document.body` (the photo viewer) are
 * not siblings, so they stay interactive.
 */
export function inertSiblings(sheet: InertSheet): () => void {
  const held: InertNode[] = [];
  const siblings = sheet.parentElement ? Array.from(sheet.parentElement.children) : [];
  for (const raw of siblings) {
    // Only nodes that support `inert` (HTML elements); the sheet and live regions stay as they are.
    if (raw === sheet || !('inert' in raw)) continue;
    const node = raw as InertNode;
    if (node.matches?.(LIVE_REGION_SELECTOR)) continue;
    let state = inertHolds.get(node);
    if (!state) {
      state = { count: 0, previous: node.inert };
      inertHolds.set(node, state);
      node.inert = true;
    }
    state.count += 1;
    held.push(node);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const node of held) {
      const state = inertHolds.get(node);
      if (!state) continue;
      state.count -= 1;
      if (state.count > 0) continue;
      inertHolds.delete(node);
      node.inert = state.previous;
    }
  };
}
