'use client';

import React, { useEffect, useRef, useState } from 'react';
import type {
  CanvasBindingKey,
  CanvasElement,
  TemplateConfigV1,
} from '../utils/template-studio-model';
import { BLOCK_LIMITS, designHeightOfBlock, eventDetailsOptional as isEventDetailsOptional, type AnchorY, type StudioBlock } from '../utils/studio-blocks';
import { canRemoveElement, type StudioAction } from '../utils/studio-reducer';
import { clampElementPatch, ELEMENT_KIND_ICON_PATHS } from '../utils/element-geometry';
import { BlobImage, UploadPhotoButton } from './studio/panel-assets';
import type { StudioImageAsset } from './studio/use-image-assets';
import { replacePhotoOrder } from '../utils/photo-replace';
import { photoPanAxes, readImageSize } from '../utils/photo-placement';
import { GalleryFields } from './studio/gallery-fields';
import { VideoFields } from './studio/video-fields';
import { NavMenuFields } from './studio/nav-menu-fields';
import { MusicToggleFields } from './studio/music-toggle-fields';
import { isFixedLayerElement } from '../utils/nav-music';
import type { StudioVideoAsset } from './studio/use-video-assets';
import { InteractionFields } from './studio/interaction-fields';
import {
  ENTER_DELAY_RANGE,
  ENTER_DISTANCE_RANGE,
  ENTER_DURATION_RANGE,
  ENTER_TRIGGER_OPTIONS,
  enterMotionState,
} from './studio/enter-motion-model';
import { EnterEffectPicker, LoopAnimationPicker } from './studio/motion-preview';
import { TextStyleFields } from './studio/text-style-fields';
import { WidgetStyleFields } from './studio/widget-style-fields';
import type { StudioFontMap } from '../utils/studio-fonts';
import { FontPicker } from './studio/font-picker';
import { ElementSceneFields } from './studio/scene-fields';
import { isStyleableWidget } from '../utils/widget-style';
import { fontSizeRange } from '../utils/text-style';
import { ChipRow, ColorBox, Field, InspectorTabs, NumberBox, Seg, Slider, Toggle, hexOr } from './studio/inspector-controls';

const FONT_WEIGHT_OPTIONS = [
  { id: 'normal', label: 'Normal' },
  { id: 'medium', label: 'Sedang' },
  { id: 'semibold', label: 'Semi tebal' },
  { id: 'bold', label: 'Tebal' },
] as const;

/** Data the couple fills in, as offered under "Sumber Data Otomatis". */
export const BINDING_GROUPS: readonly { label: string; keys: readonly CanvasBindingKey[] }[] = [
  {
    label: 'Mempelai',
    keys: [
      'coupleTitle',
      'partnerOneName',
      'partnerTwoName',
      'partnerOneFullName',
      'partnerTwoFullName',
      'partnerOneFamily',
      'partnerTwoFamily',
    ],
  },
  { label: 'Acara', keys: ['eventDate', 'eventTime', 'locationName', 'locationAddress'] },
  { label: 'Acara kedua', keys: ['secondEventName', 'secondEventTime', 'secondEventVenue', 'secondEventAddress'] },
  { label: 'Kalimat', keys: ['introText', 'statement', 'prayer', 'prayerSource', 'closingText'] },
  { label: 'Tamu', keys: ['guestName'] },
];

/** Always have a value of their own on the page, so a fallback text is never used. */
const ALWAYS_FILLED_KEYS: readonly CanvasBindingKey[] = ['coupleTitle', 'eventDate', 'guestName', 'introText', 'closingText'];

export const BINDING_OPTION_LABELS: Record<CanvasBindingKey, string> = {
  none: 'Teks Manual',
  coupleTitle: 'Nama Mempelai (Otomatis)',
  partnerOneName: 'Nama Mempelai Wanita',
  partnerTwoName: 'Nama Mempelai Pria',
  eventDate: 'Tanggal Acara (Otomatis)',
  eventTime: 'Jam Acara',
  locationName: 'Nama Lokasi',
  locationAddress: 'Alamat Lokasi',
  guestName: 'Nama Tamu (Kepada Yth.)',
  introText: 'Kalimat Pembuka',
  closingText: 'Kalimat Penutup',
  partnerOneFullName: 'Nama Lengkap Mempelai Wanita',
  partnerTwoFullName: 'Nama Lengkap Mempelai Pria',
  partnerOneFamily: 'Keluarga Mempelai Wanita',
  partnerTwoFamily: 'Keluarga Mempelai Pria',
  statement: 'Kutipan',
  prayer: 'Doa',
  prayerSource: 'Sumber Doa / Ayat',
  secondEventName: 'Nama Acara Kedua',
  secondEventTime: 'Waktu Acara Kedua',
  secondEventVenue: 'Tempat Acara Kedua',
  secondEventAddress: 'Alamat Acara Kedua',
};

/** Data name used in the "Teks ini tersambung ke data …" note. */
export const BINDING_DATA_LABELS: Record<CanvasBindingKey, string> = {
  none: '',
  coupleTitle: 'nama mempelai',
  partnerOneName: 'nama mempelai wanita',
  partnerTwoName: 'nama mempelai pria',
  eventDate: 'tanggal acara',
  eventTime: 'jam acara',
  locationName: 'nama lokasi',
  locationAddress: 'alamat lokasi',
  guestName: 'nama tamu',
  introText: 'kalimat pembuka',
  closingText: 'kalimat penutup',
  partnerOneFullName: 'nama lengkap mempelai wanita',
  partnerTwoFullName: 'nama lengkap mempelai pria',
  partnerOneFamily: 'keluarga mempelai wanita',
  partnerTwoFamily: 'keluarga mempelai pria',
  statement: 'kutipan',
  prayer: 'doa',
  prayerSource: 'sumber doa / ayat',
  secondEventName: 'nama acara kedua',
  secondEventTime: 'waktu acara kedua',
  secondEventVenue: 'tempat acara kedua',
  secondEventAddress: 'alamat acara kedua',
};

export type ElementPatchFn = (patch: Partial<CanvasElement>, mergeKey?: string) => void;

interface ElementTabBodyProps {
  /** "Kunci tampilan" is on: sizes cannot change. */
  layoutLocked?: boolean;
  element: CanvasElement;
  tab: 'isi' | 'gaya' | 'gerak';
  onPatch: ElementPatchFn;
  /** The template's `image` assets (photoFrame). */
  images?: readonly StudioImageAsset[];
  /** The template's `video` assets (video element). */
  videos?: readonly StudioVideoAsset[];
  uploading?: boolean;
  /** Resolves to the new asset order, or null when the upload was refused or failed. */
  onUploadImage?: (file: File) => Promise<number | null>;
  /** Called after a photo swap was applied (not for a no-op). */
  onPhotoReplaced?: () => void;
  /** Natural size of the photo shown in the frame; null/undefined when unknown (Otomatis). */
  photoNaturalSize?: { w: number; h: number } | null;
  /** False once the element is gone (deleted during an upload): the result is dropped. */
  elementStillExists?: () => boolean;
  /** Whole config (blocks studio): enables the Gerak "Interaksi" section. */
  config?: TemplateConfigV1;
  /** Per-app font map loaded via next/font in the hosting app. */
  fontMap?: StudioFontMap;
}

const PHOTO_SHAPES: ReadonlyArray<{ id: NonNullable<CanvasElement['frameShape']>; label: string }> = [
  { id: 'none', label: 'Asli' },
  { id: 'rounded', label: 'Sudut membulat' },
  { id: 'circle', label: 'Bulat' },
  { id: 'arch', label: 'Lengkung' },
];

const PHOTO_FITS: ReadonlyArray<{ id: NonNullable<CanvasElement['fit']>; label: string }> = [
  { id: 'cover', label: 'Penuh' },
  { id: 'contain', label: 'Utuh' },
];

const PHOTO_SHADOWS: ReadonlyArray<{ id: NonNullable<CanvasElement['shadow']>; label: string }> = [
  { id: 'none', label: 'Tidak ada' },
  { id: 'soft', label: 'Lembut' },
  { id: 'drop', label: 'Jatuh' },
  { id: 'float', label: 'Melayang' },
  { id: 'glow', label: 'Bersinar' },
  { id: 'outline', label: 'Garis' },
  { id: 'hard', label: 'Tegas' },
];

/** Photo Gaya controls of the blocks studio: shape, corner, fit, border, shadow. */
export function PhotoStyleFields({
  element,
  onPatch,
  naturalSize = null,
}: {
  element: CanvasElement;
  onPatch: ElementPatchFn;
  naturalSize?: { w: number; h: number } | null;
}) {
  const shape = element.frameShape ?? 'none';
  const fit = element.fit ?? 'cover';
  const contain = fit === 'contain';
  const axes = naturalSize
    ? photoPanAxes({
        boxW: element.width,
        boxH: element.heightPx !== undefined && element.heightPx > 0 ? element.heightPx : element.width,
        naturalW: naturalSize.w,
        naturalH: naturalSize.h,
        fit,
      })
    : null;
  const noXPan = contain || (axes !== null && !axes.x);
  const noYPan = contain || (axes !== null && !axes.y);
  const fitsFrame = !contain && axes !== null && !axes.x && !axes.y;
  const canCropByDrag = (element.positionMode === undefined || element.positionMode === 'free') && !element.locked;
  return (
    <>
      <ChipRow label="Bentuk" options={PHOTO_SHAPES} value={shape} onChange={(frameShape) => onPatch({ frameShape })} />
      {shape === 'rounded' && (
        <Slider
          label="Sudut"
          value={element.cornerRadiusPx ?? 16}
          min={0}
          max={200}
          unit=" px"
          onChange={(cornerRadiusPx) => onPatch({ cornerRadiusPx }, `radius-${element.id}`)}
        />
      )}
      <ChipRow label="Isi foto" options={PHOTO_FITS} value={element.fit ?? 'cover'} onChange={(fit) => onPatch({ fit })} />
      <Slider
        label="Geser foto mendatar"
        value={Math.round(element.focalX ?? 50)}
        min={0}
        max={100}
        unit="%"
        disabled={noXPan}
        onChange={(focalX) => onPatch({ focalX }, `focalx-${element.id}`)}
      />
      <Slider
        label="Geser foto tegak"
        value={Math.round(element.focalY ?? 50)}
        min={0}
        max={100}
        unit="%"
        disabled={noYPan}
        onChange={(focalY) => onPatch({ focalY }, `focaly-${element.id}`)}
      />
      {contain ? (
        <div className="sx-hint">Tidak berlaku untuk Utuh (contain)</div>
      ) : fitsFrame ? (
        <div className="sx-hint">Foto sudah pas dengan bingkai. Ubah ukuran atau bentuk bingkai untuk memotong.</div>
      ) : (
        canCropByDrag && <div className="sx-hint">Dobel-klik foto di HP untuk menggeser langsung.</div>
      )}
      <Field label="Garis tepi">
        <div className="sx-nums">
          <NumberBox
            label="Tebal"
            value={element.borderWidthPx ?? 0}
            min={0}
            max={20}
            onCommit={(borderWidthPx) => onPatch({ borderWidthPx }, `border-${element.id}`)}
          />
          <ColorBox
            label="Warna garis tepi"
            value={hexOr((element.borderColor ?? '').slice(0, 7), '#ffffff')}
            onChange={(borderColor) => onPatch({ borderColor }, `bordercolor-${element.id}`)}
          />
        </div>
      </Field>
      <ChipRow label="Bayangan" options={PHOTO_SHADOWS} value={element.shadow ?? 'none'} onChange={(shadow) => onPatch({ shadow })} />
    </>
  );
}

/** Isi / Gaya / Gerak fields of the blocks studio element inspector. */
export function ElementTabBody({ element, tab, onPatch, images = [], videos = [], uploading = false, onUploadImage, onPhotoReplaced, photoNaturalSize = null, elementStillExists, config, fontMap, layoutLocked = false }: ElementTabBodyProps) {
  // Revision 2 blocks templates edit clicks in the "Interaksi" section; older ones keep the legacy select.
  const interactionsEditable = config?.renderRevision === 2;
  // "Gaya widget" (Fase E2) replaces the generic text colour on data widgets of revision 2 templates.
  const widgetStyleEditable = interactionsEditable && isStyleableWidget(element);
  const isNavMenu = element.kind === 'navMenu';
  const isMusicToggle = element.kind === 'musicToggle';
  const isNavOrMusic = isNavMenu || isMusicToggle;
  const isFixedLayer = isFixedLayerElement(element);
  const bound = Boolean(element.bindingKey && element.bindingKey !== 'none');
  return (
    <>
        {tab === 'isi' && (
          <div className="studio-drawer-stack">
            <div className="studio-field">
              <label className="studio-label">Nama Elemen</label>
              <input
                className="studio-input"
                value={element.label}
                maxLength={80}
                onChange={(e) => onPatch({ label: e.target.value }, `label-${element.id}`)}
              />
            </div>

            {(element.kind === 'text' || element.kind === 'button') && (
              <>
                {element.kind === 'text' && (
                  <div className="studio-field">
                    <label className="studio-label">Sumber Data Otomatis</label>
                    <select
                      className="studio-select"
                      value={element.bindingKey ?? 'none'}
                      onChange={(e) => {
                        const bindingKey = e.target.value as CanvasBindingKey;
                        // Without a fallback of its own, an empty value would show the text typed before.
                        const seedFallback = bindingKey !== 'none' && element.fallbackText === undefined;
                        onPatch(seedFallback ? { bindingKey, fallbackText: '' } : { bindingKey });
                      }}
                    >
                      <option value="none">{BINDING_OPTION_LABELS.none}</option>
                      {BINDING_GROUPS.map((group) => (
                        <optgroup key={group.label} label={group.label}>
                          {group.keys.map((key) => (
                            <option key={key} value={key}>
                              {BINDING_OPTION_LABELS[key]}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                )}

                {(!element.bindingKey || element.bindingKey === 'none') && (
                  <div className="studio-field">
                    <label className="studio-label">
                      {element.kind === 'button' ? 'Label Tombol' : 'Isi Teks'}
                    </label>
                    <textarea
                      className="studio-input"
                      rows={element.kind === 'button' ? 1 : 3}
                      value={element.text ?? ''}
                      maxLength={500}
                      onChange={(e) => onPatch({ text: e.target.value }, `text-${element.id}`)}
                    />
                  </div>
                )}

                {element.kind === 'text' && bound && (
                  <>
                    <div className="sx-hint">
                      <b>Teks ini tersambung ke data {BINDING_DATA_LABELS[element.bindingKey!]}.</b> Isinya otomatis
                      mengikuti data undangan klien. Gaya dan posisinya tetap seperti yang kamu atur.
                    </div>
                    {!ALWAYS_FILLED_KEYS.includes(element.bindingKey!) && (
                      <div className="studio-field">
                        <label className="studio-label" htmlFor={`fallback-${element.id}`}>
                          Teks cadangan
                        </label>
                        <textarea
                          id={`fallback-${element.id}`}
                          className="studio-input"
                          rows={2}
                          maxLength={500}
                          placeholder="Dipakai bila datanya kosong"
                          value={element.fallbackText ?? element.text ?? ''}
                          onChange={(e) => onPatch({ fallbackText: e.target.value }, `fallback-${element.id}`)}
                        />
                        <p className="sx-ix-help">Kalau data dan teks cadangannya kosong, teks ini tidak tampil di undangan.</p>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {element.kind === 'photoFrame' && (
              <div className="studio-field">
                <span className="studio-label" id={`photo-${element.id}`}>
                  Foto di bingkai
                </span>
                <div className="sx-assets sx-assets--mini" role="group" aria-labelledby={`photo-${element.id}`}>
                  <button
                    type="button"
                    className={`sx-asset sx-asset--auto${element.imageAssetOrder === undefined ? ' on' : ''}`}
                    aria-pressed={element.imageAssetOrder === undefined}
                    aria-label="Foto utama undangan (otomatis)"
                    title="Foto utama undangan (otomatis)"
                    onClick={() => {
                      const patch = replacePhotoOrder(element, null);
                      if (patch) {
                        onPatch(patch);
                        onPhotoReplaced?.();
                      }
                    }}
                  >
                    <small>Otomatis</small>
                  </button>
                  {images.map((a) => (
                    <button
                      key={a.order}
                      type="button"
                      className={`sx-asset${a.order === element.imageAssetOrder ? ' on' : ''}`}
                      aria-pressed={a.order === element.imageAssetOrder}
                      aria-label={`Pakai foto ${a.order + 1}`}
                      title={`Pakai foto ${a.order + 1}`}
                      onClick={() => {
                        const patch = replacePhotoOrder(element, a.order);
                        if (patch) {
                          onPatch(patch);
                          onPhotoReplaced?.();
                        }
                      }}
                    >
                      <BlobImage blob={a.blob} alt="" />
                    </button>
                  ))}
                </div>
                {onUploadImage && (
                  <UploadPhotoButton
                    label="Unggah foto baru"
                    busy={uploading}
                    disabled={images.length >= BLOCK_LIMITS.maxImageAssets}
                    onFile={(file) => {
                      void onUploadImage(file).then((order) => {
                        if (order === null) return;
                        if (elementStillExists && !elementStillExists()) return;
                        const patch = replacePhotoOrder(element, order);
                        if (patch) {
                          onPatch(patch);
                          onPhotoReplaced?.();
                        }
                      });
                    }}
                  />
                )}
              </div>
            )}

            {element.kind === 'video' && <VideoFields element={element} part="isi" onPatch={onPatch} videos={videos} />}

            {isNavMenu && config && <NavMenuFields element={element} config={config} tab="isi" onPatch={onPatch} />}

            {isMusicToggle && config && <MusicToggleFields element={element} config={config} tab="isi" onPatch={onPatch} />}

            {element.kind === 'widget' && element.widgetKey === 'gallery' ? (
              <GalleryFields element={element} part="isi" onPatch={onPatch} images={images} />
            ) : (
              element.kind === 'widget' && (
                <div className="sx-hint">
                  <b>Isi undangan ini tersambung ke data.</b> Isinya otomatis mengikuti data acara klien.
                </div>
              )
            )}

            {element.kind === 'button' && interactionsEditable && (
              <div className="sx-hint">
                Atur aksi saat tombol diklik di tab <b>Gerak</b>, bagian Interaksi.
              </div>
            )}

            {element.kind === 'button' && !interactionsEditable && (
              <div className="studio-field">
                <label className="studio-label">Aksi Saat Diklik</label>
                <select
                  className="studio-select"
                  value={element.buttonAction ?? 'open-cover'}
                  onChange={(e) =>
                    onPatch({
                      buttonAction: e.target.value as CanvasElement['buttonAction'],
                    })
                  }
                >
                  <option value="open-cover">Buka Sampul Undangan</option>
                  <option value="scroll-rsvp">Lompat ke RSVP</option>
                  <option value="scroll-map">Lompat ke Lokasi</option>
                  <option value="none">Tanpa Aksi</option>
                </select>
              </div>
            )}
          </div>
        )}

        {tab === 'gaya' && (
          <div className="studio-drawer-stack">
            {element.kind === 'widget' && element.widgetKey === 'gallery' && (
              <GalleryFields element={element} part="gaya" onPatch={onPatch} />
            )}
            {widgetStyleEditable && config && (
              <WidgetStyleFields element={element} theme={config.theme} fontMap={fontMap} onPatch={onPatch} />
            )}
            {(element.kind === 'text' || element.kind === 'button') && (
              <>
                <div className="studio-field">
                  <label className="studio-label" htmlFor={`sx-el-font-${element.id}`}>Font</label>
                  <FontPicker
                    id={`sx-el-font-${element.id}`}
                    label="Font"
                    value={element.fontFamily ?? 'body'}
                    allowThemeRoles
                    fontMap={fontMap}
                    onChange={(val) =>
                      onPatch({
                        fontFamily: val as CanvasElement['fontFamily'],
                      })
                    }
                  />
                </div>

                <div className="studio-section-block">
                  <div className="studio-section-block__head">
                    <span>Ukuran Teks</span>
                    <span className="studio-pill-count">{element.fontSizePx ?? 16} px</span>
                  </div>
                  <input
                    type="range"
                    min={fontSizeRange(interactionsEditable ? 2 : 1).min}
                    max={fontSizeRange(interactionsEditable ? 2 : 1).max}
                    value={element.fontSizePx ?? 16}
                    onChange={(e) => onPatch({ fontSizePx: Number(e.target.value) }, `size-${element.id}`)}
                    className="irv-range"
                  />
                </div>

                {element.kind === 'text' && (
                  <ChipRow
                    label="Tebal"
                    options={FONT_WEIGHT_OPTIONS}
                    value={element.fontWeight ?? 'normal'}
                    onChange={(fontWeight) => onPatch({ fontWeight })}
                  />
                )}
                {element.kind === 'text' && interactionsEditable && (
                  <TextStyleFields element={element} onPatch={onPatch} />
                )}

                <div className="studio-field">
                  <span className="studio-label">Perataan &amp; Gaya</span>
                  <div className="irv-chip-row">
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        className={`irv-chip ${(element.textAlign ?? 'center') === al ? 'irv-chip--active' : ''}`}
                        onClick={() => onPatch({ textAlign: al })}
                      >
                        {al === 'left' ? 'Kiri' : al === 'center' ? 'Tengah' : 'Kanan'}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`irv-chip ${element.fontStyle === 'italic' ? 'irv-chip--active' : ''}`}
                      onClick={() =>
                        onPatch({
                          fontStyle: element.fontStyle === 'italic' ? 'normal' : 'italic',
                        })
                      }
                    >
                      Miring
                    </button>
                  </div>
                </div>
              </>
            )}

            {!widgetStyleEditable && !isNavOrMusic && (
              <div className="studio-field">
                <label className="studio-label">Warna Elemen / Teks</label>
                <input
                  type="color"
                  value={element.color || '#19382C'}
                  onChange={(e) => onPatch({ color: e.target.value }, `color-${element.id}`)}
                  style={{ width: '100%', height: 36, borderRadius: 8, border: '1px solid #cbd5e1' }}
                />
              </div>
            )}

            {isNavMenu && config && <NavMenuFields element={element} config={config} tab="gaya" onPatch={onPatch} />}

            {isMusicToggle && config && <MusicToggleFields element={element} config={config} tab="gaya" onPatch={onPatch} layoutLocked={layoutLocked} />}

            {element.kind === 'button' && (
              <div className="studio-field">
                <label className="studio-label">Warna Latar Tombol</label>
                <input
                  type="color"
                  value={element.bgColor || '#19382C'}
                  onChange={(e) => onPatch({ bgColor: e.target.value }, `bgcolor-${element.id}`)}
                  style={{ width: '100%', height: 36, borderRadius: 8, border: '1px solid #cbd5e1' }}
                />
              </div>
            )}

            {element.kind === 'video' && <VideoFields element={element} part="gaya" onPatch={onPatch} />}

            {element.kind === 'photoFrame' && <PhotoStyleFields element={element} onPatch={onPatch} naturalSize={photoNaturalSize} />}

            <div className="studio-section-block">
              <div className="studio-section-block__head">
                <span>Transparansi</span>
                <span className="studio-pill-count">{Math.round(element.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(element.opacity * 100)}
                onChange={(e) => onPatch({ opacity: Number(e.target.value) / 100 }, `opacity-${element.id}`)}
                className="irv-range"
              />
            </div>

            {!isFixedLayer && (
              <div className="studio-section-block">
                <div className="studio-section-block__head">
                  <span>Urutan Layer (Z-Index)</span>
                  <span className="studio-pill-count">{element.zIndex}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={30}
                  value={element.zIndex}
                  onChange={(e) => onPatch({ zIndex: Number(e.target.value) }, `z-${element.id}`)}
                  className="irv-range"
                />
              </div>
            )}
          </div>
        )}

        {tab === 'gerak' && isFixedLayer && (
          <div className="studio-drawer-stack">
            <div className="sx-hint">
              {isNavMenu
                ? 'Menu selalu menempel di bingkai layar setelah undangan dibuka dan tidak memakai animasi masuk atau aksi klik tambahan.'
                : 'Tombol musik yang menempel di pojok layar tidak memakai animasi masuk atau aksi klik tambahan.'}
            </div>
          </div>
        )}

        {tab === 'gerak' && !isFixedLayer && (() => {
          const enter = enterMotionState(element);
          return (
          <div className="studio-drawer-stack">
            <div className="studio-section-block">
              <div className="studio-section-block__head">
                <span>Animasi masuk</span>
              </div>
              <div className="studio-field">
                <label className="studio-label" htmlFor={`enter-trigger-${element.id}`}>
                  Kapan muncul
                </label>
                <select
                  id={`enter-trigger-${element.id}`}
                  className="studio-select"
                  value={enter.trigger}
                  onChange={(e) => onPatch({ enterTrigger: e.target.value as CanvasElement['enterTrigger'] })}
                >
                  {ENTER_TRIGGER_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="studio-field">
                <span className="studio-label">Efek</span>
                <EnterEffectPicker
                  value={enter.effect}
                  disabled={enter.effectDisabled}
                  onChange={(enterEffect) => onPatch({ enterEffect })}
                />
              </div>
              <div className="studio-section-block">
                <div className="studio-section-block__head">
                  <label htmlFor={`enter-delay-${element.id}`}>Jeda</label>
                  <span className="studio-pill-count">{enter.delaySec.toFixed(1)} dtk</span>
                </div>
                <input
                  id={`enter-delay-${element.id}`}
                  type="range"
                  min={ENTER_DELAY_RANGE.min}
                  max={ENTER_DELAY_RANGE.max}
                  step={ENTER_DELAY_RANGE.step}
                  value={enter.delaySec}
                  disabled={enter.controlsDisabled}
                  onChange={(e) => onPatch({ enterDelaySec: Number(e.target.value) }, `enter-delay-${element.id}`)}
                  className="irv-range"
                />
              </div>
              <div className="studio-section-block">
                <div className="studio-section-block__head">
                  <label htmlFor={`enter-dur-${element.id}`}>Durasi</label>
                  <span className="studio-pill-count">{enter.durationSec.toFixed(1)} dtk</span>
                </div>
                <input
                  id={`enter-dur-${element.id}`}
                  type="range"
                  min={ENTER_DURATION_RANGE.min}
                  max={ENTER_DURATION_RANGE.max}
                  step={ENTER_DURATION_RANGE.step}
                  value={enter.durationSec}
                  disabled={enter.controlsDisabled}
                  onChange={(e) => onPatch({ enterDurationSec: Number(e.target.value) }, `enter-dur-${element.id}`)}
                  className="irv-range"
                />
              </div>
              {enter.showDistance && (
                <div className="studio-section-block">
                  <div className="studio-section-block__head">
                    <label htmlFor={`enter-dist-${element.id}`}>Jarak gerak</label>
                    <span className="studio-pill-count">{Math.round(enter.distancePx)} px</span>
                  </div>
                  <input
                    id={`enter-dist-${element.id}`}
                    type="range"
                    min={ENTER_DISTANCE_RANGE.min}
                    max={ENTER_DISTANCE_RANGE.max}
                    step={ENTER_DISTANCE_RANGE.step}
                    value={enter.distancePx}
                    disabled={enter.controlsDisabled}
                    onChange={(e) => onPatch({ enterDistancePx: Number(e.target.value) }, `enter-dist-${element.id}`)}
                    className="irv-range"
                  />
                </div>
              )}
              <div className="sx-hint">Dijalankan di undangan, bukan di kanvas studio.</div>
            </div>
            <div className="studio-field">
              <span className="studio-label">Gerak Berulang</span>
              <LoopAnimationPicker
                value={element.animation ?? 'none'}
                onChange={(animation) => onPatch({ animation })}
              />
            </div>
            <div className="studio-section-block">
              <div className="studio-section-block__head">
                <span>Durasi Siklus</span>
                <span className="studio-pill-count">{element.durationSec ?? 6} dtk</span>
              </div>
              <input
                type="range"
                min={2}
                max={20}
                value={element.durationSec ?? 6}
                onChange={(e) => onPatch({ durationSec: Number(e.target.value) }, `dur-${element.id}`)}
                className="irv-range"
              />
            </div>
            {config && <InteractionFields config={config} element={element} onPatch={onPatch} />}
          </div>
          );
        })()}


    </>
  );
}

/* ── Blocks studio: element inspector with Isi / Gaya / Gerak / Atur (px) ── */

export type ElementInspectorTab = 'isi' | 'gaya' | 'gerak' | 'atur';

const ELEMENT_TABS: ReadonlyArray<{ id: ElementInspectorTab; label: string }> = [
  { id: 'isi', label: 'Isi' },
  { id: 'gaya', label: 'Gaya' },
  { id: 'gerak', label: 'Gerak' },
  { id: 'atur', label: 'Atur' },
];

export const ELEMENT_KIND_LABELS: Record<CanvasElement['kind'], string> = {
  text: 'Teks',
  photoFrame: 'Foto',
  button: 'Tombol',
  divider: 'Garis',
  ornament: 'Hiasan',
  widget: 'Isi undangan',
  shape: 'Bentuk',
  gradientOverlay: 'Gradasi',
  video: 'Video',
  musicToggle: 'Tombol musik',
  navMenu: 'Menu',
};

const POSITION_MODES: ReadonlyArray<{ id: 'free' | 'flow' | 'sticky'; label: string }> = [
  { id: 'free', label: 'Bebas' },
  { id: 'flow', label: 'Ikut alur' },
  { id: 'sticky', label: 'Nempel' },
];

const ANCHORS: ReadonlyArray<{ id: AnchorY; label: string }> = [
  { id: 'top', label: 'Atas' },
  { id: 'center', label: 'Tengah' },
  { id: 'bottom', label: 'Bawah' },
];

const X_MIN = -200;
const X_MAX = 366;
const POS_MIN = -200;
const POS_MAX = 2600;
const WIDTH_MIN = 8;
const WIDTH_MAX = 600;
const SPACING_MAX = 2400;

interface BlocksElementAturProps {
  block: StudioBlock;
  element: CanvasElement;
  dispatch: (action: StudioAction) => void;
  /** "Kunci tampilan": position, size and rotation are read-only (content and style stay editable). */
  layoutLocked?: boolean;
  /** Revision 2 templates: shows "Awal tersembunyi" (`startHidden`, Fase D2). */
  startHiddenAvailable?: boolean;
  /** Revision 2 blocks: the Detail Acara widget may be deleted (Fase E3). */
  eventDetailsOptional?: boolean;
}

/** Atur tab: position mode and px geometry, edited through reducer actions. */
export function BlocksElementAtur({ block, element, dispatch, layoutLocked = false, startHiddenAvailable = false, eventDetailsOptional = false }: BlocksElementAturProps) {
  const mode = element.positionMode ?? 'free';
  const patch = (p: Partial<CanvasElement>, key?: string) =>
    dispatch({
      type: 'updateElement',
      blockId: block.id,
      elementId: element.id,
      patch: clampElementPatch(element, p, block.height.mode === 'auto' ? null : designHeightOfBlock(block)),
      mergeKey: key ? `atur-${key}-${element.id}` : undefined,
    });
  const isWidget = element.kind === 'widget';
  const isNav = element.kind === 'navMenu';
  const isFixed = isFixedLayerElement(element);
  // The gallery belongs in the flow: "Posisi" only shows for one that is not, so it can be set back.
  const isGallery = isWidget && element.widgetKey === 'gallery';
  const removable = canRemoveElement(element, eventDetailsOptional);
  // A per-element lock (Lapisan panel or "Kunci posisi") freezes position, size and rotation here too.
  const elementLocked = Boolean(element.locked);
  const geomLocked = layoutLocked || elementLocked;
  const elementLockHint = elementLocked && !layoutLocked && (
    <div className="sx-hint">Elemen terkunci. Buka kunci di panel Lapisan.</div>
  );
  return (
    <>
      {isFixed ? (
        <div className="sx-hint">
          {isNav
            ? 'Menu terpasang tetap di bingkai layar. Ubah posisi atas atau bawah di tab Gaya.'
            : 'Tombol musik terpasang tetap di pojok layar. Ubah letaknya di tab Gaya.'}
        </div>
      ) : (
        <>
          {(!isGallery || mode !== 'flow') && (
            <Field label="Posisi">
              <Seg label="Posisi" options={POSITION_MODES} value={mode} onChange={(m) => dispatch({ type: 'setPositionMode', mode: m })} />
            </Field>
          )}

          {mode === 'free' && (
            <>
              <Field label="Letak & ukuran">
                <div className="sx-nums">
                  <NumberBox label="X" value={element.x} min={X_MIN} max={X_MAX} disabled={geomLocked} onCommit={(x) => patch({ x }, 'x')} />
                  <NumberBox label="Y" value={element.y} min={POS_MIN} max={POS_MAX} disabled={geomLocked} onCommit={(y) => patch({ y }, 'y')} />
                  <NumberBox label="Lebar" value={element.width} min={WIDTH_MIN} max={WIDTH_MAX} disabled={geomLocked} onCommit={(width) => patch({ width }, 'w')} />
                  {element.heightPx !== undefined && (
                    <NumberBox label="Tinggi" value={element.heightPx} min={8} max={SPACING_MAX} disabled={geomLocked} onCommit={(heightPx) => patch({ heightPx }, 'h')} />
                  )}
                </div>
              </Field>
              {layoutLocked && <div className="sx-hint">Tampilan terkunci. Buka kunci di bilah atas untuk menggeser, mengubah ukuran, atau memutar.</div>}
              {elementLockHint}
              <Slider label="Lebar" value={Math.round(element.width)} min={WIDTH_MIN} max={WIDTH_MAX} unit=" px" disabled={geomLocked} onChange={(width) => patch({ width }, 'w')} />
              <Slider label="Rotasi" value={Math.round(element.rotation ?? 0)} min={-180} max={180} unit="°" disabled={geomLocked} onChange={(rotation) => patch({ rotation }, 'rot')} />
              <Field label="Menempel ke">
                <Seg label="Menempel ke" options={ANCHORS} value={element.anchorY ?? 'top'} onChange={(anchorY) => patch({ anchorY })} />
              </Field>
              <div className="sx-hint">Di HP yang lebih pendek, elemen tetap menempel ke tepi bagian yang dipilih.</div>
            </>
          )}

          {mode === 'flow' && (
            <>
              <Field label="Jarak">
                <div className="sx-nums">
                  <NumberBox label="Atas" value={element.marginTopPx ?? 0} min={0} max={SPACING_MAX} onCommit={(marginTopPx) => patch({ marginTopPx }, 'mt')} />
                  <NumberBox label="Bawah" value={element.marginBottomPx ?? 0} min={0} max={SPACING_MAX} onCommit={(marginBottomPx) => patch({ marginBottomPx }, 'mb')} />
                  {!isWidget && (
                    <NumberBox label="Lebar" value={element.width} min={WIDTH_MIN} max={WIDTH_MAX} disabled={geomLocked} onCommit={(width) => patch({ width }, 'w')} />
                  )}
                </div>
              </Field>
              {!isWidget && elementLockHint}
              <div className="sx-hint">Elemen ikut alur tersusun dari atas ke bawah di dalam bagian.</div>
            </>
          )}

          {mode === 'sticky' && (
            <Field label="Jarak dari atas">
              <div className="sx-nums">
                <NumberBox label="Atas" value={element.stickyTopPx ?? 16} min={0} max={SPACING_MAX} onCommit={(stickyTopPx) => patch({ stickyTopPx }, 'st')} />
              </div>
            </Field>
          )}

          <Toggle label="Kunci posisi" checked={Boolean(element.locked)} onChange={(locked) => patch({ locked })} />
        </>
      )}

      {startHiddenAvailable && (
        <>
          <Toggle
            label="Awal tersembunyi"
            checked={Boolean(element.startHidden)}
            onChange={(on) => patch({ startHidden: on || undefined })}
          />
          <div className="sx-hint">
            Elemen tidak tampil saat undangan dibuka. Munculkan lewat elemen lain dengan aksi Tampilkan/sembunyikan
            elemen. Di studio tetap terlihat dengan lencana; nyalakan Coba untuk melihat hasilnya.
          </div>
        </>
      )}

      <div className="sx-field sx-row">
        {!isNav && (
          <button
            type="button"
            className="sx-btn sx-btn--ghost"
            disabled={isWidget}
            title={isWidget ? 'Isi undangan tidak bisa diduplikat' : undefined}
            onClick={() => dispatch({ type: 'duplicateElement' })}
          >
            Duplikat
          </button>
        )}
        <button
          type="button"
          className="sx-btn sx-btn--ghost sx-btn--danger"
          disabled={!removable}
          title={removable ? undefined : 'Detail acara wajib ada dan tidak bisa dihapus'}
          onClick={() => dispatch({ type: 'removeElement' })}
        >
          Hapus
        </button>
      </div>
    </>
  );
}

interface BlocksElementInspectorProps {
  block: StudioBlock;
  blockLabel: string;
  element: CanvasElement;
  tab: ElementInspectorTab;
  onTabChange: (tab: ElementInspectorTab) => void;
  dispatch: (action: StudioAction) => void;
  images: readonly StudioImageAsset[];
  videos?: readonly StudioVideoAsset[];
  uploading: boolean;
  onUploadImage: (file: File) => Promise<number | null>;
  onPhotoReplaced?: () => void;
  /** Whether the element still exists in the current config (guards late upload results). */
  elementExists?: (blockId: string, elementId: string) => boolean;
  layoutLocked?: boolean;
  /** Panggung 3D: where the timeline stands. */
  sceneAt?: number;
  /** Whole config: the "Interaksi" section needs the block list and render revision. */
  config?: TemplateConfigV1;
  /** Per-app font map loaded via next/font in the hosting app. */
  fontMap?: StudioFontMap;
}

/** Natural size of the asset behind `order`, read once per blob; null while unknown or for Otomatis. */
function useAssetNaturalSize(images: readonly StudioImageAsset[], order: number | undefined): { w: number; h: number } | null {
  const cache = useRef(new WeakMap<Blob, { w: number; h: number } | null>());
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const blob = order === undefined ? undefined : images.find((a) => a.order === order)?.blob;
  useEffect(() => {
    if (!blob) {
      setSize(null);
      return;
    }
    if (cache.current.has(blob)) {
      setSize(cache.current.get(blob) ?? null);
      return;
    }
    setSize(null);
    let cancelled = false;
    void readImageSize(blob).then((s) => {
      cache.current.set(blob, s);
      if (!cancelled) setSize(s);
    });
    return () => {
      cancelled = true;
    };
  }, [blob]);
  return size;
}

/** Right inspector of the blocks studio for the selected element. */
export function BlocksElementInspector({ block, blockLabel, element, tab, onTabChange, dispatch, images, videos, uploading, onUploadImage, onPhotoReplaced, elementExists, layoutLocked = false, sceneAt = 0, config, fontMap }: BlocksElementInspectorProps) {
  const photoNaturalSize = useAssetNaturalSize(images, element.kind === 'photoFrame' ? element.imageAssetOrder : undefined);
  const kindLabel = ELEMENT_KIND_LABELS[element.kind] ?? element.kind;
  const bound = element.kind === 'text' && element.bindingKey && element.bindingKey !== 'none';
  return (
    <aside className="sx-insp" aria-label="Pengaturan elemen">
      <div className="sx-insp__h">
        <div className="sx-insp__ic" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d={ELEMENT_KIND_ICON_PATHS[element.kind] ?? ELEMENT_KIND_ICON_PATHS.text} />
          </svg>
        </div>
        <div>
          <b>{element.label || kindLabel}</b>
          <div className="sx-crumb">
            {blockLabel} › <span>{kindLabel}{bound ? ' · tersambung ke data' : ''}</span>
          </div>
        </div>
      </div>
      <InspectorTabs tabs={ELEMENT_TABS} active={tab} onChange={onTabChange} label="Pengaturan elemen" />
      <div className="sx-insp__b sx-insp__b--fields">
        {tab === 'atur' ? (
          <BlocksElementAtur
            block={block}
            element={element}
            dispatch={dispatch}
            layoutLocked={layoutLocked}
            startHiddenAvailable={config?.renderRevision === 2}
            eventDetailsOptional={isEventDetailsOptional(config)}
          />
        ) : (
          <>
            {tab === 'gerak' && !isFixedLayerElement(element) && (
              <ElementSceneFields
                block={block}
                element={element}
                at={sceneAt}
                onPatch={(patch, mergeKey) =>
                  dispatch({ type: 'updateElement', blockId: block.id, elementId: element.id, patch, mergeKey })
                }
              />
            )}
            <ElementTabBody
              element={element}
              tab={tab}
              images={images}
              videos={videos}
              uploading={uploading}
              onUploadImage={onUploadImage}
              onPhotoReplaced={onPhotoReplaced}
              photoNaturalSize={photoNaturalSize}
              config={config}
              fontMap={fontMap}
              layoutLocked={layoutLocked}
              elementStillExists={elementExists ? () => elementExists(block.id, element.id) : undefined}
              onPatch={(patch, mergeKey) =>
                dispatch({ type: 'updateElement', blockId: block.id, elementId: element.id, patch, mergeKey })
              }
            />
          </>
        )}
      </div>
    </aside>
  );
}
