'use client';

import React from 'react';
import type {
  CanvasBindingKey,
  CanvasElement,
} from '../utils/template-studio-model';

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
        {activeTab === 'isi' && (
          <div className="studio-drawer-stack">
            <div className="studio-field">
              <label className="studio-label">Nama Elemen</label>
              <input
                className="studio-input"
                value={element.label}
                onChange={(e) => onPatch({ label: e.target.value })}
              />
            </div>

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
                      <option value="none">Teks Manual</option>
                      <option value="coupleTitle">Nama Mempelai (Otomatis)</option>
                      <option value="eventDate">Tanggal Acara (Otomatis)</option>
                      <option value="guestName">Nama Tamu (Kepada Yth.)</option>
                      <option value="introText">Kalimat Pembuka</option>
                      <option value="closingText">Kalimat Penutup</option>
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
                      onChange={(e) => onPatch({ text: e.target.value })}
                    />
                  </div>
                )}
              </>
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

        {activeTab === 'gaya' && (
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
                    onChange={(e) => onPatch({ fontSizePx: Number(e.target.value) })}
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
                onChange={(e) => onPatch({ color: e.target.value })}
                style={{ width: '100%', height: 36, borderRadius: 8, border: '1px solid #cbd5e1' }}
              />
            </div>

            {element.kind === 'button' && (
              <div className="studio-field">
                <label className="studio-label">Warna Latar Tombol</label>
                <input
                  type="color"
                  value={element.bgColor || '#19382C'}
                  onChange={(e) => onPatch({ bgColor: e.target.value })}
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
                onChange={(e) => onPatch({ opacity: Number(e.target.value) / 100 })}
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
                onChange={(e) => onPatch({ zIndex: Number(e.target.value) })}
                className="irv-range"
              />
            </div>
          </div>
        )}

        {activeTab === 'gerak' && (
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
                onChange={(e) => onPatch({ durationSec: Number(e.target.value) })}
                className="irv-range"
              />
            </div>
          </div>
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
