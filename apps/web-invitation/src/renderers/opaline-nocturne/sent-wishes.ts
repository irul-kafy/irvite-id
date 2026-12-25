import type { Wish } from './types';

/** The wishes sent on this page, newest first, before the ones the server gave. */
export function withSentWishes(sent: readonly Wish[], items: readonly Wish[]): Wish[] {
  const ids = new Set(sent.map((wish) => wish.id));
  return [...sent, ...items.filter((wish) => !ids.has(wish.id))];
}
