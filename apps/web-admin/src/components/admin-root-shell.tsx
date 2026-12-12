'use client';

import { useLayoutEffect, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import AdminShell from './admin-shell';
import { isStudioRoute } from '../app/templates/utils/studio-layout';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export default function AdminRootShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Initialize theme synchronously before browser paint, without script tag in JSX
  useIsomorphicLayoutEffect(() => {
    try {
      const stored = localStorage.getItem('irvite-theme');
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (stored === 'dark' || (!stored && prefersDark)) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch {
      // ignore
    }
  }, []);

  // /login, public gateway/ticketing routes, and standalone full-screen preview/studio routes render independently without the admin sidebar and header shell
  if (
    pathname === '/login' ||
    isStudioRoute(pathname ?? '') ||
    pathname?.startsWith('/gateway') ||
    pathname?.startsWith('/tiket') ||
    pathname?.startsWith('/partnership') ||
    pathname?.endsWith('/preview') ||
    (pathname?.includes('/templates/') && pathname?.includes('/preview'))
  ) {
    return <>{children}</>;
  }

  return <AdminShell>{children}</AdminShell>;
}
