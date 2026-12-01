'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  createDefaultPublicHeroShowcase,
  normalizePublicHeroShowcase,
  resolvePublicShowcaseImageUrl,
  type PublicHeroShowcaseResponse,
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

export interface HeroPhoneShowcaseProps {
  showcase?: PublicHeroShowcaseResponse | null;
}

export function HeroPhoneShowcase({ showcase }: HeroPhoneShowcaseProps = {}) {
  const resolvedShowcase = showcase
    ? normalizePublicHeroShowcase(showcase)
    : createDefaultPublicHeroShowcase();

  const slides = resolvedShowcase.slides;
  const autoSlideMs = resolvedShowcase.autoSlideMs || 3500;
  const showIndicators = resolvedShowcase.showIndicators;

  const [activeIdx, setActiveIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const safeIdx = slides.length > 0 ? activeIdx % slides.length : 0;
  const current = slides[safeIdx] || createDefaultPublicHeroShowcase().slides[0];

  useEffect(() => {
    if (isPaused || slides.length <= 1) return;
    timerRef.current = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % slides.length);
    }, autoSlideMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPaused, safeIdx, slides.length, autoSlideMs]);

  const bgImageUrl = resolvePublicShowcaseImageUrl(current.bgImage);
  const archImageUrl = current.hasArchPhoto
    ? resolvePublicShowcaseImageUrl(current.hasArchPhoto)
    : '';

  return (
    <div
      className="hero-phone-showcase"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Decorative celestial background orbits */}
      <div className="orbit orbit--one" aria-hidden="true" />
      <div className="orbit orbit--two" aria-hidden="true" />

      {/* Realistic Phone Frame */}
      <div className="irv-hero-phone">
        {/* Dynamic Island Pill Notch */}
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

        {/* Screen Content */}
        <div
          key={current.id}
          className={`irv-phone-screen irv-screen--${current.id}`}
          style={{
            backgroundImage: `linear-gradient(180deg, rgba(12, 18, 15, 0.45) 0%, rgba(12, 18, 15, 0.85) 100%), url("${bgImageUrl}")`,
          }}
        >
          {/* Subtle Ambient Light Shimmer */}
          <div className="irv-screen-glow" aria-hidden="true" />

          {/* Top Emblem / Monogram */}
          {current.emblemType !== 'none' && (
            <div className="irv-screen-emblem">
              <HeroEmblemSvg
                emblemType={current.emblemType}
                accentColor={current.accentColor}
              />
            </div>
          )}

          {/* Eyebrow */}
          <p className="irv-screen-eyebrow" style={{ color: current.accentColor }}>
            {current.eyebrow}
          </p>

          {/* Arch Frame with Prewedding Photo (If available) */}
          {archImageUrl && (
            <div
              className="irv-screen-arch"
              style={{ borderColor: `${current.accentColor}88` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={archImageUrl}
                alt={current.coupleNames}
                className="irv-arch-img"
                fetchPriority={safeIdx === 0 ? 'high' : 'low'}
              />
              <div className="irv-arch-glow" />
            </div>
          )}

          {/* Couple Title */}
          <h2 className="irv-screen-names">{current.coupleNames}</h2>

          {/* Gold Decorative Divider */}
          <div
            className="irv-screen-divider"
            style={{ background: current.accentColor }}
          />

          {/* Date & Location */}
          <p className="irv-screen-date" suppressHydrationWarning>
            {current.dateStr}
          </p>
          <p className="irv-screen-location">{current.locationStr}</p>

          {/* Luxury Guest Card (Kepada Yth) */}
          <div
            className="irv-screen-guest-box"
            style={{ borderColor: `${current.accentColor}59` }}
          >
            <span className="irv-guest-label">
              {current.guestLabel || 'Kepada Yth.'}
            </span>
            <span className="irv-guest-title">
              {current.guestTitle || 'Bapak / Ibu / Saudara/i'}
            </span>
            <span
              className="irv-guest-name"
              style={{ color: current.accentColor }}
            >
              {current.guestName || 'Tamu Undangan'}
            </span>
          </div>

          {/* Open Invitation CTA Button linking directly to the live demo */}
          <Link
            href={current.demoUrl}
            prefetch={current.demoUrl.startsWith('/') ? undefined : false}
            className="irv-screen-cta"
            title={`Buka Simulasi ${current.name}`}
          >
            <span>{current.ctaLabel || 'Buka Undangan'}</span>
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

          {/* Slide Indicator Dots */}
          {showIndicators && slides.length > 1 && (
            <div
              className="irv-screen-dots"
              role="tablist"
              aria-label="Pilih pratinjau template"
            >
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIdx}
                  aria-label={`Tampilkan ${slide.name}`}
                  className={`irv-screen-dot ${idx === safeIdx ? 'irv-screen-dot--active' : ''}`}
                  onClick={() => setActiveIdx(idx)}
                />
              ))}
            </div>
          )}

          {/* Mini Floating Music Disc */}
          <div
            className="irv-screen-music"
            title={`Musik: ${current.musicTitle}`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="#d8b87e"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="irv-music-disc"
              width="13"
              height="13"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span className="irv-music-note">♪</span>
          </div>
        </div>
      </div>
    </div>
  );
}
