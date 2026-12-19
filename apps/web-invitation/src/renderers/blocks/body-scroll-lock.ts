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
