'use client';

import React, { useEffect, useState } from 'react';
import GenericTheme from '../../../renderers/themes/generic';
import { buildPreviewData, PREVIEW_UNIQUE_CODE } from '../../../preview/preview-sample-data';
import { getFixture } from '../../../dev-fixtures/fixtures';
import type { ElementTransformPatch } from '../../../renderers/blocks/BlocksRenderer';
import type { PublicInvitationResponse } from '../../../types/public-invitation';

/** Set by Playwright `addInitScript` (takes precedence over `?name=`). */
export interface InjectedFixture {
  config: Record<string, unknown>;
  /** Template `image` asset order -> data URL. */
  assets?: Record<number, string>;
  opened?: boolean;
  /** Studio-like preview mode: resize handles, selection, `__IRVITE_LAST_TRANSFORM__`. */
  interactive?: boolean;
  /** Studio preview mode without edit handles (gallery samples). */
  preview?: boolean;
  /** Template `videoPoster` asset order -> poster URL. */
  posters?: Record<number, string>;
  /** Template `video` asset order -> URL (a fixture's is never fetched). */
  videos?: Record<number, string>;
}

declare global {
  interface Window {
    __IRVITE_FIXTURE__?: InjectedFixture;
    __IRVITE_LAST_TRANSFORM__?: { blockId: string; elementId: string } & ElementTransformPatch;
    __IRVITE_LAST_MULTI_SELECT__?: { blockId: string; elementIds: string[] };
  }
}

function readFixture(): InjectedFixture | null {
  if (window.__IRVITE_FIXTURE__) return window.__IRVITE_FIXTURE__;
  const name = new URLSearchParams(window.location.search).get('name');
  const named = name ? getFixture(name) : null;
  return named ? { config: named.config, assets: named.assets, opened: named.opened, interactive: false, preview: named.preview, posters: named.posters, videos: named.videos } : null;
}

export function RenderFixture() {
  const [fixture, setFixture] = useState<InjectedFixture | null>(null);
  const [missing, setMissing] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>([]);
  const [imagesReady, setImagesReady] = useState(false);

  useEffect(() => {
    const found = readFixture();
    if (found) setFixture(found);
    else setMissing(true);
  }, []);

  // Tell the test when every <img> decoded, so screenshots never catch a half-loaded page.
  useEffect(() => {
    if (!fixture) return;
    let cancelled = false;
    const settle = async () => {
      await document.fonts.ready;
      // Lazy images fully outside the viewport (e.g. later slide pages) never load, so decode() would never settle.
      const inViewport = (img: HTMLImageElement) => {
        const r = img.getBoundingClientRect();
        return r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
      };
      const decodable = Array.from(document.images).filter((img) => img.loading !== 'lazy' || img.complete || inViewport(img));
      await Promise.all(decodable.map((img) => img.decode().catch(() => undefined)));
      if (!cancelled) setImagesReady(true);
    };
    const timer = window.setTimeout(settle, 50);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [fixture]);

  if (missing) return <p data-fixture-error="true">Fixture tidak ditemukan.</p>;
  if (!fixture) return null;

  const interactive = Boolean(fixture.interactive);
  // A fixed day: the visual baselines must not change from week to week.
  const base = buildPreviewData('2026-10-18');
  const assets = Object.entries(fixture.assets ?? {}).map(([order, src]) => ({
    slot: 'image' as const,
    mimeType: 'image/png',
    order: Number(order),
    src,
  }));
  const posterAssets = Object.entries(fixture.posters ?? {}).map(([order, src]) => ({
    slot: 'videoPoster' as const,
    mimeType: 'image/png',
    order: Number(order),
    src,
  }));
  const videoAssets = Object.entries(fixture.videos ?? {}).map(([order, src]) => ({
    slot: 'video' as const,
    mimeType: 'video/mp4',
    order: Number(order),
    src,
  }));
  const data: PublicInvitationResponse = {
    ...base,
    rsvp: { ...base.rsvp, canRespond: false }, // as in the visual baselines
    template: { themeCode: 'GENERIC', config: fixture.config, assets: [...assets, ...posterAssets, ...videoAssets] },
  };

  return (
    <div data-fixture-ready={imagesReady ? 'true' : 'false'}>
      <GenericTheme
        data={data}
        uniqueCode={PREVIEW_UNIQUE_CODE}
        isPreview={interactive || Boolean(fixture.preview)}
        previewFocus={fixture.opened === false ? 'cover' : 'page'}
        selectedLayerId={interactive ? selectedLayerId : null}
        selectedLayerIds={interactive ? selectedLayerIds : undefined}
        onSelectLayer={
          interactive
            ? (id) => {
                setSelectedLayerId(id);
                setSelectedLayerIds(id ? [id] : []);
              }
            : undefined
        }
        onMultiSelect={
          interactive
            ? (blockId, elementIds) => {
                setSelectedLayerId(elementIds[0] ?? null);
                setSelectedLayerIds(elementIds);
                window.__IRVITE_LAST_MULTI_SELECT__ = { blockId, elementIds };
              }
            : undefined
        }
        onTransformElement={
          interactive
            ? (blockId, elementId, patch) => {
                window.__IRVITE_LAST_TRANSFORM__ = { blockId, elementId, ...patch };
              }
            : undefined
        }
        mode="PERSONAL"
      />
    </div>
  );
}
