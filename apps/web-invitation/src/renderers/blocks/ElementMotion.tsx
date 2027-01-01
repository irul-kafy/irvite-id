'use client';

import React, { useContext, useEffect, useRef, useState } from 'react';
import type { NormalizedBlockElement } from '../../utils/config-normalizer';
import { enterStateClass, motionClasses } from './motion';
import { SceneSeenContext } from './SceneStage';

export interface ElementMotionProps {
  el: NormalizedBlockElement;
  revision: 1 | 2;
  isOpened: boolean;
  isCoverBlock: boolean;
  /** Studio preview: never hide elements before they play. */
  isPreview?: boolean;
  children: React.ReactNode;
}

/**
 * Structure: (positioned box, owned by caller) > div.enter > div.loop > content.
 * Motion transforms live on the inner divs so they never fight rotation/handles.
 * Replay in the studio remounts the whole renderer (preview page keys on the nonce).
 */
export function ElementMotion({ el, revision, isOpened, isCoverBlock, isPreview = false, children }: ElementMotionProps) {
  const m = motionClasses(el, revision);
  const enterRef = useRef<HTMLDivElement>(null);
  // Inside a live Panggung 3D an element enters when the camera first shows it, whatever its trigger.
  const sceneSeen = useContext(SceneSeenContext);
  const [inView, setInView] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => setArmed(true), []);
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
      { threshold: 0 },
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

  const playing = sceneSeen !== null ? sceneSeen : scroll ? inView : isCoverBlock || isOpened;
  const enterStyle = {
    animationDelay: m.style.animationDelay,
    '--gt-enter-dur': m.style['--gt-enter-dur'],
    '--gt-enter-dist': m.style['--gt-enter-dist'],
  } as React.CSSProperties;
  return (
    <div
      ref={enterRef}
      className={`${m.enter}${enterStateClass({ armed, isPreview, playing })}`}
      style={enterStyle}
    >
      {loopNode}
    </div>
  );
}
