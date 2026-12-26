'use client';

import React, { useRef, useState } from 'react';
import { eventMediaSrc } from '@/utils/media-src';
import { sendToPortal, type PortalAnswer, type PortalMedia, type PortalSlot } from './portal-api';
import { usePortal } from './portal-context';
import { uploadPortalMedia } from './upload-portal-media';

const KINDS = {
  PHOTO: { name: 'foto', accept: 'image/*' },
  THUMBNAIL: { name: 'gambar', accept: 'image/*' },
  AUDIO: { name: 'musik', accept: '.mp3,audio/mpeg' },
  VIDEO: { name: 'video', accept: '.mp4,video/mp4' },
} as const;

/** Runs one change of the files at a time and shows how it ended. */
export function useMediaAction() {
  const { reload, askToSignIn } = usePortal();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (label: string, action: () => Promise<PortalAnswer>): Promise<boolean> => {
    setBusy(label);
    setError(null);
    const answer = await action();
    if (!answer.ok) {
      setError(answer.message);
      if (answer.signedOut) askToSignIn();
    }
    // Also after a failure: the first photos of a row may be stored already.
    if (answer.ok || !answer.signedOut) await reload();
    setBusy(null);
    return answer.ok;
  };
  return { busy, error, run };
}

function Preview({ file, label }: { file: PortalMedia; label: string }) {
  const src = eventMediaSrc(file.src);
  if (file.type === 'AUDIO') return <audio controls preload="none" src={src} aria-label={label} />;
  if (file.type === 'VIDEO') return <video controls preload="metadata" src={src} aria-label={label} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={label} loading="lazy" />;
}

/** Deleting asks once more in the same place. */
export function DeleteButton({ label, disabled, onDelete }: { label: string; disabled: boolean; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  return asking ? (
    <button type="button" className="pt-file__delete" disabled={disabled} onClick={onDelete} onBlur={() => setAsking(false)}>
      Yakin hapus?
    </button>
  ) : (
    <button type="button" aria-label={`Hapus ${label}`} disabled={disabled} onClick={() => setAsking(true)}>
      Hapus
    </button>
  );
}

/** One place of the design for photos, music or a video. Files are stored at once, without Simpan. */
export function MediaSlot({ slot }: { slot: PortalSlot }) {
  const { event } = usePortal();
  const { busy, error, run } = useMediaAction();
  const input = useRef<HTMLInputElement>(null);
  const files = event.media.filter((file) => file.slot === slot.key && !event.unusedMedia.includes(file.id));
  const { name, accept } = KINDS[slot.mediaType];
  const room = slot.multiple ? (slot.maxItems ?? Infinity) - files.length : 1;

  const upload = (chosen: File[]) =>
    run('Mengunggah…', async () => {
      let answer: PortalAnswer = { ok: true, data: null };
      for (const file of chosen.slice(0, room)) {
        answer = await uploadPortalMedia(event.id, slot, file);
        if (!answer.ok) return answer;
      }
      return chosen.length > room
        ? { ok: false, signedOut: false, status: 0, message: `Hanya muat ${slot.maxItems} ${name}. Sisanya tidak diunggah.` }
        : answer;
    });
  const move = (index: number, by: number) => {
    const ids = files.map(({ id }) => id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    void run('Mengurutkan…', () => sendToPortal(`${event.id}/media/order`, { method: 'PATCH', body: { mediaIds: ids } }));
  };
  const remove = (id: string) =>
    run('Menghapus…', () => sendToPortal(`${event.id}/media/${id}`, { method: 'DELETE' }));

  return (
    <div className="pt-slot">
      <div className="pt-head">
        <h3>{slot.label}</h3>
        {slot.multiple && slot.maxItems ? (
          <span>
            {files.length} dari {slot.maxItems}
          </span>
        ) : null}
      </div>
      {files.length > 0 ? (
        <ul className={`pt-files pt-files--${slot.mediaType.toLowerCase()}`}>
          {files.map((file, index) => {
            const label = slot.multiple ? `${slot.label} ${index + 1}` : slot.label;
            return (
              <li key={file.id} className="pt-file">
                <Preview file={file} label={label} />
                {event.readOnly ? null : (
                  <div className="pt-file__actions">
                    {slot.multiple && files.length > 1 ? (
                      <>
                        <button type="button" aria-label={`Majukan ${label}`} disabled={!!busy || index === 0} onClick={() => move(index, -1)}>
                          ←
                        </button>
                        <button
                          type="button"
                          aria-label={`Mundurkan ${label}`}
                          disabled={!!busy || index === files.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          →
                        </button>
                      </>
                    ) : null}
                    <DeleteButton label={label} disabled={!!busy} onDelete={() => void remove(file.id)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : event.readOnly ? (
        <p>Tidak ada {name}.</p>
      ) : null}
      {event.readOnly ? null : (
        <>
          <input
            ref={input}
            type="file"
            hidden
            accept={accept}
            multiple={!!slot.multiple}
            onChange={(change) => {
              const chosen = [...(change.target.files ?? [])];
              // The same file can be chosen again after a failure.
              change.target.value = '';
              if (chosen.length > 0) void upload(chosen);
            }}
          />
          <button
            type="button"
            className="ca-btn ca-btn--small"
            disabled={!!busy || room <= 0}
            onClick={() => input.current?.click()}
          >
            {busy ?? (files.length === 0 ? `Pilih ${name}` : slot.multiple ? `Tambah ${name}` : `Ganti ${name}`)}
            <span className="pt-hidden"> {slot.label}</span>
          </button>
        </>
      )}
      {error ? (
        <p role="alert" className="ca-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
