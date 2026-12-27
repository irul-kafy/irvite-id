'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  createDefaultPublicHeroShowcase,
  normalizePublicHeroShowcase,
  normalizePublicShowcasePhones,
  resolvePublicShowcaseImageUrl,
  type PublicHeroShowcaseResponse,
  type PublicHeroShowcaseSlide,
  type ShowcaseEmblemType,
} from '../api/client';
import './hero-phone-showcase.css';

function HeroEmblemSvg({
  emblemType,
  accentColor,
}: {
  emblemType: ShowcaseEmblemType;
  accentColor: string;
}) {
  if (emblemType === 'none') return null;

  return (
    <svg
      viewBox="0 0 24 24"
      className="irv-emblem-svg"
      fill="none"
      stroke={accentColor}
      strokeWidth="1.5"
      aria-hidden="true"
    >
      {emblemType === 'stars' && (
        <path
          d="M12 2l2.4 6.6L21 11l-5.4 4.2L17.2 22 12 18.2 6.8 22l1.6-6.8L3 11l6.6-2.4L12 2z"
          fill={`${accentColor}33`}
        />
      )}
      {emblemType === 'gunungan' && (
        <>
          <path
            d="M12 2c0 0-8 7-8 14 0 3.3 2.7 6 6 6h4c3.3 0 6-2.7 6-6 0-7-8-14-8-14z"
            fill={`${accentColor}33`}
          />
          <path d="M12 6v16M8 14h8" />
        </>
      )}
      {emblemType === 'minang' && (
        <>
          <path
            d="M3 10l9-7 9 7v10a1 1 0 01-1 1H4a1 1 0 01-1-1V10z"
            fill={`${accentColor}33`}
          />
          <path d="M12 3v18M7 10h10" />
        </>
      )}
      {emblemType === 'nocturne' && (
        <>
          <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
          <path
            d="M12 7c2.8 0 5 2.2 5 5s-2.2 5-5 5"
            fill={`${accentColor}33`}
          />
        </>
      )}
      {emblemType === 'castle' && (
        <>
          <path
            d="M4 21V11l3-3 2 2V6l3-3 3 3v4l2-2 3 3v10H4z"
            fill={`${accentColor}33`}
            strokeLinejoin="round"
          />
          <path d="M10 21v-5a2 2 0 014 0v5" />
        </>
      )}
      {emblemType === 'crown' && (
        <path
          d="M3 18h18l-2-10-4.5 4L12 6 9.5 12 5 8 3 18z"
          fill={`${accentColor}33`}
          strokeLinejoin="round"
        />
      )}
      {emblemType === 'floral' && (
        <>
          <circle cx="12" cy="12" r="3" fill={`${accentColor}44`} />
          <path d="M12 3c2 2.5 2 4.5 0 6-2-1.5-2-3.5 0-6zM12 21c2-2.5 2-4.5 0-6-2 1.5-2 3.5 0 6zM3 12c2.5-2 4.5-2 6 0-1.5 2-3.5 2-6 0zM21 12c-2.5-2-4.5-2-6 0 1.5 2 3.5 2 6 0z" />
        </>
      )}
    </svg>
  );
}

function PhoneScreenCard({
  slide,
  isFront,
}: {
  slide: PublicHeroShowcaseSlide;
  isFront: boolean;
}) {
  const bgImageUrl = resolvePublicShowcaseImageUrl(slide.bgImage);
  const archImageUrl = slide.hasArchPhoto
    ? resolvePublicShowcaseImageUrl(slide.hasArchPhoto)
    : '';

  return (
    <div className="irv-hero-phone">
      <div className="irv-phone-island" aria-hidden="true">
        <span className="irv-island-time">09:41</span>
        <div className="irv-island-camera">
          <span className="irv-camera-lens" />
        </div>
        <span className="irv-island-signal">
          <span className="irv-signal-bar" />
          <span className="irv-signal-bar" />
          <span className="irv-signal-bar" />
        </span>
      </div>

      <div
        className={`irv-phone-screen irv-screen--${slide.id}`}
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(12, 18, 15, 0.42) 0%, rgba(12, 18, 15, 0.86) 100%), url("${bgImageUrl}")`,
        }}
      >
        <div className="irv-screen-glow" aria-hidden="true" />

        {slide.emblemType !== 'none' && (
          <div className="irv-screen-emblem">
            <HeroEmblemSvg
              emblemType={slide.emblemType}
              accentColor={slide.accentColor}
            />
          </div>
        )}

        <p className="irv-screen-eyebrow" style={{ color: slide.accentColor }}>
          {slide.eyebrow}
        </p>

        {archImageUrl && (
          <div
            className="irv-screen-arch"
            style={{ borderColor: `${slide.accentColor}88` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={archImageUrl}
              alt={slide.coupleNames}
              className="irv-arch-img"
              loading={isFront ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={isFront ? 'high' : 'low'}
            />
            <div className="irv-arch-glow" />
          </div>
        )}

        <h2 className="irv-screen-names">{slide.coupleNames}</h2>
        <div
          className="irv-screen-divider"
          style={{ background: slide.accentColor }}
        />

        <p className="irv-screen-date" suppressHydrationWarning>
          {slide.dateStr}
        </p>
        <p className="irv-screen-location">{slide.locationStr}</p>

        <div
          className="irv-screen-guest-box"
          style={{ borderColor: `${slide.accentColor}59` }}
        >
          <span className="irv-guest-label">
            {slide.guestLabel || 'Kepada Yth.'}
          </span>
          <span className="irv-guest-title">
            {slide.guestTitle || 'Bapak / Ibu / Saudara/i'}
          </span>
          <span
            className="irv-guest-name"
            style={{ color: slide.accentColor }}
          >
            {slide.guestName || 'Tamu Undangan'}
          </span>
        </div>

        <Link
          href={slide.demoUrl}
          prefetch={slide.demoUrl.startsWith('/') ? undefined : false}
          className="irv-screen-cta"
          title={`Buka Simulasi ${slide.name}`}
          tabIndex={isFront ? 0 : -1}
        >
          <span>{slide.ctaLabel || 'Buka Undangan'}</span>
          <svg
            viewBox="0 0 16 16"
            fill="none"
            className="irv-cta-icon"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path
              d="M3 8h10M9 4l4 4-4 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </div>
    </div>
  );
}

export interface HeroPhoneShowcaseProps {
  showcase?: PublicHeroShowcaseResponse | null;
}

export function HeroPhoneShowcase({ showcase }: HeroPhoneShowcaseProps = {}) {
  const resolvedShowcase = useMemo(
    () =>
      showcase
        ? normalizePublicHeroShowcase(showcase)
        : createDefaultPublicHeroShowcase(),
    [showcase],
  );

  const phonesConfig = useMemo(
    () => normalizePublicShowcasePhones(resolvedShowcase.phones, resolvedShowcase.slides),
    [resolvedShowcase],
  );

  const orderedSlots = useMemo(() => {
    const byId = new Map(resolvedShowcase.slides.map((s) => [s.id, s]));
    const list: PublicHeroShowcaseSlide[] = [];
    for (const id of [phonesConfig.front, phonesConfig.right, phonesConfig.left]) {
      if (!id) continue;
      const slide = byId.get(id);
      if (slide && !list.some((x) => x.id === slide.id)) {
        list.push(slide);
      }
    }
    if (list.length === 0 && resolvedShowcase.slides[0]) {
      list.push(resolvedShowcase.slides[0]);
    }
    return list;
  }, [resolvedShowcase.slides, phonesConfig]);

  const [activePos, setActivePos] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const count = orderedSlots.length;
  const shouldRotate = phonesConfig.rotate && count > 1;
  const autoSlideMs = resolvedShowcase.autoSlideMs || 3500;

  useEffect(() => {
    if (!shouldRotate || isPaused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setActivePos((prev) => (prev + 1) % count);
    }, autoSlideMs);

    return () => clearInterval(timer);
  }, [shouldRotate, isPaused, count, autoSlideMs]);

  const positionClass = (idx: number): 'front' | 'right' | 'left' => {
    const rel = (idx - (activePos % count) + count) % count;
    if (rel === 0) return 'front';
    if (count === 2) return 'right';
    return rel === 1 ? 'right' : 'left';
  };

  return (
    <div
      className="hero-phone-showcase hero-phone-trio"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <div className="orbit orbit--one" aria-hidden="true" />
      <div className="orbit orbit--two" aria-hidden="true" />

      <div className={`irv-trio-stage irv-trio-stage--count-${count}`}>
        {orderedSlots.map((slide, idx) => {
          const role = positionClass(idx);
          const isFront = role === 'front';
          return (
            <div
              key={slide.id}
              className={`irv-trio-slot irv-trio-slot--${role}`}
              data-pos={role}
            >
              <PhoneScreenCard slide={slide} isFront={isFront} />
              {!isFront && (
                <button
                  type="button"
                  className="irv-trio-promote"
                  onClick={() => setActivePos(idx)}
                  aria-label={`Tampilkan ${slide.name} di depan`}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
