'use client';

import React, { useRef, useState } from 'react';
import {
  deriveCoupleInitials,
  extractYouTubeVideoId,
  resolvePublicShowcaseImageUrl,
  type PublicStoriesResponse,
  type PublicStoryItem,
} from '../api/client';
import './stories-carousel.css';

function StoryStarSvg({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function StoryPlaySvg() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <polygon points="6 3 20 12 6 21 6 3" />
    </svg>
  );
}

function StoryCheckSvg() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function StoryCloseSvg() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function StoryCard({ item }: { item: PublicStoryItem }) {
  const [playingVideo, setPlayingVideo] = useState(false);

  const resolvedImage = item.imageUrl
    ? resolvePublicShowcaseImageUrl(item.imageUrl)
    : '';
  const resolvedVideo = item.videoUrl
    ? resolvePublicShowcaseImageUrl(item.videoUrl)
    : '';
  const resolvedPoster = item.posterUrl
    ? resolvePublicShowcaseImageUrl(item.posterUrl)
    : '';
  const ytId =
    item.mediaType === 'video' ? extractYouTubeVideoId(item.videoUrl) : null;
  const videoThumb =
    resolvedPoster ||
    (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : '');

  const hasImageBg = item.mediaType === 'image' && Boolean(resolvedImage);
  const hasVideo = item.mediaType === 'video' && Boolean(resolvedVideo);
  const isMediaCard = hasImageBg || hasVideo;

  return (
    <article
      className={`story-card ${
        isMediaCard ? 'story-card--media' : 'story-card--editorial'
      } ${playingVideo ? 'story-card--playing' : ''}`}
    >
      {hasImageBg && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="story-card__bg"
            src={resolvedImage}
            alt={item.coupleNames}
            loading="lazy"
          />
          <div className="story-card__scrim" aria-hidden="true" />
        </>
      )}

      {hasVideo && !playingVideo && (
        <>
          {videoThumb ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              className="story-card__bg"
              src={videoThumb}
              alt={`Preview video ${item.coupleNames}`}
              loading="lazy"
            />
          ) : (
            <video
              className="story-card__bg"
              src={`${resolvedVideo}#t=0.1`}
              preload="metadata"
              muted
              playsInline
            />
          )}
          <div className="story-card__scrim" aria-hidden="true" />
        </>
      )}

      {hasVideo && playingVideo ? (
        <div className="story-card__player">
          {ytId ? (
            <iframe
              src={`https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0`}
              title={`Video testimoni ${item.coupleNames}`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <video
              src={resolvedVideo}
              poster={resolvedPoster || undefined}
              controls
              autoPlay
              playsInline
            />
          )}
          <button
            type="button"
            className="story-card__close-video"
            onClick={() => setPlayingVideo(false)}
            aria-label={`Tutup video cerita ${item.coupleNames}`}
          >
            <StoryCloseSvg />
            <span>Tutup Video</span>
          </button>
        </div>
      ) : (
        <>
          <div className="story-meta-top">
            {item.sourceType === 'CLIENT_REVIEW' && item.rating ? (
              <span
                className="story-stars"
                aria-label={`Rating ${item.rating} dari 5`}
              >
                {Array.from({ length: item.rating }).map((_, idx) => (
                  <StoryStarSvg key={idx} size={14} />
                ))}
              </span>
            ) : (
              <span className="story-quote-mark" aria-hidden="true">
                &ldquo;
              </span>
            )}

            <span
              className={`story-badge ${
                item.sourceType === 'CLIENT_REVIEW'
                  ? 'story-badge--verified'
                  : ''
              }`}
            >
              {item.sourceType === 'CLIENT_REVIEW' && <StoryCheckSvg />}
              <span>
                {item.sourceType === 'CLIENT_REVIEW'
                  ? 'Ulasan Pengantin'
                  : 'Cerita Pilihan'}
              </span>
            </span>
          </div>

          <div className="story-content">
            <blockquote className="story-quote">
              &ldquo;{item.quote}&rdquo;
            </blockquote>

            <div className="story-person">
              <span className="story-initials">
                {deriveCoupleInitials(item.coupleNames)}
              </span>
              <div className="story-person__info">
                <strong>{item.coupleNames}</strong>
                {item.subtitle && <small>{item.subtitle}</small>}
              </div>
            </div>

            {hasVideo && (
              <div className="story-actions">
                <button
                  type="button"
                  className="story-play-pill"
                  onClick={() => setPlayingVideo(true)}
                  aria-label={`Putar video cerita ${item.coupleNames}`}
                >
                  <StoryPlaySvg />
                  <span>Putar Video</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </article>
  );
}

export function StoriesCarousel({ data }: { data: PublicStoriesResponse }) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const items = data.items || [];
  if (items.length === 0) return null;

  const isSingle = items.length === 1;

  const scrollByCard = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 395, behavior: 'smooth' });
  };

  return (
    <section className="section testimonials stories-section">
      <div className="shell">
        <div
          className={`stories-header ${isSingle ? 'stories-header--single' : ''}`}
        >
          <div className="stories-header__left">
            <p className="eyebrow">Dari hari bahagia mereka</p>
            <div className="stories-title-row">
              {!isSingle && (
                <h2 className="stories-heading">
                  Cerita &amp; ulasan pasangan IRVITE.
                </h2>
              )}
              {data.summary.reviewCount > 0 &&
                data.summary.averageRating !== null && (
                  <span className="stories-rating-pill">
                    <StoryStarSvg size={13} />
                    <span>{data.summary.averageRating.toFixed(1)}</span>
                    <span>·</span>
                    <span>{data.summary.reviewCount} Ulasan Pengantin</span>
                  </span>
                )}
            </div>
          </div>

          {!isSingle && (
            <div className="stories-nav">
              <button
                type="button"
                className="stories-nav-btn"
                onClick={() => scrollByCard(-1)}
                aria-label="Geser ke kiri"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <button
                type="button"
                className="stories-nav-btn"
                onClick={() => scrollByCard(1)}
                aria-label="Geser ke kanan"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          )}
        </div>

        <div
          ref={trackRef}
          className={`stories-track ${isSingle ? 'stories-track--single' : ''}`}
        >
          {items.map((item) => (
            <StoryCard key={item.id} item={item} />
          ))}
        </div>
      </div>
    </section>
  );
}
