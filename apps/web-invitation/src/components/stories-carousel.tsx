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

  return (
    <article className="story-card">
      {item.mediaType === 'image' && resolvedImage && (
        <div className="story-media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolvedImage}
            alt={item.coupleNames}
            loading="lazy"
          />
        </div>
      )}

      {item.mediaType === 'video' && resolvedVideo && (
        <div className="story-media">
          {playingVideo ? (
            ytId ? (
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
            )
          ) : (
            <>
              {videoThumb ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={videoThumb}
                  alt={`Preview video ${item.coupleNames}`}
                  loading="lazy"
                />
              ) : (
                <video
                  src={`${resolvedVideo}#t=0.1`}
                  preload="metadata"
                  muted
                  playsInline
                />
              )}
              <button
                type="button"
                className="story-play-overlay"
                onClick={() => setPlayingVideo(true)}
                aria-label={`Putar video cerita ${item.coupleNames}`}
              >
                <span className="story-play-circle">▶</span>
                <span className="story-play-label">Putar Video Cerita</span>
              </button>
            </>
          )}
        </div>
      )}

      <div className="story-body">
        <div>
          <div className="story-meta-top">
            {item.sourceType === 'CLIENT_REVIEW' && item.rating ? (
              <span
                className="story-stars"
                aria-label={`Rating ${item.rating} dari 5 bintang`}
              >
                {'★'.repeat(item.rating)}
              </span>
            ) : (
              <span style={{ color: '#c5a880', fontSize: '14px' }}>❝</span>
            )}

            <span
              className={`story-badge ${
                item.sourceType === 'CLIENT_REVIEW'
                  ? 'story-badge--verified'
                  : ''
              }`}
            >
              {item.sourceType === 'CLIENT_REVIEW'
                ? '✓ Ulasan Pengantin'
                : '✨ Cerita Pilihan'}
            </span>
          </div>

          <blockquote className="story-quote">
            &ldquo;{item.quote}&rdquo;
          </blockquote>
        </div>

        <div className="story-person">
          <span className="story-initials">
            {deriveCoupleInitials(item.coupleNames)}
          </span>
          <div>
            <strong>{item.coupleNames}</strong>
            {item.subtitle && <small>{item.subtitle}</small>}
          </div>
        </div>
      </div>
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
    el.scrollBy({ left: dir * 380, behavior: 'smooth' });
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
                    <span>★ {data.summary.averageRating.toFixed(1)}</span>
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
                ‹
              </button>
              <button
                type="button"
                className="stories-nav-btn"
                onClick={() => scrollByCard(1)}
                aria-label="Geser ke kanan"
              >
                ›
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
