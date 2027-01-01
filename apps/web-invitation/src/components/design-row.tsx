'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  resolvePublicShowcaseImageUrl,
  type PublicTemplatePackage,
} from '../api/client';
import type { CatalogTemplateItem } from '../catalog/template-catalog.types';
import {
  filterBuiltInTemplates,
  filterStudioTemplates,
  getDesignCatalogFilters,
  getPublicDesignMeta,
  normalizeStudioCategory,
  type DesignStyleFilter,
} from '../utils/public-design-catalog';

const MAX_HOME_CARDS = 6;

type RowEntry =
  | { kind: 'built-in'; item: CatalogTemplateItem }
  | { kind: 'studio'; item: PublicTemplatePackage };

function StudioRakPhone({ src, name }: { src: string; name: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src && failedSrc !== src);

  if (!showImage) {
    return (
      <div className="pub-rak-phone pub-rak-phone--empty">
        <span>Template Studio</span>
      </div>
    );
  }

  return (
    <div className="pub-rak-phone">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`Pratinjau ${name}`}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(src)}
      />
    </div>
  );
}

export function DesignRow({
  templates,
  studioTemplates = [],
}: {
  templates: CatalogTemplateItem[];
  studioTemplates?: PublicTemplatePackage[];
}) {
  const [filter, setFilter] = useState<DesignStyleFilter>('semua');

  const filters = useMemo(
    () => getDesignCatalogFilters(studioTemplates),
    [studioTemplates],
  );

  const combined = useMemo<RowEntry[]>(() => {
    const builtIn = filterBuiltInTemplates(templates, filter).map((item) => ({
      kind: 'built-in' as const,
      item,
    }));
    const studio = filterStudioTemplates(studioTemplates, filter).map((item) => ({
      kind: 'studio' as const,
      item,
    }));
    return [...builtIn, ...studio];
  }, [templates, studioTemplates, filter]);

  const visible = combined.slice(0, MAX_HOME_CARDS);
  const totalAllDesigns = templates.length + studioTemplates.length;
  const hasMore = combined.length > MAX_HOME_CARDS || totalAllDesigns > MAX_HOME_CARDS;

  return (
    <section className="pub-section pub-shell" id="design-pilihan">
      <div className="pub-section-head">
        <h2>Pilih designnya dulu</h2>
        <div className="pub-chips" role="group" aria-label="Gaya design">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              className="pub-chip"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="pub-empty">Belum ada design di kategori ini.</p>
      ) : (
        <div className="pub-rak">
          {visible.map((entry) => {
            if (entry.kind === 'built-in') {
              const tpl = entry.item;
              const meta = getPublicDesignMeta(tpl);
              return (
                <article key={tpl.slug} className="pub-rak-card">
                  <div className="pub-rak-phone">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={tpl.thumbnailPath}
                      alt={`Pratinjau ${tpl.displayName}`}
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  <h3>{tpl.displayName}</h3>
                  <p>{meta.styleLabel}</p>
                  <div className="pub-rak-actions">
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
                </article>
              );
            }

            const tpl = entry.item;
            const coverSrc = tpl.previewImageUrl
              ? resolvePublicShowcaseImageUrl(tpl.previewImageUrl)
              : '';
            const cat = normalizeStudioCategory(tpl.category);
            return (
              <article key={`studio-${tpl.id}`} className="pub-rak-card">
                <StudioRakPhone src={coverSrc} name={tpl.name} />
                <h3>{tpl.name}</h3>
                <p>{tpl.category?.trim() ? `${cat.label} · Studio` : 'Template Studio'}</p>
                <div className="pub-rak-actions">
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
              </article>
            );
          })}
        </div>
      )}

      {hasMore && (
        <div className="pub-center-cta">
          <Link href="/design" className="pub-btn">
            Lihat semua design <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}
    </section>
  );
}
