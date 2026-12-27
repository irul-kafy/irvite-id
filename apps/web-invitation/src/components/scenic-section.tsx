import React from 'react';

const SCENIC_ASSETS = {
  joglo: '/templates/sekar-kedaton/joglo-courtyard.webp',
  ranah: '/templates/ranah-cinta/ranah-landscape.webp',
} as const;

export function ScenicSection({
  variant,
  children,
}: {
  variant: keyof typeof SCENIC_ASSETS;
  children: React.ReactNode;
}) {
  return (
    <section className={`pub-scenic pub-scenic--${variant}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="pub-scenic__bg"
        src={SCENIC_ASSETS[variant]}
        alt=""
        loading="lazy"
        decoding="async"
      />
      <div className="pub-shell">{children}</div>
    </section>
  );
}
