/**
 * Commit rules for inspector number boxes. Pure.
 * While typing, only a complete in-range value is committed (a partial "3" on the way to
 * "300" must not be clamped up to the minimum); on blur / Enter the draft is clamped.
 */

function parse(text: string): number | null {
  if (text.trim() === '') return null;
  const n = Number(text);
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** Value to commit while typing, or null to wait. */
export function liveNumberCommit(text: string, min: number, max: number): number | null {
  const n = parse(text);
  return n !== null && n >= min && n <= max ? n : null;
}

/** Value to commit when editing ends: the clamped draft, or `current` when it is not a number. */
export function finalNumberCommit(text: string, min: number, max: number, current: number): number {
  const n = parse(text);
  return n === null ? current : Math.min(max, Math.max(min, n));
}
