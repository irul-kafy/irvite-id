import type React from 'react';
import type { NormalizedBlockElement } from '../../utils/config-normalizer';

export interface MotionClasses {
  enter: string | null;
  loop: string | null;
  style: React.CSSProperties;
}

type MotionFields = Pick<
  NormalizedBlockElement,
  'enterTrigger' | 'enterEffect' | 'enterDelaySec' | 'animation' | 'durationSec'
>;

/**
 * Class names and timing for an element's Gerak settings. Revision 1 never
 * animates (normalized defaults would otherwise move old pages).
 */
export function motionClasses(el: MotionFields, revision: 1 | 2): MotionClasses {
  if (revision !== 2) return { enter: null, loop: null, style: {} };
  const style: React.CSSProperties = {};
  let enter: string | null = null;
  let loop: string | null = null;
  if (el.enterTrigger !== 'off' && el.enterEffect !== 'none') {
    enter = `gt-enter gt-enter--${el.enterEffect}`;
    style.animationDelay = `${el.enterDelaySec}s`;
  }
  if (el.animation !== 'none') {
    loop = `gt-anim-layer--${el.animation}`;
    style.animationDuration = `${el.durationSec}s`;
  }
  return { enter, loop, style };
}

/**
 * State class for the enter wrapper. Server HTML is never hidden: the hidden
 * "armed" state only exists after mount, and never in the studio preview.
 */
export function enterStateClass(s: { armed: boolean; isPreview: boolean; playing: boolean }): string {
  if (s.playing) return ' gt-enter--play';
  return s.armed && !s.isPreview ? ' gt-enter--armed' : '';
}
