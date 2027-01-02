'use client';

import { createContext } from 'react';

/**
 * The element a design scrolls in when it is not the whole window: the phone, tablet or laptop frame of the
 * demo. Null on invitations and in iframes, where the window itself is the screen.
 */
export const PageFrameContext = createContext<HTMLElement | null>(null);

type FrameBox = Pick<
  HTMLElement,
  'clientWidth' | 'clientHeight' | 'offsetWidth' | 'scrollTop' | 'scrollHeight'
> & { getBoundingClientRect(): { top: number; width: number } };

interface WindowBox {
  innerWidth: number;
  innerHeight: number;
  scrollY: number;
  document: { documentElement: { scrollHeight: number } };
}

/** The screen a design is laid out for; null while the frame has no size. */
export function frameSize(frame: FrameBox | null, win: WindowBox): { width: number; height: number } | null {
  if (!frame) return { width: win.innerWidth, height: win.innerHeight };
  const { clientWidth: width, clientHeight: height } = frame;
  return width > 0 && height > 0 ? { width, height } : null;
}

/** Where a box sits on that screen. The demo shows its frame zoomed out, so the distance is scaled back. */
export function placeInFrame(
  rect: { top: number; bottom: number },
  frame: FrameBox | null,
): { top: number; bottom: number } {
  if (!frame) return { top: rect.top, bottom: rect.bottom };
  const outer = frame.getBoundingClientRect();
  const zoom = outer.width / frame.offsetWidth || 1;
  return { top: (rect.top - outer.top) / zoom, bottom: (rect.bottom - outer.top) / zoom };
}

/** Whether the guest has reached the end of a page that scrolls. */
export function pageEnd(frame: FrameBox | null, win: WindowBox): boolean {
  const total = frame ? frame.scrollHeight : win.document.documentElement.scrollHeight;
  const screen = frame ? frame.clientHeight : win.innerHeight;
  const scrolled = frame ? frame.scrollTop : win.scrollY;
  return total - screen > 2 && total - (scrolled + screen) <= 2;
}
