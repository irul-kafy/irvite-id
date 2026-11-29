'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';
import type { CatalogTemplateItem } from '../catalog';
import { getTemplateOrderUrl } from '../utils/contact';

function IconChevronLeft() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function IconChevronRight() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

interface PublicTemplateShowcaseProps {
  templates: CatalogTemplateItem[];
}

export function PublicTemplateShowcase({ templates }: PublicTemplateShowcaseProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [announcement, setAnnouncement] = useState('');

  const computeCenteredSlide = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const children = Array.from(track.children) as HTMLElement[];
    if (children.length === 0) return;

    const trackRect = track.getBoundingClientRect();
    if (trackRect.width <= 0) return;

    const trackCenter = trackRect.left + trackRect.width / 2;
    let closestIdx = 0;
    let minDistance = Number.POSITIVE_INFINITY;

    children.forEach((child, idx) => {
      const rect = child.getBoundingClientRect();
      const childCenter = rect.left + rect.width / 2;
      const dist = Math.abs(childCenter - trackCenter);
      if (dist < minDistance) {
        minDistance = dist;
        closestIdx = idx;
      }
    });

    setActiveIndex(closestIdx);
  }, []);

  const scrollToSlide = useCallback(
    (targetIndex: number, instant = false) => {
      const track = trackRef.current;
      if (!track) return;
      const children = Array.from(track.children) as HTMLElement[];
      if (children.length === 0) return;

      const clamped = Math.max(0, Math.min(children.length - 1, targetIndex));
      const targetEl = children[clamped];
      if (!targetEl) return;

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const targetCenter = targetEl.offsetLeft + targetEl.offsetWidth / 2;
      const desiredScrollLeft = Math.max(
        0,
        targetCenter - track.clientWidth / 2,
      );

      track.scrollTo({
        left: desiredScrollLeft,
        behavior: instant || prefersReducedMotion ? 'auto' : 'smooth',
      });

      setActiveIndex(clamped);
      if (!instant && templates[clamped]) {
        setAnnouncement(
          `Menampilkan ${templates[clamped].displayName} (${clamped + 1} dari ${templates.length})`,
        );
      }
    },
    [templates],
  );

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        computeCenteredSlide();
      });
    };

    track.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', computeCenteredSlide);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      track.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', computeCenteredSlide);
    };
  }, [computeCenteredSlide]);

  if (templates.length === 0) {
    return (
      <div
        id="catalog-empty-state"
        style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--ink-soft)' }}
      >
        <p>Katalog template saat ini belum tersedia.</p>
      </div>
    );
  }

  const canScrollPrev = activeIndex > 0;
  const canScrollNext = activeIndex < templates.length - 1;

  return (
    <div
      className="packages-carousel catalog-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label="Katalog Desain Template"
    >
      <div className="packages-carousel-stage catalog-carousel-stage">
        <button
          type="button"
          className="packages-carousel-arrow packages-carousel-arrow--floating packages-carousel-arrow--prev catalog-carousel-arrow--prev"
          data-direction="previous"
          aria-label="Geser ke template sebelumnya"
          disabled={!canScrollPrev}
          onClick={() => scrollToSlide(activeIndex - 1)}
        >
          <IconChevronLeft />
        </button>

        <div
          ref={trackRef}
          className="packages-carousel-track catalog-carousel-track"
          tabIndex={0}
          aria-label="Daftar template pilihan"
        >
          {templates.map((t, idx) => {
            const isCenter = idx === activeIndex;
            const positionState = isCenter
              ? 'center'
              : idx < activeIndex
                ? 'left'
                : 'right';
            const orderUrl = getTemplateOrderUrl(t.displayName);

            return (
              <div
                key={t.slug}
                role="group"
                aria-roledescription="slide"
                aria-label={`${idx + 1} dari ${templates.length}: ${t.displayName}`}
                className={`packages-carousel-slide catalog-carousel-slide ${isCenter ? 'is-center' : 'is-side'}`}
                data-slide-state={positionState}
                onClick={(e) => {
                  if (!isCenter) {
                    const target = e.target as HTMLElement;
                    if (!target.closest('a')) {
                      scrollToSlide(idx);
                    }
                  }
                }}
              >
                <article className="cat-card" role="listitem">
                  <div className="cat-card__preview">
                    {t.thumbnailPath ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={t.thumbnailPath}
                        alt={`Pratinjau desain ${t.displayName}`}
                        className="cat-card__img"
                        loading="lazy"
                        width={600}
                        height={750}
                      />
                    ) : (
                      <div
                        className="cat-card__img"
                        style={{
                          minHeight: 280,
                          display: 'grid',
                          placeItems: 'center',
                          padding: '2rem',
                          fontFamily: 'var(--serif)',
                          fontSize: '2rem',
                          background: 'linear-gradient(145deg, #352a2d, #57373d)',
                          color: '#fffdf9',
                        }}
                      >
                        {t.displayName}
                      </div>
                    )}
                    <span className="cat-card__overlay-badge">Tersedia</span>
                  </div>

                  <div className="cat-card__body">
                    <span className="cat-card__category">{t.category}</span>
                    <h3 className="cat-card__title">{t.displayName}</h3>
                    <p className="cat-card__desc">{t.shortDescription}</p>

                    <div className="cat-card__actions">
                      <a
                        id={'catalog-demo-' + t.slug}
                        href={t.demoPath}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cat-btn cat-btn--demo"
                        aria-label={`Buka demo ${t.displayName} di tab baru`}
                      >
                        Lihat Demo
                      </a>

                      <a
                        id={'catalog-customize-' + t.slug}
                        href={`${t.demoPath}?customize=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cat-btn cat-btn--order"
                        aria-label={`Coba isi data & foto Anda pada template ${t.displayName}`}
                      >
                        Coba Isi Data
                      </a>
                    </div>

                    {orderUrl && (
                      <div style={{ marginTop: '0.5rem', textAlign: 'center' }}>
                        <a
                          id={'catalog-order-' + t.slug}
                          href={orderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            fontSize: '0.78rem',
                            color: '#8b733e',
                            fontWeight: 600,
                            textDecoration: 'none',
                          }}
                          aria-label={`Pesan template ${t.displayName} via WhatsApp`}
                        >
                          Langsung tanya via WhatsApp →
                        </a>
                      </div>
                    )}
                  </div>
                </article>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className="packages-carousel-arrow packages-carousel-arrow--floating packages-carousel-arrow--next catalog-carousel-arrow--next"
          data-direction="next"
          aria-label="Geser ke template berikutnya"
          disabled={!canScrollNext}
          onClick={() => scrollToSlide(activeIndex + 1)}
        >
          <IconChevronRight />
        </button>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <nav
        className="packages-carousel-markers catalog-carousel-markers"
        aria-label="Navigasi slide katalog template"
      >
        {templates.map((t, idx) => (
          <button
            key={t.slug}
            type="button"
            className="packages-carousel-marker"
            aria-current={idx === activeIndex ? 'true' : undefined}
            aria-label={`Fokus ke ${t.displayName}`}
            onClick={() => scrollToSlide(idx)}
          >
            <span className="packages-carousel-marker__dot" />
          </button>
        ))}
      </nav>
    </div>
  );
}
