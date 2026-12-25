'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface StudioToast {
  text: string;
  type: 'success' | 'error';
}

const TOAST_MS = 3500;

/** The studio's error banner and its short toast. */
export function useStudioNotices() {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<StudioToast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMessage(null), TOAST_MS);
  }, []);

  return { errorMessage, setErrorMessage, toastMessage, showToast };
}

/** The browser asks before a tab with unsaved work closes. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);
}
