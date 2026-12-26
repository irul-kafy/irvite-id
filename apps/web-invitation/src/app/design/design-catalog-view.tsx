'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import type { CatalogTemplateItem } from '../../catalog/template-catalog.types';
import {
  DESIGN_STYLE_FILTERS,
  filterDesignsByStyle,
  getPublicDesignMeta,
  type DesignStyleFilter,
} from '../../utils/public-design-catalog';

export function DesignCatalogView({ templates }: { templates: CatalogTemplateItem[] }) {
  const [filter, setFilter] = useState<DesignStyleFilter>('semua');

  const counts = useMemo(() => {
    const map: Record<DesignStyleFilter, number> = {
      semua: templates.length,
      adat: 0,
      fantasi: 0,
      eropa: 0,
    };
    for (const tpl of templates) {
      const style = getPublicDesignMeta(tpl).style;
      map[style] += 1;
    }
    return map;
  }, [templates]);

  const filtered = useMemo(
    () => filterDesignsByStyle(templates, filter),
    [templates, filter],
  );

  return (
    <div className="pub-shell">
      <div className="pub-page-hero">
        <h1>Semua design</h1>
        <p>
          Coba dengan nama kalian sendiri, tanpa mendaftar. Hasil coba bertanda air IRVITE
          sampai undangannya dibayar.
        </p>
        <div className="pub-chips" role="group" aria-label="Gaya design">
          {DESIGN_STYLE_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="pub-chip"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label} ({counts[item.id]})
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="pub-empty">Belum ada design di kategori ini.</p>
      ) : (
        <div className="pub-design-grid">
          {filtered.map((tpl) => {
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
          })}
        </div>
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
