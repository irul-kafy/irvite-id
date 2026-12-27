'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** Width above which studio.css shows the right inspector (keep in sync with its media query). */
export const INSPECTOR_MIN_WIDTH_QUERY = '(min-width: 900px)';

/** Live result of a CSS media query; `serverValue` before hydration. */
export function useMediaQuery(query: string, serverValue = true): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}
