import type { NormalizedBlock } from '../../utils/config-normalizer';

export type ScrollButtonAction = 'scroll-rsvp' | 'scroll-map';

const TARGETS: Record<ScrollButtonAction, { kind: string; widgets: string[] }> = {
  'scroll-rsvp': { kind: 'rsvp', widgets: ['rsvp', 'rsvpQr'] },
  'scroll-map': { kind: 'location', widgets: ['map'] },
};

/** First visible block of the matching kind, else first visible block holding the matching widget. */
export function findScrollTargetBlockId(
  blocks: NormalizedBlock[],
  action: ScrollButtonAction,
): string | null {
  const target = TARGETS[action];
  const visible = blocks.filter((b) => !b.hidden);
  const byKind = visible.find((b) => b.kind === target.kind);
  if (byKind) return byKind.id;
  const byWidget = visible.find((b) =>
    b.elements.some((el) => el.kind === 'widget' && el.widgetKey && target.widgets.includes(el.widgetKey)),
  );
  return byWidget ? byWidget.id : null;
}

export function scrollToBlockForAction(blocks: NormalizedBlock[], action: ScrollButtonAction): void {
  const id = findScrollTargetBlockId(blocks, action);
  if (!id) return;
  document.getElementById(`blk-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
