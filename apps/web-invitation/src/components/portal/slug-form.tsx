'use client';

import React, { useState } from 'react';
import { sendToPortal } from './portal-api';
import { usePortal } from './portal-context';

export function slugProblem(slug: string): string | null {
  if (slug.length < 3 || slug.length > 50) return 'Nama link harus 3 sampai 50 karakter.';
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
    ? null
    : 'Pakai huruf kecil, angka, dan tanda hubung di antara kata. Contoh: rina-budi.';
}

/** The name in the address of the invitation; fixed once guests may have it. */
export function SlugForm() {
  const { event, reload, askToSignIn } = usePortal();
  const [slug, setSlug] = useState(event.slug);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    const problem = slugProblem(slug);
    if (problem) return setNote({ ok: false, text: problem });
    setSaving(true);
    const answer = await sendToPortal(`${event.id}/slug`, { method: 'PATCH', body: { slug } });
    if (answer.ok) await reload();
    else if (answer.signedOut) askToSignIn();
    setNote(answer.ok ? { ok: true, text: 'Nama link tersimpan.' } : { ok: false, text: answer.message });
    setSaving(false);
  };

  return (
    <section className="ca-section">
      <h2>Nama link</h2>
      {event.isActivated || event.readOnly ? (
        <p>
          Link undangan: <strong>/e/{event.slug}</strong>. Setelah aktif, nama link tidak bisa diganti karena tamu
          mungkin sudah menerimanya.
        </p>
      ) : (
        <form
          className="ca-form"
          noValidate
          onSubmit={(submit) => {
            submit.preventDefault();
            void save();
          }}
        >
          <label className="ca-field">
            <span>Bagian akhir link undangan</span>
            <input
              value={slug}
              maxLength={50}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(change) => {
                setSlug(change.target.value.toLowerCase().replace(/\s/g, '-'));
                setNote(null);
              }}
            />
            <small>Tamu membuka /e/{slug || '…'}. Bisa diganti sampai undangan aktif.</small>
          </label>
          <button type="submit" className="ca-btn" disabled={saving || slug === event.slug}>
            {saving ? 'Menyimpan…' : 'Simpan nama link'}
          </button>
        </form>
      )}
      {note ? (
        <p role={note.ok ? 'status' : 'alert'} className={note.ok ? 'ca-success' : 'ca-error'}>
          {note.text}
        </p>
      ) : null}
    </section>
  );
}
