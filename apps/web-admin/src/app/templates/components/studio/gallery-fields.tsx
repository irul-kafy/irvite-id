import React from 'react';
import type { CanvasElement, GalleryAspect, GalleryLayout } from '../../utils/template-studio-model';
import { aspectOptionsForLayout, GALLERY_LAYOUT_OPTIONS, isSlideLayout, toggleSampleOrder } from '../../utils/gallery-options';
import { ChipRow, Field, Slider, Toggle } from './inspector-controls';
import { BlobImage } from './panel-assets';
import type { StudioImageAsset } from './use-image-assets';

type PatchFn = (patch: Partial<CanvasElement>, mergeKey?: string) => void;

const ASPECT_LABELS: Record<GalleryAspect, string> = {
  original: 'Asli',
  '1:1': '1:1',
  '4:5': '4:5',
  '3:4': '3:4',
  '16:9': '16:9',
};

// Effective defaults, same as `gallerySettings` in web-invitation's gallery-model.ts.
const DEFAULT_GAP = 8;
const DEFAULT_RADIUS = 8;
const DEFAULT_INTERVAL = 4;
const DEFAULT_TITLE = 'Galeri';

const isSlidePreviewOrSlide = (layout: GalleryLayout) => layout === 'slide' || layout === 'slidePreview';

interface GalleryFieldsProps {
  element: CanvasElement;
  part: 'isi' | 'gaya';
  onPatch: PatchFn;
  images?: readonly StudioImageAsset[];
}

/** Gallery widget controls: layout, sample photos and title (Isi); aspect, spacing and slide options (Gaya). */
export function GalleryFields({ element, part, onPatch, images = [] }: GalleryFieldsProps) {
  const layout = element.galleryLayout;
  if (part === 'isi') {
    const orders = element.sampleImageOrders ?? [];
    return (
      <>
        <Field label="Tata letak">
          <div className="sx-seg sx-seg--wrap" role="group" aria-label="Tata letak">
            {GALLERY_LAYOUT_OPTIONS.map((o) => (
              <button
                key={o.id}
                type="button"
                className={layout === o.id ? 'on' : ''}
                aria-pressed={layout === o.id}
                onClick={() => {
                  if (o.id === layout) return;
                  const keepAspect =
                    element.galleryAspect !== undefined && aspectOptionsForLayout(o.id).includes(element.galleryAspect);
                  onPatch({ galleryLayout: o.id, ...(keepAspect ? {} : { galleryAspect: undefined }) });
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </Field>
        {layout === undefined && <div className="sx-hint">Galeri lama. Pilih tata letak untuk memakai galeri baru.</div>}

        <Field label="Foto contoh">
          {images.length === 0 ? (
            <div className="sx-hint">Unggah foto di Aset untuk dipakai sebagai contoh.</div>
          ) : (
            <div className="sx-assets sx-assets--mini" role="group" aria-label="Foto contoh">
              {images.map((a) => {
                const index = orders.indexOf(a.order);
                const on = index >= 0;
                return (
                  <button
                    key={a.order}
                    type="button"
                    className={`sx-asset${on ? ' on' : ''}`}
                    aria-pressed={on}
                    aria-label={`Foto contoh ${a.order + 1}`}
                    title={`Foto contoh ${a.order + 1}`}
                    onClick={() => onPatch({ sampleImageOrders: toggleSampleOrder(element.sampleImageOrders, a.order) })}
                  >
                    <BlobImage blob={a.blob} alt="" />
                    {on && <small>{index + 1}</small>}
                  </button>
                );
              })}
            </div>
          )}
        </Field>
        <div className="sx-hint">
          Foto contoh hanya tampil di pratinjau template. Di undangan asli, galeri memakai foto acara klien.
        </div>

        <Toggle
          label="Tampilkan judul"
          checked={element.galleryShowTitle ?? true}
          onChange={(galleryShowTitle) => onPatch({ galleryShowTitle })}
        />
        <Field label="Judul galeri">
          <input
            className="studio-input"
            aria-label="Judul galeri"
            value={element.galleryTitle ?? DEFAULT_TITLE}
            maxLength={60}
            onChange={(e) => onPatch({ galleryTitle: e.target.value }, `gallery-title-${element.id}`)}
          />
        </Field>
      </>
    );
  }

  if (layout === undefined) return <div className="sx-hint">Pilih tata letak di tab Isi untuk mengatur gaya galeri.</div>;
  const aspects = aspectOptionsForLayout(layout);
  const slide = isSlideLayout(layout);
  const defaultAspect: GalleryAspect = slide ? '4:5' : '1:1';
  const autoplay = element.galleryAutoplay ?? layout === 'slideDown4';
  const controls = isSlidePreviewOrSlide(layout);
  // Twin of gallerySettings in apps/web-invitation/src/renderers/blocks/gallery-model.ts: slideDown4's
  // track never takes page scroll, so its dots default on. Keep the two defaults in sync.
  const dotsDefault = controls || layout === 'slideDown4';
  return (
    <>
      {aspects.length > 0 && (
        <ChipRow
          label="Rasio foto"
          options={aspects.map((id) => ({ id, label: ASPECT_LABELS[id] }))}
          value={element.galleryAspect ?? defaultAspect}
          onChange={(galleryAspect) => onPatch({ galleryAspect })}
        />
      )}
      <Slider
        label="Jarak"
        value={element.galleryGapPx ?? DEFAULT_GAP}
        min={0}
        max={24}
        unit=" px"
        onChange={(galleryGapPx) => onPatch({ galleryGapPx }, `gallery-gap-${element.id}`)}
      />
      <Slider
        label="Sudut"
        value={element.galleryRadiusPx ?? DEFAULT_RADIUS}
        min={0}
        max={32}
        unit=" px"
        onChange={(galleryRadiusPx) => onPatch({ galleryRadiusPx }, `gallery-radius-${element.id}`)}
      />
      {slide && (
        <>
          <Toggle label="Putar otomatis" checked={autoplay} onChange={(galleryAutoplay) => onPatch({ galleryAutoplay })} />
          {autoplay && (
            <Slider
              label="Jeda (detik)"
              value={element.galleryIntervalSec ?? DEFAULT_INTERVAL}
              min={2}
              max={10}
              unit=" dtk"
              onChange={(galleryIntervalSec) => onPatch({ galleryIntervalSec }, `gallery-interval-${element.id}`)}
            />
          )}
          <Toggle
            label="Titik penanda"
            checked={element.galleryDots ?? dotsDefault}
            onChange={(galleryDots) => onPatch({ galleryDots })}
          />
          <Toggle
            label="Panah"
            checked={element.galleryArrows ?? controls}
            onChange={(galleryArrows) => onPatch({ galleryArrows })}
          />
        </>
      )}
    </>
  );
}
