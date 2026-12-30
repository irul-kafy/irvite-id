'use client';

import React from 'react';
import {
  BLOCK_LIMITS,
  blockLabel,
  eventDetailsOptional,
  fixedHeightSeedPx,
  setBlockImageBackground,
  type BlockBackground,
  type BlockOverlay,
  type StudioBlock,
} from '../../utils/studio-blocks';
import type { StudioAction } from '../../utils/studio-reducer';
import type { TemplateConfigV1 } from '../../utils/template-studio-model';
import { BlobImage, UploadPhotoButton } from './panel-assets';
import { ColorBox, Field, InspectorTabs, NumberBox, Seg, Slider, Toggle, hexOr } from './inspector-controls';
import type { StudioImageAsset } from './use-image-assets';
import type { StudioVideoAsset } from './use-video-assets';
import { VideoPicker } from './video-fields';

export type BlockInspectorTab = 'isi' | 'latar' | 'gerak' | 'atur';

const TABS: ReadonlyArray<{ id: BlockInspectorTab; label: string }> = [
  { id: 'isi', label: 'Isi' },
  { id: 'latar', label: 'Latar' },
  { id: 'gerak', label: 'Gerak' },
  { id: 'atur', label: 'Atur' },
];

const BG_TYPES: ReadonlyArray<{ id: BlockBackground['type']; label: string }> = [
  { id: 'none', label: 'Polos' },
  { id: 'color', label: 'Warna' },
  { id: 'gradient', label: 'Gradasi' },
  { id: 'image', label: 'Foto' },
  { id: 'video', label: 'Video' },
];

const FITS: ReadonlyArray<{ id: NonNullable<BlockBackground['fit']>; label: string }> = [
  { id: 'cover', label: 'Penuhi' },
  { id: 'contain', label: 'Pas' },
  { id: 'repeat', label: 'Ulang' },
];

const OVERLAY_DIRECTIONS: ReadonlyArray<{ id: BlockOverlay['direction']; label: string; preview: string }> = [
  { id: 'none', label: 'Tanpa', preview: 'none' },
  { id: 'bottom', label: 'Bawah', preview: 'linear-gradient(180deg,transparent,rgba(0,0,0,.4))' },
  { id: 'top', label: 'Atas', preview: 'linear-gradient(0deg,transparent,rgba(0,0,0,.4))' },
  { id: 'left', label: 'Kiri', preview: 'linear-gradient(90deg,rgba(0,0,0,.4),transparent)' },
  { id: 'right', label: 'Kanan', preview: 'linear-gradient(270deg,rgba(0,0,0,.4),transparent)' },
  { id: 'edges', label: 'Pinggir', preview: 'radial-gradient(circle,transparent 40%,rgba(0,0,0,.4))' },
  { id: 'even', label: 'Merata', preview: 'linear-gradient(rgba(0,0,0,.22),rgba(0,0,0,.22))' },
];

const HEIGHT_MODES: ReadonlyArray<{ id: StudioBlock['height']['mode']; label: string }> = [
  { id: 'auto', label: 'Ikut isi' },
  { id: 'screen', label: '1 layar' },
  { id: 'fixed', label: 'Atur' },
];

const COVER_TRANSITIONS: ReadonlyArray<{ id: NonNullable<TemplateConfigV1['entrance']>['coverTransition'] & string; label: string }> = [
  { id: 'slide-up', label: 'Geser ke atas' },
  { id: 'slide-down', label: 'Geser ke bawah' },
  { id: 'fade-zoom', label: 'Pudar & perbesar' },
  { id: 'fade-blur', label: 'Pudar berkabut' },
  { id: 'split-curtain', label: 'Tirai terbelah' },
  { id: 'split-vertical', label: 'Terbelah atas-bawah' },
  { id: 'iris-out', label: 'Lingkaran mengecil' },
  { id: 'book-flip', label: 'Buka buku 3D' },
  { id: 'envelope-flip', label: 'Lipat amplop 3D' },
  { id: 'zoom-out', label: 'Mengecil & pudar' },
];

type BlockPatch = Partial<Omit<StudioBlock, 'id' | 'kind' | 'elements'>>;

const DEFAULT_OVERLAY: BlockOverlay = { direction: 'bottom', color: '#000000', opacity: 0.45, reach: 60 };

interface BlockInspectorProps {
  block: StudioBlock;
  config: TemplateConfigV1;
  tab: BlockInspectorTab;
  onTabChange: (tab: BlockInspectorTab) => void;
  dispatch: (action: StudioAction) => void;
  images: StudioImageAsset[];
  videos?: readonly StudioVideoAsset[];
  uploading: boolean;
  /** Upload a photo; resolves to its `image` order (null on failure). */
  onUploadImage: (file: File) => Promise<number | null>;
  onOpenAssets: () => void;
}

export function BlockInspector({
  block,
  config,
  tab,
  onTabChange,
  dispatch,
  images,
  videos = [],
  uploading,
  onUploadImage,
  onOpenAssets,
}: BlockInspectorProps) {
  const theme = config.theme;
  const bg: BlockBackground = block.background ?? { type: 'none' };
  const isCover = block.kind === 'cover';
  const isDetails = block.kind === 'eventDetails' && !eventDetailsOptional(config);

  const patchBlock = (patch: BlockPatch, mergeKey?: string) =>
    dispatch({ type: 'updateBlock', blockId: block.id, patch, mergeKey });
  const setBg = (next: BlockBackground, mergeKey?: string) =>
    patchBlock({ background: next }, mergeKey ? `${mergeKey}-${block.id}` : undefined);

  const changeType = (type: BlockBackground['type']) => {
    if (type === bg.type) return;
    const overlay = bg.overlay;
    if (type === 'none') setBg(overlay ? { type, overlay } : { type });
    else if (type === 'color') setBg({ type, color: hexOr(bg.color, theme.backgroundColor), overlay });
    else if (type === 'gradient')
      setBg({ type, gradient: bg.gradient ?? { from: theme.backgroundColor, to: theme.primaryColor, angle: 180 }, overlay });
    else if (type === 'video')
      setBg({
        type,
        videoAssetOrder: bg.videoAssetOrder ?? videos[0]?.order,
        color: bg.color,
        overlay: overlay ?? DEFAULT_OVERLAY,
      });
    else
      setBg({
        type,
        imageAssetOrder: bg.imageAssetOrder ?? images[0]?.order,
        fit: bg.fit ?? 'cover',
        color: bg.color,
        overlay: overlay ?? DEFAULT_OVERLAY,
      });
  };

  const overlay = bg.overlay ?? { ...DEFAULT_OVERLAY, direction: 'none' as const };
  const setOverlay = (patch: Partial<BlockOverlay>, mergeKey?: string) =>
    setBg({ ...bg, overlay: { ...overlay, ...patch } }, mergeKey);
  // A scrim also makes sense over the cover's fallback template photo.
  const showOverlay = bg.type === 'image' || bg.type === 'video' || (bg.type === 'none' && isCover);
  const selectedImage = images.find((a) => a.order === bg.imageAssetOrder);

  // Switching to Atur starts at the block's current height so its content is not clipped.
  const fixedPx = fixedHeightSeedPx(block);

  return (
    <aside className="sx-insp" aria-label="Pengaturan bagian">
      <div className="sx-insp__h">
        <div className="sx-insp__ic" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="6" rx="1.5" />
            <rect x="3" y="11" width="18" height="10" rx="1.5" />
          </svg>
        </div>
        <div>
          <b>Bagian · {blockLabel(block)}</b>
          <div className="sx-crumb">
            {isCover ? 'Sampul' : 'Isi undangan'} › <span>{block.elements.length} elemen di dalamnya</span>
          </div>
        </div>
      </div>
      <InspectorTabs tabs={TABS} active={tab} onChange={onTabChange} label="Pengaturan bagian" />

      <div className="sx-insp__b">
        {tab === 'isi' && (
          <>
            <Field label="Nama bagian" htmlFor="sx-block-label">
              <input
                id="sx-block-label"
                className="sx-input"
                maxLength={80}
                value={block.label}
                onChange={(e) => patchBlock({ label: e.target.value }, `label-${block.id}`)}
              />
            </Field>
            <Toggle
              label="Sembunyikan bagian"
              checked={Boolean(block.hidden)}
              disabled={isDetails}
              title={isDetails ? 'Detail Acara tidak bisa disembunyikan' : undefined}
              onChange={(hidden) => patchBlock({ hidden })}
            />
            <div className="sx-hint">
              Klik elemen di dalam bagian untuk mengeditnya. Tambah elemen dari panel <b>Tambah</b>.
            </div>
          </>
        )}

        {tab === 'latar' && (
          <>
            <Field label="Jenis latar">
              <div className="sx-bgopts" role="group" aria-label="Jenis latar">
                {BG_TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`sx-bgopt sx-bgopt--${t.id}${bg.type === t.id ? ' on' : ''}`}
                    aria-pressed={bg.type === t.id}
                    onClick={() => changeType(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </Field>

            {bg.type === 'color' && (
              <Field label="Warna latar">
                <ColorBox label="Warna latar" value={hexOr(bg.color, theme.backgroundColor)} onChange={(color) => setBg({ ...bg, color }, 'bg-color')} />
              </Field>
            )}

            {bg.type === 'gradient' && bg.gradient && (
              <>
                <Field label="Warna gradasi">
                  <div className="sx-row">
                    <ColorBox label="Warna awal" value={hexOr(bg.gradient.from, theme.backgroundColor)} onChange={(from) => setBg({ ...bg, gradient: { ...bg.gradient!, from } }, 'grad-from')} />
                    <ColorBox label="Warna akhir" value={hexOr(bg.gradient.to, theme.primaryColor)} onChange={(to) => setBg({ ...bg, gradient: { ...bg.gradient!, to } }, 'grad-to')} />
                  </div>
                </Field>
                <Slider label="Arah gradasi" value={bg.gradient.angle} min={0} max={360} unit="°" onChange={(angle) => setBg({ ...bg, gradient: { ...bg.gradient!, angle } }, 'grad-angle')} />
              </>
            )}

            {bg.type === 'image' && (
              <>
                <Field label="Foto latar">
                  <div className="sx-imgpick">
                    <div className="sx-imgpick__th">{selectedImage && <BlobImage blob={selectedImage.blob} alt="" />}</div>
                    <div>
                      <b>{selectedImage ? `Foto ${selectedImage.order + 1}` : 'Belum ada foto'}</b>
                      <UploadPhotoButton
                        className="sx-linkbtn"
                        label={selectedImage ? 'Ganti dengan foto baru' : 'Unggah foto'}
                        busy={uploading}
                        disabled={images.length >= BLOCK_LIMITS.maxImageAssets}
                        onFile={(file) => {
                          void onUploadImage(file).then((order) => {
                            // Applied to the block's background at that moment, not the one captured here.
                            if (order !== null) {
                              const blockId = block.id;
                              dispatch({ type: 'updateConfig', recipe: (c) => setBlockImageBackground(c, blockId, order) });
                            }
                          });
                        }}
                      />
                    </div>
                  </div>
                  {images.length > 0 && (
                    <div className="sx-assets sx-assets--mini" role="group" aria-label="Pilih dari aset">
                      {images.map((a) => (
                        <button
                          key={a.order}
                          type="button"
                          className={`sx-asset${a.order === bg.imageAssetOrder ? ' on' : ''}`}
                          aria-pressed={a.order === bg.imageAssetOrder}
                          aria-label={`Pakai foto ${a.order + 1}`}
                          title={`Pakai foto ${a.order + 1}`}
                          onClick={() => setBg({ ...bg, imageAssetOrder: a.order })}
                        >
                          <BlobImage blob={a.blob} alt="" />
                        </button>
                      ))}
                    </div>
                  )}
                  <button type="button" className="sx-linkbtn" onClick={onOpenAssets}>
                    Buka Aset
                  </button>
                </Field>
                <Field label="Posisi foto">
                  <Seg label="Posisi foto" options={FITS} value={bg.fit ?? 'cover'} onChange={(fit) => setBg({ ...bg, fit })} />
                </Field>
              </>
            )}

            {bg.type === 'video' && (
              <Field label="Video latar">
                <VideoPicker
                  label="Video latar"
                  videos={videos}
                  value={bg.videoAssetOrder}
                  onPick={(videoAssetOrder) => setBg({ ...bg, videoAssetOrder })}
                  emptyHint="Unggah video di Aset untuk dipakai sebagai latar."
                />
                {videos.length > 0 && (
                  <div className="sx-hint">Latar video selalu tanpa suara. Sampul video tampil sebelum video dimuat.</div>
                )}
                <button type="button" className="sx-linkbtn" onClick={onOpenAssets}>
                  Buka Aset
                </button>
              </Field>
            )}

            {showOverlay && (
              <>
                <Field label={bg.type === 'image' ? 'Gradasi di atas foto (biar teks kebaca)' : bg.type === 'video' ? 'Gradasi di atas video (biar teks kebaca)' : 'Gradasi di atas latar'}>
                  <div className="sx-grad" role="group" aria-label={bg.type === 'video' ? 'Arah gradasi di atas video' : 'Arah gradasi di atas foto'}>
                    {OVERLAY_DIRECTIONS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        className={overlay.direction === d.id ? 'on' : ''}
                        aria-pressed={overlay.direction === d.id}
                        style={{ backgroundImage: d.preview }}
                        onClick={() => setOverlay({ direction: d.id })}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </Field>
                {overlay.direction !== 'none' && (
                  <>
                    <Field label="Warna gradasi">
                      <ColorBox label="Warna gradasi" value={hexOr(overlay.color, '#000000')} onChange={(color) => setOverlay({ color }, 'ov-color')} />
                    </Field>
                    <Slider label="Kepekatan" value={Math.round(overlay.opacity * 100)} min={0} max={100} unit="%" onChange={(v) => setOverlay({ opacity: v / 100 }, 'ov-opacity')} />
                    <Slider label="Jangkauan" value={Math.round(overlay.reach)} min={10} max={100} unit="%" onChange={(reach) => setOverlay({ reach }, 'ov-reach')} />
                  </>
                )}
              </>
            )}
          </>
        )}

        {tab === 'gerak' && (
          <>
            {isCover && (
              <Field label="Efek buka sampul">
                <div className="sx-tx-grid" role="group" aria-label="Efek buka sampul">
                  {COVER_TRANSITIONS.map((opt) => {
                    const active = (config.entrance?.coverTransition ?? 'slide-up') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        className={`sx-tx-btn${active ? ' on' : ''}`}
                        onClick={() =>
                          dispatch({
                            type: 'updateConfig',
                            recipe: (c) => ({ ...c, entrance: { ...c.entrance, coverTransition: opt.id } }),
                          })
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </Field>
            )}
            <div className="sx-hint">
              Tekan tombol <b>Coba</b> di bar atas untuk langsung melihat animasi buka sampul.
            </div>
          </>
        )}

        {tab === 'atur' && (
          <>
            <Field label="Tinggi bagian">
              <Seg
                label="Tinggi bagian"
                options={HEIGHT_MODES}
                value={block.height.mode}
                onChange={(mode) => patchBlock({ height: mode === 'fixed' ? { mode, px: fixedPx } : { mode } })}
              />
            </Field>
            {block.height.mode === 'fixed' && (
              <>
                <Slider
                  label="Tinggi"
                  value={fixedPx}
                  min={BLOCK_LIMITS.fixedHeightMin}
                  max={BLOCK_LIMITS.fixedHeightMax}
                  step={10}
                  unit=" px"
                  onChange={(px) => patchBlock({ height: { mode: 'fixed', px } }, `height-${block.id}`)}
                />
                <div className="sx-row">
                  <NumberBox
                    label="Tinggi"
                    value={fixedPx}
                    min={BLOCK_LIMITS.fixedHeightMin}
                    max={BLOCK_LIMITS.fixedHeightMax}
                    onCommit={(px) => patchBlock({ height: { mode: 'fixed', px } }, `height-${block.id}`)}
                  />
                </div>
              </>
            )}
            <div className="sx-hint">
              {block.height.mode === 'auto' && 'Tinggi mengikuti isi bagian.'}
              {block.height.mode === 'screen' && 'Bagian setinggi 1 layar HP tamu.'}
              {block.height.mode === 'fixed' && `Tinggi tetap ${BLOCK_LIMITS.fixedHeightMin}–${BLOCK_LIMITS.fixedHeightMax} px.`}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
