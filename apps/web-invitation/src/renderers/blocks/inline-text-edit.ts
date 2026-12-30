import type { NormalizedBlockElement } from '../../utils/config-normalizer';

export const MAX_INLINE_TEXT_LENGTH = 500;

export function isInlineEditableElement(
  el: Pick<NormalizedBlockElement, 'kind' | 'bindingKey'>,
): boolean {
  if (el.kind === 'button') return true;
  if (el.kind === 'text') {
    return !el.bindingKey || el.bindingKey === 'none';
  }
  return false;
}

export function canStartInlineTextEdit(ctx: {
  isPreview: boolean;
  locked: boolean;
  layoutLocked: boolean;
  selectedCount: number;
  element: Pick<NormalizedBlockElement, 'kind' | 'bindingKey'>;
}): boolean {
  if (!ctx.isPreview || ctx.locked || ctx.layoutLocked) return false;
  if (ctx.selectedCount > 1) return false;
  return isInlineEditableElement(ctx.element);
}

/**
 * Returns the new text to commit, or null when unchanged or empty (for buttons).
 * Buttons are kept single-line and trimmed; text elements preserve newlines.
 */
export function normalizeInlineTextCommit(
  draft: string,
  original: string | undefined,
  kind: 'text' | 'button',
): string | null {
  const capped = draft.slice(0, MAX_INLINE_TEXT_LENGTH);
  const next =
    kind === 'button'
      ? capped.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
      : capped;
  if (kind === 'button' && !next) return null;
  if (next === (original ?? '')) return null;
  return next;
}

export function isDoubleTap(
  lastTapAt: number,
  now: number,
  maxIntervalMs = 320,
): boolean {
  if (lastTapAt <= 0 || now < lastTapAt) return false;
  return now - lastTapAt <= maxIntervalMs;
}
