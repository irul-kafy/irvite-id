'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { portalHome } from './portal-menu';
import { usePortal } from './portal-provider';

const WIDE = '(min-width: 1180px)';

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** The invitation beside the page. Phones open it on its own page, so nothing loads there. */
export function PreviewPane() {
  const { event, previewVersion } = usePortal();
  const isWide = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
  const [size, setSize] = useState<'hp' | 'laptop'>('hp');
  if (!isWide || !event.template) return null;

  const src = `${portalHome(event.id)}/pratinjau`;
  return (
    <aside className="pt-preview" aria-label="Pratinjau undangan">
      <div className="pt-preview__bar">
        <div role="group" aria-label="Ukuran pratinjau" className="pt-switch">
          {(['hp', 'laptop'] as const).map((key) => (
            <button key={key} type="button" aria-pressed={size === key} onClick={() => setSize(key)}>
              {key === 'hp' ? 'HP' : 'Laptop'}
            </button>
          ))}
        </div>
        <a href={src} target="_blank" rel="noopener">
          Buka penuh
        </a>
      </div>
      <div className={`pt-preview__frame pt-preview__frame--${size}`}>
        <iframe key={previewVersion} src={`${src}?v=${previewVersion}`} title={`Pratinjau ${event.title}`} />
      </div>
    </aside>
  );
}
