'use client';

import { useEffect, useState, type RefObject } from 'react';
import { fitScale, type StudioDevice } from '../../utils/studio-layout';

/** Scale that fits the device frame into the observed stage element. */
export function useFitScale(
  stageRef: RefObject<HTMLElement | null>,
  device: StudioDevice,
  isMobile = false,
  tryMode = false,
): number {
  const [scale, setScale] = useState(0.6);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const next = Number(fitScale({ w: rect.width, h: rect.height }, device, { isMobile, tryMode }).toFixed(4));
      setScale((prev) => (prev === next ? prev : next));
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stageRef, device, isMobile, tryMode]);

  return scale;
}
