/**
 * A drag released outside the dragged element (a size at its limit, a rotate handle) still ends in a
 * click, fired on whatever lies behind, which would select that instead. Call this on pointer up of a
 * real drag: it stops that one click, and gives up right after when none comes.
 */
export function swallowNextClick(target: EventTarget): void {
  const swallow = (event: Event) => event.stopPropagation();
  target.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => target.removeEventListener('click', swallow, { capture: true }), 0);
}
