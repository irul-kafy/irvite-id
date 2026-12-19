'use client';

import React from 'react';
import type { CanvasElement, PressEffect, PressStyle, TemplateConfigV1 } from '../../utils/template-studio-model';
import { blockLabel } from '../../utils/studio-blocks';
import { isSafeHttpsUrl, isValidWhatsappPhone } from '../../utils/interaction-rules';
import {
  ACTION_HELP,
  EFFECT_OPTIONS,
  PRESS_OPTIONS,
  actionOptionsFor,
  effectiveInteraction,
  interactionAllowed,
  interactionEditPatch,
  type InteractionChange,
  type InteractionChoice,
} from './interaction-model';

interface InteractionFieldsProps {
  config: TemplateConfigV1;
  element: CanvasElement;
  onPatch: (patch: Partial<CanvasElement>, mergeKey?: string) => void;
}

function Help({ children, warn = false }: { children: React.ReactNode; warn?: boolean }) {
  return <p className={`sx-ix-help${warn ? ' sx-ix-help--warn' : ''}`}>{children}</p>;
}

/**
 * Inspector "Interaksi" section (Fase D1): one click action plus press style. Hook-free.
 * Unfinished actions (empty params) save fine; the hints only guide.
 */
export function InteractionFields({ config, element, onPatch }: InteractionFieldsProps) {
  if (!interactionAllowed(element)) return null;
  if (config.renderRevision !== 2) {
    return (
      <div className="sx-ix">
        <div className="sx-ix__title">Interaksi</div>
        <div className="sx-hint">
          Aksi klik dan gaya tekan hanya tersedia untuk template versi baru. Template versi lama tetap memakai aksi tombol
          bawaan.
        </div>
      </div>
    );
  }

  const it = effectiveInteraction(config, element);
  const action: InteractionChoice = it?.action ?? 'none';
  const edit = (change: InteractionChange, mergeKey?: string) =>
    onPatch(interactionEditPatch(config, element, change), mergeKey ? `ix-${mergeKey}-${element.id}` : undefined);
  const blocks = config.blocks ?? [];
  const id = (name: string) => `sx-ix-${name}-${element.id}`;

  return (
    <div className="sx-ix">
      <div className="sx-ix__title">Interaksi</div>

      <div className="studio-field">
        <label className="studio-label" htmlFor={id('action')}>
          Aksi saat diklik
        </label>
        <select
          id={id('action')}
          className="studio-select"
          aria-label="Aksi"
          value={action}
          onChange={(e) => edit({ action: e.target.value as InteractionChoice })}
        >
          {actionOptionsFor(element).map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        <Help>{ACTION_HELP[action]}</Help>
      </div>

      {action === 'jumpToBlock' && (
        <div className="studio-field">
          <label className="studio-label" htmlFor={id('block')}>
            Bagian tujuan
          </label>
          <select
            id={id('block')}
            className="studio-select"
            aria-label="Bagian tujuan"
            value={it?.blockId && blocks.some((b) => b.id === it.blockId) ? it.blockId : ''}
            onChange={(e) => edit({ blockId: e.target.value })}
          >
            <option value="">Pilih bagian…</option>
            {blocks.map((b) => (
              <option key={b.id} value={b.id}>
                {blockLabel(b)}
                {b.hidden ? ' (tersembunyi)' : ''}
              </option>
            ))}
          </select>
          {!it?.blockId ? (
            <Help warn>Pilih bagian tujuan agar aksi ini berjalan.</Help>
          ) : (
            !blocks.some((b) => b.id === it.blockId) && <Help warn>Bagian tujuan sudah dihapus. Pilih bagian lain.</Help>
          )}
        </div>
      )}

      {action === 'openLink' && (
        <div className="studio-field">
          <label className="studio-label" htmlFor={id('url')}>
            Alamat tautan
          </label>
          <input
            id={id('url')}
            className="studio-input"
            type="url"
            inputMode="url"
            placeholder="https://"
            maxLength={500}
            value={it?.url ?? ''}
            onChange={(e) => edit({ url: e.target.value }, 'url')}
          />
          {!it?.url ? (
            <Help warn>Isi alamat yang diawali https:// agar aksi ini berjalan.</Help>
          ) : (
            !isSafeHttpsUrl(it.url) && <Help warn>Alamat harus diawali https:// dan tanpa spasi.</Help>
          )}
        </div>
      )}

      {action === 'whatsapp' && (
        <>
          <div className="studio-field">
            <label className="studio-label" htmlFor={id('phone')}>
              Nomor WhatsApp
            </label>
            <input
              id={id('phone')}
              className="studio-input"
              type="tel"
              inputMode="tel"
              placeholder="0812 3456 7890"
              maxLength={25}
              value={it?.phone ?? ''}
              onChange={(e) => edit({ phone: e.target.value }, 'phone')}
            />
            {!isValidWhatsappPhone(it?.phone) && <Help warn>Isi nomor WhatsApp yang valid, misalnya 0812 3456 7890.</Help>}
          </div>
          <div className="studio-field">
            <label className="studio-label" htmlFor={id('message')}>
              Pesan awal (opsional)
            </label>
            <textarea
              id={id('message')}
              className="studio-input"
              rows={3}
              maxLength={500}
              value={it?.message ?? ''}
              onChange={(e) => edit({ message: e.target.value }, 'message')}
            />
          </div>
        </>
      )}

      {action === 'maps' && (
        <div className="studio-field">
          <label className="studio-label" htmlFor={id('query')}>
            Cari di peta (opsional)
          </label>
          <input
            id={id('query')}
            className="studio-input"
            placeholder="Nama tempat atau alamat"
            maxLength={200}
            value={it?.query ?? ''}
            onChange={(e) => edit({ query: e.target.value }, 'query')}
          />
        </div>
      )}

      {action === 'copyText' && (
        <div className="studio-field">
          <label className="studio-label" htmlFor={id('text')}>
            Teks yang disalin
          </label>
          <textarea
            id={id('text')}
            className="studio-input"
            rows={3}
            maxLength={500}
            value={it?.text ?? ''}
            onChange={(e) => edit({ text: e.target.value }, 'text')}
          />
          {!it?.text && <Help warn>Isi teks yang akan disalin agar aksi ini berjalan.</Help>}
        </div>
      )}

      <div className="studio-field">
        <label className="studio-label" htmlFor={id('press')}>
          Saat ditekan
        </label>
        <select
          id={id('press')}
          className="studio-select"
          aria-label="Saat ditekan"
          disabled={!it}
          value={it?.press ?? 'none'}
          onChange={(e) => edit({ press: e.target.value as PressStyle })}
        >
          {PRESS_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="studio-field">
        <label className="studio-label" htmlFor={id('effect')}>
          Efek
        </label>
        <select
          id={id('effect')}
          className="studio-select"
          aria-label="Efek"
          disabled={!it}
          value={it?.pressEffect ?? 'none'}
          onChange={(e) => edit({ pressEffect: e.target.value as PressEffect })}
        >
          {EFFECT_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        {!it && <Help>Pilih aksi dulu untuk mengatur gaya tekan.</Help>}
      </div>

      <Help>Klik di kanvas hanya memilih elemen. Nyalakan Coba di bilah atas untuk menjalankan aksinya.</Help>
    </div>
  );
}
