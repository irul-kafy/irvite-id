'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { NormalizedBlockElement } from '../../utils/config-normalizer';
import { motionClasses } from './motion';

export interface ElementMotionProps {
  el: NormalizedBlockElement;
  revision: 1 | 2;
  isOpened: boolean;
  isCoverBlock: boolean;
  children: React.ReactNode;
}

/**
 * Structure: (positioned box, owned by caller) > div.enter > div.loop > content.
 * Motion transforms live on the inner divs so they never fight rotation/handles.
 * Replay in the studio remounts the whole renderer (preview page keys on the nonce).
 */
export function ElementMotion({ el, revision, isOpened, isCoverBlock, children }: ElementMotionProps) {
  const m = motionClasses(el, revision);
  const enterRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const scroll = m.enter !== null && el.enterTrigger === 'scroll';

  useEffect(() => {
    if (!scroll) return;
    const node = enterRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [scroll]);

  if (m.enter === null && m.loop === null) return <>{children}</>;

  const loopNode =
    m.loop === null ? (
      children
    ) : (
      <div className={`gt-blk-loop ${m.loop}`} style={{ animationDuration: m.style.animationDuration }}>
        {children}
      </div>
    );
  if (m.enter === null) return <>{loopNode}</>;

  const playing = scroll ? inView : isCoverBlock || isOpened;
  return (
    <div
      ref={enterRef}
      className={`${m.enter}${playing ? ' gt-enter--play' : ''}`}
      style={{ animationDelay: m.style.animationDelay }}
    >
      {loopNode}
    </div>
  );
}
