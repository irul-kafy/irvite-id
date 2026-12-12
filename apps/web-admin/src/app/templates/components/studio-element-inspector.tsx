'use client';

import React from 'react';
import type {
  CanvasBindingKey,
  CanvasElement,
} from '../utils/template-studio-model';
import { BLOCK_LIMITS, type AnchorY, type StudioBlock } from '../utils/studio-blocks';
import { canRemoveElement, type StudioAction } from '../utils/studio-reducer';
import { Field, InspectorTabs, NumberBox, Seg, Slider, Toggle } from './studio/inspector-controls';

interface StudioElementInspectorProps {
  element: CanvasElement;
  activeTab: 'isi' | 'gaya' | 'gerak' | 'atur';
  onTabChange: (tab: 'isi' | 'gaya' | 'gerak' | 'atur') => void;
  onPatch: (patch: Partial<CanvasElement>) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function StudioElementInspector({
  element,
  activeTab,
  onTabChange,
  onPatch,
  onDelete,
  onClose,
}: StudioElementInspectorProps) {
  return (
    <>
      <div className="irv-drawer-head">
        <div>
          <span className="irv-inspector-eyebrow">
            {element.scope === 'cover' ? 'Sampul' : 'Isi Undangan'} • {element.kind}
          </span>
          <h2 className="irv-drawer-title">{element.label}</h2>
        </div>
        <button
          type="button"
          className="irv-icon-pill-btn"
          onClick={onClose}
          aria-label="Tutup inspeksi elemen"
        >
          ✕
        </button>
      </div>

      <div className="irv-inspector-tabs">
        {(['isi', 'gaya', 'gerak', 'atur'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            className={`irv-inspector-tab ${activeTab === tab ? 'irv-inspector-tab--active' : ''}`}
            onClick={() => onTabChange(tab)}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      <div className="irv-drawer-body">
        {activeTab !== 'atur' && (
          <ElementTabBody element={element} tab={activeTab} variant="legacy" onPatch={(patch) => onPatch(patch)} />
        )}

        {activeTab === 'atur' && (
          <div className="studio-drawer-stack">
            <div className="studio-field">
              <span className="studio-label">Posisi Elemen</span>
              <div className="irv-chip-row">
                {([
                  { id: 'free', label: 'Bebas' },
                  { id: 'flow', label: 'Ikut alur' },
                ] as const).map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    className={`irv-chip ${(element.positionMode ?? 'free') === pm.id ? 'irv-chip--active' : ''}`}
                    onClick={() => onPatch({ positionMode: pm.id })}
                  >
                    {pm.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="studio-section-block">
              <div className="studio-section-block__head">
                <span>Lebar Elemen</span>
                <span className="studio-pill-count">{element.width}%</span>
              </div>
              <input
                type="range"
                min={8}
                max={100}
                value={element.width}
                onChange={(e) => onPatch({ width: Number(e.target.value) })}
                className="irv-range"
              />
            </div>

            <div className="studio-section-block">
              <div className="studio-section-block__head">
                <span>Posisi X</span>
                <span className="studio-pill-count">{element.x}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={element.x}
                onChange={(e) => onPatch({ x: Number(e.target.value) })}
                className="irv-range"
              />
            </div>

            <div className="studio-section-block">
              <div className="studio-section-block__head">
                <span>Posisi Y</span>
                <span className="studio-pill-count">{element.y}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={element.y}
                onChange={(e) => onPatch({ y: Number(e.target.value) })}
                className="irv-range"
              />
            </div>

            <div className="studio-section-block">
              <div className="studio-section-block__head">
                <span>Putar (°)</span>
                <span className="studio-pill-count">{element.rotation ?? 0}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                value={element.rotation ?? 0}
                onChange={(e) => onPatch({ rotation: Number(e.target.value) })}
                className="irv-range"
              />
            </div>

            <label className="irv-toggle-row">
              <span>Kunci Posisi di Kanvas</span>
              <input
                type="checkbox"
                checked={Boolean(element.locked)}
                onChange={(e) => onPatch({ locked: e.target.checked })}
              />
            </label>

            <button type="button" className="irv-btn-danger-outline" onClick={onDelete}>
              Hapus Elemen Ini
            </button>
          </div>
        )}
      </div>
    </>
  );
}

const LEGACY_BINDING_KEYS: readonly CanvasBindingKey[] = ['none', 'coupleTitle', 'eventDate', 'guestName', 'introText', 'closingText'];
const BLOCKS_BINDING_KEYS: readonly CanvasBindingKey[] = [
  'none',
  'coupleTitle',
  'partnerOneName',
  'partnerTwoName',
  'eventDate',
  'eventTime',
  'locationName',
  'locationAddress',
  'guestName',
  'introText',
  'closingText',
];

const BINDING_OPTION_LABELS: Record<CanvasBindingKey, string> = {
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
};

export type ElementPatchFn = (patch: Partial<CanvasElement>, mergeKey?: string) => void;

interface ElementTabBodyProps {
  element: CanvasElement;
  tab: 'isi' | 'gaya' | 'gerak';
  /** `blocks`: new studio (no scope, all binding keys, fallback text, photo from Aset). */
  variant: 'legacy' | 'blocks';
  onPatch: ElementPatchFn;
  /** Orders of the template's `image` assets (blocks variant, photoFrame). */
  imageOrders?: readonly number[];
}

/** Isi / Gaya / Gerak fields shared by the legacy studio and the blocks studio. */
export function ElementTabBody({ element, tab, variant, onPatch, imageOrders = [] }: ElementTabBodyProps) {
  const blocks = variant === 'blocks';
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

            {!blocks && (
            <div className="studio-field">
              <span className="studio-label">Area Tampil</span>
              <div className="irv-chip-row">
                {([
                  { id: 'cover', label: 'Sampul' },
                  { id: 'page', label: 'Isi Undangan' },
                ] as const).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    className={`irv-chip ${element.scope === sc.id ? 'irv-chip--active' : ''}`}
                    onClick={() => onPatch({ scope: sc.id })}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>
            )}

            {(element.kind === 'text' || element.kind === 'button') && (
              <>
                {element.kind === 'text' && (
                  <div className="studio-field">
                    <label className="studio-label">Sumber Data Otomatis</label>
                    <select
                      className="studio-select"
                      value={element.bindingKey ?? 'none'}
                      onChange={(e) =>
                        onPatch({ bindingKey: e.target.value as CanvasBindingKey })
                      }
                    >
                      {(blocks ? BLOCKS_BINDING_KEYS : LEGACY_BINDING_KEYS).map((key) => (
                        <option key={key} value={key}>
                          {BINDING_OPTION_LABELS[key]}
                        </option>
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

                {blocks && element.kind === 'text' && bound && (
                  <>
                    <div className="sx-hint">
                      <b>Teks ini tersambung ke data {BINDING_DATA_LABELS[element.bindingKey!]}.</b> Isinya otomatis
                      mengikuti data undangan klien. Gaya dan posisinya tetap seperti yang kamu atur.
                    </div>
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
                        value={element.fallbackText ?? ''}
                        onChange={(e) => onPatch({ fallbackText: e.target.value }, `fallback-${element.id}`)}
                      />
                    </div>
                  </>
                )}
              </>
            )}

            {blocks && element.kind === 'photoFrame' && (
              <div className="studio-field">
                <label className="studio-label" htmlFor={`photo-${element.id}`}>
                  Foto di bingkai
                </label>
                <select
                  id={`photo-${element.id}`}
                  className="studio-select"
                  value={element.imageAssetOrder ?? ''}
                  onChange={(e) =>
                    onPatch({ imageAssetOrder: e.target.value === '' ? undefined : Number(e.target.value) })
                  }
                >
                  <option value="">Foto utama undangan (otomatis)</option>
                  {imageOrders.map((order) => (
                    <option key={order} value={order}>
                      Foto {order + 1} dari Aset
                    </option>
                  ))}
                </select>
              </div>
            )}

            {blocks && element.kind === 'widget' && (
              <div className="sx-hint">
                <b>Isi undangan ini tersambung ke data.</b> Isinya otomatis mengikuti data acara klien.
              </div>
            )}

            {element.kind === 'button' && (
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
            {(element.kind === 'text' || element.kind === 'button') && (
              <>
                <div className="studio-field">
                  <label className="studio-label">Font</label>
                  <select
                    className="studio-select"
                    value={element.fontFamily ?? 'body'}
                    onChange={(e) =>
                      onPatch({
                        fontFamily: e.target.value as CanvasElement['fontFamily'],
                      })
                    }
                  >
                    <option value="heading">Ikut Font Judul Tema</option>
                    <option value="body">Ikut Font Isi Tema</option>
                    <option value="PLAYFAIR_DISPLAY">Playfair Display</option>
                    <option value="LORA">Lora</option>
                    <option value="MONTSERRAT">Montserrat</option>
                    <option value="INTER">Inter</option>
                  </select>
                </div>

                <div className="studio-section-block">
                  <div className="studio-section-block__head">
                    <span>Ukuran Teks</span>
                    <span className="studio-pill-count">{element.fontSizePx ?? 16} px</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={56}
                    value={element.fontSizePx ?? 16}
                    onChange={(e) => onPatch({ fontSizePx: Number(e.target.value) }, `size-${element.id}`)}
                    className="irv-range"
                  />
                </div>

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

            <div className="studio-field">
              <label className="studio-label">Warna Elemen / Teks</label>
              <input
                type="color"
                value={element.color || '#19382C'}
                onChange={(e) => onPatch({ color: e.target.value }, `color-${element.id}`)}
                style={{ width: '100%', height: 36, borderRadius: 8, border: '1px solid #cbd5e1' }}
              />
            </div>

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

            {element.kind === 'photoFrame' && (
              <div className="studio-field">
                <span className="studio-label">Bentuk Bingkai</span>
                <div className="irv-chip-row">
                  {(['arch', 'circle', 'square', 'none'] as const).map((sh) => (
                    <button
                      key={sh}
                      type="button"
                      className={`irv-chip ${(element.frameShape ?? 'arch') === sh ? 'irv-chip--active' : ''}`}
                      onClick={() => onPatch({ frameShape: sh })}
                    >
                      {sh === 'arch' ? 'Lengkung' : sh === 'circle' ? 'Bulat' : sh === 'square' ? 'Kotak' : 'Asli'}
                    </button>
                  ))}
                </div>
              </div>
            )}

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
          </div>
        )}

        {tab === 'gerak' && (
          <div className="studio-drawer-stack">
            <div className="studio-field">
              <label className="studio-label">Gerak Berulang</label>
              <select
                className="studio-select"
                value={element.animation ?? 'none'}
                onChange={(e) =>
                  onPatch({
                    animation: e.target.value as CanvasElement['animation'],
                  })
                }
              >
                <option value="none">Diam</option>
                <option value="float-slow">Melayang Pelan</option>
                <option value="float-reverse">Melayang Balik</option>
                <option value="sway-gentle">Goyang Angin</option>
                <option value="pulse-glow">Berkilau Halus</option>
              </select>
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
          </div>
        )}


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

const POS_MIN = -200;
const POS_MAX = 2600;
const WIDTH_MIN = 5;
const WIDTH_MAX = 780;
const SPACING_MAX = 2400;

interface BlocksElementAturProps {
  block: StudioBlock;
  element: CanvasElement;
  dispatch: (action: StudioAction) => void;
}

/** Atur tab: position mode and px geometry, edited through reducer actions. */
export function BlocksElementAtur({ block, element, dispatch }: BlocksElementAturProps) {
  const mode = element.positionMode ?? 'free';
  const patch = (p: Partial<CanvasElement>, key?: string) =>
    dispatch({ type: 'updateElement', blockId: block.id, elementId: element.id, patch: p, mergeKey: key ? `atur-${key}-${element.id}` : undefined });
  const isWidget = element.kind === 'widget';
  const removable = canRemoveElement(element);
  return (
    <>
      <Field label="Posisi">
        <Seg label="Posisi" options={POSITION_MODES} value={mode} onChange={(m) => dispatch({ type: 'setPositionMode', mode: m })} />
      </Field>

      {mode === 'free' && (
        <>
          <Field label="Letak & ukuran">
            <div className="sx-nums">
              <NumberBox label="X" value={element.x} min={POS_MIN} max={POS_MAX} onCommit={(x) => patch({ x }, 'x')} />
              <NumberBox label="Y" value={element.y} min={POS_MIN} max={POS_MAX} onCommit={(y) => patch({ y }, 'y')} />
              <NumberBox label="Lebar" value={element.width} min={WIDTH_MIN} max={WIDTH_MAX} onCommit={(width) => patch({ width }, 'w')} />
              {element.heightPx !== undefined && (
                <NumberBox label="Tinggi" value={element.heightPx} min={1} max={SPACING_MAX} onCommit={(heightPx) => patch({ heightPx }, 'h')} />
              )}
            </div>
          </Field>
          <Slider label="Lebar" value={Math.round(element.width)} min={WIDTH_MIN} max={BLOCK_LIMITS.refWidth} unit=" px" onChange={(width) => patch({ width }, 'w')} />
          <Slider label="Rotasi" value={Math.round(element.rotation ?? 0)} min={-180} max={180} unit="°" onChange={(rotation) => patch({ rotation }, 'rot')} />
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
                <NumberBox label="Lebar" value={element.width} min={WIDTH_MIN} max={WIDTH_MAX} onCommit={(width) => patch({ width }, 'w')} />
              )}
            </div>
          </Field>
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

      <div className="sx-field sx-row">
        <button
          type="button"
          className="sx-btn sx-btn--ghost"
          disabled={isWidget}
          title={isWidget ? 'Isi undangan tidak bisa diduplikat' : undefined}
          onClick={() => dispatch({ type: 'duplicateElement' })}
        >
          Duplikat
        </button>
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
  imageOrders: readonly number[];
}

/** Right inspector of the blocks studio for the selected element. */
export function BlocksElementInspector({ block, blockLabel, element, tab, onTabChange, dispatch, imageOrders }: BlocksElementInspectorProps) {
  const kindLabel = ELEMENT_KIND_LABELS[element.kind] ?? element.kind;
  const bound = element.kind === 'text' && element.bindingKey && element.bindingKey !== 'none';
  return (
    <aside className="sx-insp" aria-label="Pengaturan elemen">
      <div className="sx-insp__h">
        <div className="sx-insp__ic" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 6V4h14v2M12 4v16M9 20h6" />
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
          <BlocksElementAtur block={block} element={element} dispatch={dispatch} />
        ) : (
          <ElementTabBody
            element={element}
            tab={tab}
            variant="blocks"
            imageOrders={imageOrders}
            onPatch={(patch, mergeKey) =>
              dispatch({ type: 'updateElement', blockId: block.id, elementId: element.id, patch, mergeKey })
            }
          />
        )}
      </div>
    </aside>
  );
}
