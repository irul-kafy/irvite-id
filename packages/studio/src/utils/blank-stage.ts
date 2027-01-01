/** What sits on the canvas around the phone but is not empty: the phone with its toolbar, the section list, zoom. */
const OCCUPIED = '.sx-frame-slot, .sx-secrail, .sx-zoom';

export function isBlankStage(target: Element | null): boolean {
  return target !== null && target.closest(OCCUPIED) === null;
}

/**
 * Click on the empty canvas. The press has to start there too: letting go outside after dragging in the
 * toolbar also ends in a click on the canvas, and must not drop the selection.
 */
export function createBlankPress() {
  let pressed = false;
  return {
    down(target: Element | null): void {
      pressed = isBlankStage(target);
    },
    click(target: Element | null): boolean {
      const hit = pressed && isBlankStage(target);
      pressed = false;
      return hit;
    },
  };
}
