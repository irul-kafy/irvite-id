'use client';

import React, { useState } from 'react';
import type { NormalizedInteraction } from '../../utils/config-normalizer';
import { pressClassNames } from './interaction-actions';

export interface InteractiveElementProps {
  interaction: NormalizedInteraction;
  /** False in the studio while Coba is off: the wrapper is inert so a click only selects. */
  live: boolean;
  /** Accessible name (ignored for `nativeButton`, whose own text names it). */
  label: string;
  /** The content is already a `<button>`: no role/tabindex on top (no nested interactives). */
  nativeButton?: boolean;
  onTrigger(): void;
  children: React.ReactNode;
}

/**
 * Click/keyboard/press wrapper for an element with an interaction. Sits inside the positioned
 * box (so rotation and flip apply to it) and outside `ElementMotion` (so the press transform
 * never fights the motion transforms). The wrapper is always rendered, live or not, so toggling
 * Coba never remounts the element.
 */
export function InteractiveElement({ interaction, live, label, nativeButton = false, onTrigger, children }: InteractiveElementProps) {
  const [effectRunning, setEffectRunning] = useState(false);

  if (!live) return <div className="gt-interact">{children}</div>;

  const hasEffect = Boolean(interaction.pressEffect && interaction.pressEffect !== 'none');
  const trigger = () => {
    if (hasEffect) setEffectRunning(true);
    onTrigger();
  };
  const className = `${pressClassNames(interaction)}${effectRunning ? ' gt-pressfx-run' : ''}`;
  // Child animations (motion loops) bubble `animationend` too; only our own effect ends the run.
  const onAnimationEnd = (e: React.AnimationEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) setEffectRunning(false);
  };

  if (nativeButton) {
    return (
      <div className={className} onClick={trigger} onAnimationEnd={onAnimationEnd}>
        {children}
      </div>
    );
  }

  return (
    <div
      className={className}
      role="button"
      tabIndex={0}
      aria-label={label}
      onClick={trigger}
      onAnimationEnd={onAnimationEnd}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          trigger();
        } else if (e.key === ' ') {
          // Space activates on release, like a native button; stop the page from scrolling.
          e.preventDefault();
        }
      }}
      onKeyUp={(e) => {
        if (e.target === e.currentTarget && e.key === ' ') {
          e.preventDefault();
          trigger();
        }
      }}
    >
      {children}
    </div>
  );
}
