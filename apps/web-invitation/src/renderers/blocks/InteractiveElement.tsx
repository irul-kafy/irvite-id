'use client';

import React, { useEffect, useState } from 'react';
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
  /** `target` is the pressed wrapper (focus returns to it, or to the button inside, after a popup). */
  onTrigger(target: HTMLElement): void;
  children: React.ReactNode;
}

type MatchMediaFn = (query: string) => { matches: boolean };

/**
 * Whether to mark the press effect as running. Under reduced motion the CSS plays no animation,
 * so `animationend` would never clear the class; don't set it at all then.
 */
export function shouldRunPressEffect(
  interaction: NormalizedInteraction,
  matchMedia: MatchMediaFn | undefined = typeof window !== 'undefined' && window.matchMedia
    ? (q) => window.matchMedia(q)
    : undefined,
): boolean {
  if (!interaction.pressEffect || interaction.pressEffect === 'none') return false;
  return !(matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

/**
 * Click/keyboard/press wrapper for an element with an interaction. Sits inside the positioned
 * box (so rotation and flip apply to it) and outside `ElementMotion` (so the press transform
 * never fights the motion transforms). The inert and live forms share one root `div`.
 */
export function InteractiveElement({ interaction, live, label, nativeButton = false, onTrigger, children }: InteractiveElementProps) {
  const [effectRunning, setEffectRunning] = useState(false);
  // Backstop: if `animationend` never arrives (element hidden mid-run, CSS overridden), clear it.
  useEffect(() => {
    if (!effectRunning) return;
    const timer = setTimeout(() => setEffectRunning(false), 1000);
    return () => clearTimeout(timer);
  }, [effectRunning]);

  if (!live) return <div className="gt-interact">{children}</div>;

  const trigger = (target: HTMLElement) => {
    if (shouldRunPressEffect(interaction)) setEffectRunning(true);
    onTrigger(target);
  };
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => trigger(e.currentTarget);
  const className = `${pressClassNames(interaction)}${effectRunning ? ' gt-pressfx-run' : ''}`;
  // Child animations (motion loops) bubble `animationend` too; only our own effect ends the run.
  const onAnimationEnd = (e: React.AnimationEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) setEffectRunning(false);
  };

  if (nativeButton) {
    return (
      <div className={className} onClick={onClick} onAnimationEnd={onAnimationEnd}>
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
      onClick={onClick}
      onAnimationEnd={onAnimationEnd}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          trigger(e.currentTarget);
        } else if (e.key === ' ') {
          // Space activates on release, like a native button; stop the page from scrolling.
          e.preventDefault();
        }
      }}
      onKeyUp={(e) => {
        if (e.target === e.currentTarget && e.key === ' ') {
          e.preventDefault();
          trigger(e.currentTarget);
        }
      }}
    >
      {children}
    </div>
  );
}
