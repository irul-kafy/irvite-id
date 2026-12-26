'use client';

import React, { useState } from 'react';
import { sendToPortal } from './portal-api';
import { usePortal } from './portal-context';
import { TemplatePicker, useDesigns } from './template-picker';

interface Consequences {
  lostFields: string[];
  unusedPhotos: number;
  removesDesign: boolean;
}

/** Choosing another design: first what would not come along, then the change. */
export function ChangeDesign({ onDone }: { onDone: () => void }) {
  const { event, reload, askToSignIn } = usePortal();
  const designs = useDesigns();
  const [chosen, setChosen] = useState(event.template?.themeCode ?? '');
  const [consequences, setConsequences] = useState<Consequences | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (designs === null) return <p role="status">Memuat desain…</p>;
  if (designs === 'failed') {
    return <p role="alert">Desain belum bisa dimuat. Periksa internet Anda, lalu muat ulang halaman ini.</p>;
  }

  const name = designs.find(({ themeCode }) => themeCode === chosen)?.displayName ?? '';
  const isNew = !!name && chosen !== event.template?.themeCode;
  const refuse = (answer: { signedOut: boolean; message: string }) => {
    setError(answer.message);
    if (answer.signedOut) askToSignIn();
  };
  const change = async () => {
    setBusy(true);
    setError(null);
    const answer = await sendToPortal(`${event.id}/template`, { method: 'PUT', body: { themeCode: chosen } });
    if (!answer.ok) refuse(answer);
    else {
      await reload();
      onDone();
    }
    setBusy(false);
  };
  const check = async () => {
    setBusy(true);
    setError(null);
    const answer = await sendToPortal<Consequences>(
      `${event.id}/template-change?themeCode=${encodeURIComponent(chosen)}`,
    );
    setBusy(false);
    if (!answer.ok) return refuse(answer);
    const { lostFields, unusedPhotos, removesDesign } = answer.data;
    // Nothing is left behind: no need to ask twice.
    if (lostFields.length === 0 && unusedPhotos === 0 && !removesDesign) return change();
    setConsequences(answer.data);
  };

  return (
    <>
      <TemplatePicker
        designs={designs}
        value={chosen}
        current={event.template?.themeCode}
        onChange={(themeCode) => {
          setChosen(themeCode);
          setConsequences(null);
          setError(null);
        }}
      />
      <div className="pt-save">
        {consequences ? (
          <div className="pt-notice" role="alert">
            <strong>Yang berubah kalau pindah ke {name}</strong>
            <ul>
              {consequences.removesDesign ? <li>Desain studio undangan ini dihapus dan tidak bisa dikembalikan.</li> : null}
              {consequences.lostFields.length > 0 ? (
                <li>Isian yang tidak ikut pindah: {consequences.lostFields.join(', ')}.</li>
              ) : null}
              {consequences.unusedPhotos > 0 ? (
                <li>{consequences.unusedPhotos} foto atau berkas tidak tampil, tetapi tetap tersimpan.</li>
              ) : null}
            </ul>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="ca-error">
            {error}
          </p>
        ) : null}
        <div className="ca-card__actions">
          <button
            type="button"
            className="ca-btn ca-btn--primary"
            disabled={busy || !isNew}
            onClick={() => void (consequences ? change() : check())}
          >
            {busy ? 'Memproses…' : consequences ? `Tetap ganti ke ${name}` : isNew ? `Pakai ${name}` : 'Pilih desain lain'}
          </button>
          <button type="button" className="ca-btn" disabled={busy} onClick={onDone}>
            Batal
          </button>
        </div>
      </div>
    </>
  );
}
