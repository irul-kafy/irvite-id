'use client';

import React, { useRef, useState } from 'react';
import { eventMediaSrc } from '@/utils/media-src';
import { PhotoCropper } from '../photo-cropper';
import { DeleteButton, useMediaAction } from './media-slot';
import { sendToPortal, type PortalSlot } from './portal-api';
import { usePortal } from './portal-context';
import { uploadPortalMedia } from './upload-portal-media';

const SLOT: PortalSlot = { key: 'wa-preview', label: 'Gambar di WhatsApp', mediaType: 'THUMBNAIL' };
/** The size WhatsApp shows in full width. */
const [WIDTH, HEIGHT] = [1200, 630];

export function WaPicture() {
  const { event } = usePortal();
  const { busy, error, run } = useMediaAction();
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<File | null>(null);
  const picture = event.media.find(({ slot }) => slot === SLOT.key);

  return (
    <section className="ca-section">
      <h2>{SLOT.label}</h2>
      <p>
        Tampil bersama link saat undangan dikirim.{' '}
        {picture ? null : 'Tanpa pilihan Anda, foto sampul atau gambar desain yang dipakai. '}
        WhatsApp bisa menyimpan gambar lama untuk link yang pernah dikirim.
      </p>
      {chosen ? (
        <div className="pt-crop">
          <PhotoCropper
            file={chosen}
            title="Atur posisi gambar"
            aspectRatio={WIDTH / HEIGHT}
            outputWidth={WIDTH}
            outputHeight={HEIGHT}
            busy={!!busy}
            onCancel={() => setChosen(null)}
            onConfirm={(file) =>
              void run('Mengunggah…', () => uploadPortalMedia(event.id, SLOT, file)).then((ok) => {
                if (ok) setChosen(null);
              })
            }
          />
        </div>
      ) : (
        <>
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="pt-wa" src={eventMediaSrc(picture.src)} alt="Gambar yang tampil di WhatsApp" />
          ) : null}
          {event.readOnly ? null : (
            <div className="ca-card__actions pt-file__actions">
              <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                onChange={(change) => {
                  setChosen(change.target.files?.[0] ?? null);
                  change.target.value = '';
                }}
              />
              <button
                type="button"
                className="ca-btn ca-btn--small"
                disabled={!!busy}
                onClick={() => input.current?.click()}
              >
                {busy ?? (picture ? 'Ganti gambar' : 'Pilih gambar')}
              </button>
              {picture ? (
                <DeleteButton
                  label={SLOT.label}
                  disabled={!!busy}
                  onDelete={() =>
                    void run('Menghapus…', () => sendToPortal(`${event.id}/media/${picture.id}`, { method: 'DELETE' }))
                  }
                />
              ) : null}
            </div>
          )}
        </>
      )}
      {error ? (
        <p role="alert" className="ca-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
