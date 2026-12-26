'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Redirects legacy hash links that browsers never send to the server:
 * #katalog -> /design, #paket -> /harga, #cara-kerja -> scroll smoothly to section.
 */
export function LandingHashRedirect() {
  const router = useRouter();

  useEffect(() => {
    const hash = window.location.hash.toLowerCase();
    if (hash === '#katalog') {
      router.replace('/design');
    } else if (hash === '#paket') {
      router.replace('/harga');
    } else if (hash === '#cara-kerja') {
      const target = document.getElementById('cara-kerja');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [router]);

  return null;
}
