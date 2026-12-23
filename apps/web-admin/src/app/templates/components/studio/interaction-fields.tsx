'use client';

import React from 'react';
import type { CanvasElement, MusicMode, PressEffect, PressStyle, TemplateConfigV1 } from '../../utils/template-studio-model';
import { blockLabel, blockListOrder } from '../../utils/studio-blocks';
import { isSafeHttpsUrl, isValidWhatsappPhone } from '../../utils/interaction-rules';
import {
  ACTION_HELP,
  EFFECT_OPTIONS,
  MUSIC_MODE_OPTIONS,
  PRESS_OPTIONS,
  TOGGLE_TARGET_MAX,
  actionOptionsFor,
  effectiveInteraction,
  interactionAllowed,
  interactionEditPatch,
  toggleTargetCandidates,
  toggleTargetIds,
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
  // Popups are not in the page flow, so "Lompat ke bagian" never offers one (Fase D2).
  const flowBlocks = blocks.filter((b) => b.kind !== 'popup');
  const popups = blockListOrder(blocks).filter((b) => b.kind === 'popup');
  const id = (name: string) => `sx-ix-${name}-${element.id}`;
  const candidates = action === 'toggleElements' ? toggleTargetCandidates(config) : [];
  const targetIds = it?.targetIds ?? [];
  const knownTargets = new Set(candidates.map((c) => c.id));
  const pickedCount = targetIds.filter((t) => knownTargets.has(t)).length;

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
            value={it?.blockId && flowBlocks.some((b) => b.id === it.blockId) ? it.blockId : ''}
            onChange={(e) => edit({ blockId: e.target.value })}
          >
            <option value="">Pilih bagian…</option>
            {flowBlocks.map((b) => (
              <option key={b.id} value={b.id}>
                {blockLabel(b)}
                {b.hidden ? ' (tersembunyi)' : ''}
              </option>
            ))}
          </select>
          {!it?.blockId ? (
            <Help warn>Pilih bagian tujuan agar aksi ini berjalan.</Help>
          ) : (
            !flowBlocks.some((b) => b.id === it.blockId) && <Help warn>Bagian tujuan sudah dihapus. Pilih bagian lain.</Help>
          )}
        </div>
      )}

      {action === 'openPopup' &&
        (popups.length === 0 ? (
          <div className="studio-field">
            <Help warn>Belum ada popup. Tambah bagian Popup dulu.</Help>
          </div>
        ) : (
          <div className="studio-field">
            <label className="studio-label" htmlFor={id('popup')}>
              Popup yang dibuka
            </label>
            <select
              id={id('popup')}
              className="studio-select"
              value={it?.popupBlockId && popups.some((b) => b.id === it.popupBlockId) ? it.popupBlockId : ''}
              onChange={(e) => edit({ popupBlockId: e.target.value })}
            >
              <option value="">Pilih popup…</option>
              {popups.map((b) => (
                <option key={b.id} value={b.id}>
                  {blockLabel(b)}
                </option>
              ))}
            </select>
            {!it?.popupBlockId ? (
              <Help warn>Pilih popup agar aksi ini berjalan.</Help>
            ) : (
              !popups.some((b) => b.id === it.popupBlockId) && <Help warn>Popup tujuan sudah dihapus. Pilih popup lain.</Help>
            )}
          </div>
        ))}

      {action === 'toggleElements' && (
        <fieldset className="studio-field sx-ix-fieldset">
          <legend className="studio-label">Elemen yang ditampilkan/disembunyikan</legend>
          <div className="sx-ix-targets">
            {candidates.map((c) => {
              const checked = targetIds.includes(c.id);
              const boxId = `sx-ix-target-${element.id}-${c.id}`;
              return (
                <label key={c.id} className="sx-ix-target" htmlFor={boxId}>
                  <input
                    id={boxId}
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && targetIds.length >= TOGGLE_TARGET_MAX}
                    onChange={() => edit({ targetIds: toggleTargetIds(targetIds, c.id) })}
                  />
                  <span className="sx-ix-target__name" title={c.name}>
                    {c.name}
                    {c.id === element.id ? ' (elemen ini)' : ''}
                  </span>
                  <span className="sx-ix-target__section">{c.section}</span>
                </label>
              );
            })}
          </div>
          {targetIds.length >= TOGGLE_TARGET_MAX && <Help warn>Maksimal {TOGGLE_TARGET_MAX} elemen.</Help>}
          <Help>
            {Math.min(targetIds.length, TOGGLE_TARGET_MAX)}/{TOGGLE_TARGET_MAX} dipilih. Setiap klik membalik: yang tampil disembunyikan, yang tersembunyi ditampilkan.
          </Help>
          {pickedCount === 0 && <Help warn>Pilih minimal satu elemen agar aksi ini berjalan.</Help>}
          {targetIds.length > pickedCount && (
            <Help warn>Sebagian target sudah dihapus atau disembunyikan di Lapisan.</Help>
          )}
        </fieldset>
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

      {action === 'music' && (
        <div className="studio-field">
          <label className="studio-label" htmlFor={id('music-mode')}>
            Mode musik
          </label>
          <select
            id={id('music-mode')}
            className="studio-select"
            value={it?.musicMode ?? 'toggle'}
            onChange={(e) => edit({ musicMode: e.target.value as MusicMode })}
          >
            {MUSIC_MODE_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="studio-field">
        <label className="studio-label" htmlFor={id('press')}>
          Saat ditekan
        </label>
        <select
          id={id('press')}
          className="studio-select"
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
