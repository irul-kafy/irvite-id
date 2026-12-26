'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import type { CatalogTemplateItem } from '../catalog/template-catalog.types';
import {
  DESIGN_STYLE_FILTERS,
  filterDesignsByStyle,
  getPublicDesignMeta,
  type DesignStyleFilter,
} from '../utils/public-design-catalog';

const MAX_HOME_CARDS = 6;

export function DesignRow({ templates }: { templates: CatalogTemplateItem[] }) {
  const [filter, setFilter] = useState<DesignStyleFilter>('semua');

  const filtered = useMemo(
    () => filterDesignsByStyle(templates, filter),
    [templates, filter],
  );
  const visible = filtered.slice(0, MAX_HOME_CARDS);
  const hasMore = filtered.length > MAX_HOME_CARDS;

  return (
    <section className="pub-section pub-shell" id="design-pilihan">
      <div className="pub-section-head">
        <h2>Pilih designnya dulu</h2>
        <div className="pub-chips" role="group" aria-label="Gaya design">
          {DESIGN_STYLE_FILTERS.map((item) => (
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
        <div className="pub-design-row">
          {visible.map((tpl) => {
            const meta = getPublicDesignMeta(tpl);
            return (
              <article key={tpl.slug} className="pub-design-tile">
                <div
                  className="pub-design-tile__frame"
                  style={{ backgroundColor: meta.pastelBg }}
                >
                  <div className="pub-mini-phone">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={tpl.thumbnailPath}
                      alt={`Pratinjau ${tpl.displayName}`}
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                </div>
                <div className="pub-design-tile__meta">
                  <h3>{tpl.displayName}</h3>
                  <p>{meta.styleLabel}</p>
                </div>
                <div className="pub-design-tile__actions">
                  <Link
                    href={`/undangan-saya/baru?design=${encodeURIComponent(tpl.slug)}`}
                    className="pub-btn pub-btn--primary pub-btn--sm"
                    aria-label={`Pakai ${tpl.displayName}`}
                  >
                    Pakai
                  </Link>
                  <Link
                    href={tpl.demoPath}
                    className="pub-btn pub-btn--sm"
                    aria-label={`Demo ${tpl.displayName}`}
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
