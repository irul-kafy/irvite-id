import type { NormalizedBlock } from '../../utils/config-normalizer';

/**
 * What a guest can ever see, as a fixpoint from the blocks they start in. A block is reachable when it
 * is a start block or a showable element of a reachable block opens it (`openPopup`). An element is
 * showable when it is rendered, sits in a reachable block and is either visible at load or a showable
 * toggle trigger lists it. Port of `guestReachability` in web-admin `persiapan-checks.ts`.
 */
export function showableFrom(blocks: readonly NormalizedBlock[], startIds: Iterable<string>): Set<string> {
  const popupIds = new Set(blocks.filter((b) => b.kind === 'popup' && !b.hidden).map((b) => b.id));
  const reachable = new Set(startIds);
  const showable = new Set<string>();
  const toggled = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const block of blocks) {
      if (block.hidden || !reachable.has(block.id)) continue;
      for (const e of block.elements) {
        if (e.hidden || showable.has(e.id)) continue;
        if (e.startHidden && !toggled.has(e.id)) continue;
        showable.add(e.id);
        grew = true;
        const it = e.interaction;
        if (it?.action === 'openPopup' && it.popupBlockId && popupIds.has(it.popupBlockId)) {
          reachable.add(it.popupBlockId);
        } else if (it?.action === 'toggleElements') {
          for (const id of it.targetIds ?? []) toggled.add(id);
        }
      }
    }
  }
  return showable;
}

/** A jump opens the cover first when it is closed (runInteraction), so it counts as an opener when it has a target. */
function opensCover(it: { action: string; blockId?: string }): boolean {
  return it.action === 'openInvitation' || (it.action === 'jumpToBlock' && !!it.blockId);
}

/**
 * True when the cover has an element a guest can press to open the invitation. Twin of web-admin
 * `hasOpenCoverButton` (persiapan-checks.ts): both must change together so the studio and the guest
 * page agree on when the default "Buka Undangan" button is needed (Fase E4).
 * Revision 2: an `openInvitation` interaction wins over `buttonAction`; with no interaction a button with
 * `open-cover` counts. A `startHidden` opener counts only when something the guest can press shows it.
 * Revision 1 only counts the legacy `open-cover` button.
 */
export function coverHasOpener(blocks: readonly NormalizedBlock[], revision: 1 | 2): boolean {
  const cover = blocks.find((b) => b.kind === 'cover');
  if (!cover) return false;
  const interactionsRun = revision === 2;
  const showable = interactionsRun ? showableFrom(blocks, [cover.id]) : undefined;
  return cover.elements.some((e) => {
    if (e.hidden) return false;
    if (showable && e.startHidden && !showable.has(e.id)) return false;
    if (interactionsRun && e.interaction) return opensCover(e.interaction);
    return e.kind === 'button' && e.buttonAction === 'open-cover';
  });
}
