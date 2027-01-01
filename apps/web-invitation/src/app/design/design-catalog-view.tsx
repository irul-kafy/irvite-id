'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  resolvePublicShowcaseImageUrl,
  type PublicTemplatePackage,
} from '../../api/client';
import type { CatalogTemplateItem } from '../../catalog/template-catalog.types';
import {
  filterBuiltInTemplates,
  filterStudioTemplates,
  getDesignCatalogFilters,
  getPublicDesignMeta,
  normalizeStudioCategory,
  type DesignStyleFilter,
} from '../../utils/public-design-catalog';

const CATALOG_PAGE_SIZE = 12;

type CatalogEntry =
  | { kind: 'built-in'; item: CatalogTemplateItem }
  | { kind: 'studio'; item: PublicTemplatePackage };

function StudioPhoneSlot({
  src,
  alt,
  fallbackLabel,
  variant,
}: {
  src: string;
  alt: string;
  fallbackLabel: string;
  variant: 'cover' | 'inner';
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && failedSrc !== src) {
    return (
      <div className="pub-dual-phone pub-studio-cover">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src)}
        />
      </div>
    );
  }
  return (
    <div
      className={`pub-dual-phone pub-studio-cover pub-studio-cover--empty${
        variant === 'inner' ? ' pub-studio-cover--inner' : ''
      }`}
    >
      <span>{fallbackLabel}</span>
    </div>
  );
}

export function DesignCatalogView({
  templates,
  studioTemplates = [],
}: {
  templates: CatalogTemplateItem[];
  studioTemplates?: PublicTemplatePackage[];
}) {
  const [filter, setFilter] = useState<DesignStyleFilter>('semua');
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(CATALOG_PAGE_SIZE);

  const filters = useMemo(
    () => getDesignCatalogFilters(studioTemplates),
    [studioTemplates],
  );

  const filteredBuiltIn = useMemo(
    () => filterBuiltInTemplates(templates, filter, query),
    [templates, filter, query],
  );
  const filteredStudio = useMemo(
    () => filterStudioTemplates(studioTemplates, filter, query),
    [studioTemplates, filter, query],
  );

  const combined = useMemo<CatalogEntry[]>(
    () => [
      ...filteredBuiltIn.map((item) => ({ kind: 'built-in' as const, item })),
      ...filteredStudio.map((item) => ({ kind: 'studio' as const, item })),
    ],
    [filteredBuiltIn, filteredStudio],
  );

  const visibleEntries = combined.slice(0, visibleCount);
  const remainingCount = Math.max(0, combined.length - visibleEntries.length);

  const changeFilter = (next: DesignStyleFilter) => {
    setFilter(next);
    setVisibleCount(CATALOG_PAGE_SIZE);
  };

  const changeQuery = (next: string) => {
    setQuery(next);
    setVisibleCount(CATALOG_PAGE_SIZE);
  };

  return (
    <div className="pub-shell">
      <div className="pub-page-hero">
        <h1>Semua design</h1>
        <p>
          Coba dengan nama kalian sendiri, tanpa mendaftar. Hasil coba bertanda air IRVITE
          sampai undangannya dibayar.
        </p>
        <div className="pub-catalog-toolbar">
          <div className="pub-chips" role="group" aria-label="Gaya design">
            {filters.map((item) => (
              <button
                key={item.id}
                type="button"
                className="pub-chip"
                aria-pressed={filter === item.id}
                onClick={() => changeFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="pub-search">
            <input
              type="search"
              aria-label="Cari design"
              placeholder="Cari nama atau gaya design…"
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
            />
            {query.trim() ? (
              <button
                type="button"
                className="pub-search__clear"
                aria-label="Hapus pencarian"
                onClick={() => changeQuery('')}
              >
                ×
              </button>
            ) : null}
          </div>
        </div>
        <p className="pub-catalog-count" aria-live="polite">
          Menampilkan {visibleEntries.length} dari {combined.length} design
          {query.trim() ? ` untuk “${query.trim()}”` : ''}
        </p>
      </div>

      {combined.length === 0 ? (
        <p className="pub-empty">
          {query.trim()
            ? 'Tidak ada design yang cocok dengan pencarian tersebut.'
            : 'Belum ada design di kategori ini.'}
        </p>
      ) : (
        <>
          <div className="pub-design-grid">
            {visibleEntries.map((entry) => {
              if (entry.kind === 'built-in') {
                const tpl = entry.item;
                const meta = getPublicDesignMeta(tpl);
                return (
                  <article key={tpl.slug} className="pub-design-card">
                    <div
                      className="pub-design-card__phones"
                      style={{ backgroundColor: meta.pastelBg }}
                    >
                      <div className="pub-dual-phone">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={tpl.thumbnailPath}
                          alt={`Sampul ${tpl.displayName}`}
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                      <div className="pub-dual-phone">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={meta.innerImagePath}
                          alt={`Isi ${tpl.displayName}`}
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                    </div>
                    <div className="pub-design-card__info">
                      <h2>{tpl.displayName}</h2>
                      <p className="pub-design-card__style">{meta.styleLabel}</p>
                      <p className="pub-design-card__desc">{meta.tagline}</p>
                      <div className="pub-design-card__btns">
                        <Link
                          href={`/undangan-saya/baru?design=${encodeURIComponent(tpl.slug)}`}
                          className="pub-btn pub-btn--primary"
                          aria-label={`Pakai ${tpl.displayName}`}
                        >
                          Pakai
                        </Link>
                        <Link
                          href={tpl.demoPath}
                          className="pub-btn"
                          aria-label={`Demo ${tpl.displayName}`}
                        >
                          Demo
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              }

              const tpl = entry.item;
              const coverSrc = tpl.previewImageUrl
                ? resolvePublicShowcaseImageUrl(tpl.previewImageUrl)
                : '';
              const innerSrc = tpl.innerPreviewImageUrl
                ? resolvePublicShowcaseImageUrl(tpl.innerPreviewImageUrl)
                : '';
              const cat = normalizeStudioCategory(tpl.category);
              const desc =
                tpl.tagline?.trim() ||
                'Tata letak, teks, foto, dan warnanya bisa diubah bebas di Studio.';
              return (
                <article key={`studio-${tpl.id}`} className="pub-design-card">
                  <div className="pub-design-card__phones pub-design-card__phones--studio">
                    <StudioPhoneSlot
                      src={coverSrc}
                      alt={`Sampul ${tpl.name}`}
                      fallbackLabel="Sampul"
                      variant="cover"
                    />
                    <StudioPhoneSlot
                      src={innerSrc}
                      alt={`Isi ${tpl.name}`}
                      fallbackLabel="Isi undangan"
                      variant="inner"
                    />
                  </div>
                  <div className="pub-design-card__info">
                    <h2>{tpl.name}</h2>
                    <p className="pub-design-card__style">
                      {tpl.category?.trim() ? (
                        <span style={{ marginRight: '8px' }}>{cat.label}</span>
                      ) : null}
                      <span className="pub-studio-badge">Bisa diedit di Studio</span>
                    </p>
                    <p className="pub-design-card__desc">{desc}</p>
                    <div className="pub-design-card__btns">
                      <Link
                        href={`/undangan-saya/baru?template=${encodeURIComponent(tpl.id)}`}
                        className="pub-btn pub-btn--primary"
                        aria-label={`Pakai ${tpl.name}`}
                      >
                        Pakai
                      </Link>
                      <Link
                        href={`/templates/custom/${encodeURIComponent(tpl.id)}`}
                        className="pub-btn"
                        aria-label={`Demo ${tpl.name}`}
                      >
                        Demo
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {remainingCount > 0 ? (
            <div className="pub-center-cta">
              <button
                type="button"
                className="pub-btn"
                onClick={() => setVisibleCount((prev) => prev + CATALOG_PAGE_SIZE)}
              >
                Muat lebih banyak (sisa {remainingCount} design)
              </button>
            </div>
          ) : null}
        </>
      )}

      <section className="pub-closing">
        <h2>Sudah ketemu yang cocok?</h2>
        <p>Design masih bisa diganti kapan saja sebelum undangan aktif.</p>
        <div className="pub-cta-row">
          <Link href="/undangan-saya/baru" className="pub-btn pub-btn--gold">
            Buat Undangan
          </Link>
          <Link href="/harga" className="pub-btn pub-btn--outline-light">
            Lihat harga
          </Link>
        </div>
      </section>
    </div>
  );
}
