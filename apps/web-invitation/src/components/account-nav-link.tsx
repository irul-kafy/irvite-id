'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';

/** The marker says that this browser signed in; the server still checks the session itself. */
export const hasClientMarker = (cookie: string): boolean =>
  cookie.split(';').some((part) => part.trim() === 'irvite_client=1');

function subscribe(onChange: () => void) {
  window.addEventListener('focus', onChange);
  window.addEventListener('pageshow', onChange);
  return () => {
    window.removeEventListener('focus', onChange);
    window.removeEventListener('pageshow', onChange);
  };
}

function IconAccount() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

export function AccountNavLabel({ signedIn }: { signedIn: boolean }) {
  return (
    <>
      <IconAccount />
      <span>{signedIn ? 'Undangan Saya' : 'Masuk / Daftar'}</span>
    </>
  );
}

export function AccountNavLink({ id, className }: { id: string; className: string }) {
  const signedIn = useSyncExternalStore(
    subscribe,
    () => hasClientMarker(document.cookie),
    () => false,
  );
  return (
    <Link id={id} href={signedIn ? '/undangan-saya' : '/masuk'} className={className}>
      <AccountNavLabel signedIn={signedIn} />
    </Link>
  );
}
