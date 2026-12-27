'use client';

import React, { useState } from 'react';
import type { PortalEvent } from './portal-api';
import { effectivePortalBanner, resolvePortalBanner } from './portal-banner';

/** Decorative scenic background inside the portal header bar. Hidden from screen readers. */
export function PortalBannerImage({
  template,
}: {
  template: PortalEvent['template'] | null | undefined;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const banner = effectivePortalBanner(resolvePortalBanner(template), failedSrc);

  return (
    <div className="prt-gb" aria-hidden="true">
      {banner ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={banner.src}
          alt=""
          aria-hidden="true"
          className={`prt-gb__img${banner.blur ? ' prt-gb__img--blur' : ''}`}
          onError={() => setFailedSrc(banner.src)}
        />
      ) : null}
    </div>
  );
}
