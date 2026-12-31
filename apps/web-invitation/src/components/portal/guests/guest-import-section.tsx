'use client';

import React, { useRef, useState } from 'react';
import { sendToPortal, type PortalEvent } from '../portal-api';

interface PreviewRow {
  sourceRow: number;
  name: string;
  category?: string;
  phoneNumber?: string | null;
  email?: string | null;
  maxPax?: number;
  tableNumber?: string | null;
  status: string;
  isDuplicate?: boolean;
  reasons?: string[];
}

interface PreviewData {
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;
  rows: PreviewRow[];
}

export function GuestImportSection({
  event,
  guestCount,
  onImported,
  onSignedOut,
}: {
  event: PortalEvent;
  guestCount: number;
  onImported: () => Promise<void>;
  onSignedOut: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const onFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setDone(null);
    setPreview(null);
    setBusy('Memeriksa file…');
    const form = new FormData();
    form.append('file', file);
    const answer = await sendToPortal<PreviewData>(`${event.id}/guests/import/file/preview`, {
      method: 'POST',
      body: form,
    });
    setBusy(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setPreview(answer.data);
  };

  const confirm = async () => {
    if (!preview) return;
    const rows = preview.rows
      .filter((r) => r.status === 'VALID')
      .map((r) => ({
        sourceRow: r.sourceRow,
        name: r.name,
        category: r.category,
        phoneNumber: r.phoneNumber ?? undefined,
        email: r.email ?? undefined,
        maxPax: r.maxPax,
        ...(r.tableNumber ? { tableNumber: r.tableNumber } : {}),
      }));
    if (rows.length === 0) {
      setError('Tidak ada baris valid untuk diimpor.');
      return;
    }
    setBusy('Menyimpan tamu…');
    setError(null);
    const answer = await sendToPortal<{ importedCount: number; skippedDuplicateCount: number }>(
      `${event.id}/guests/import/confirm`,
      { method: 'POST', body: { rows } },
    );
    setBusy(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut();
      setError(answer.message);
      return;
    }
    setPreview(null);
    setDone(
      `${answer.data.importedCount} tamu berhasil diimpor` +
        (answer.data.skippedDuplicateCount > 0
          ? `, ${answer.data.skippedDuplicateCount} ganda dilewati.`
          : '.'),
    );
    await onImported();
  };

  return (
    <>
      <h1>Impor dan ekspor</h1>
      <p className="prt-lead">Pindahkan daftar tamu dari atau ke Excel.</p>

      <div className="prt-ie">
        <section>
          <h3>Impor dari Excel</h3>
          <p className="prt-muted">
            Isi contoh file dengan nama, nomor WA, kategori, dan jumlah orang. Anda bisa memeriksa isinya sebelum disimpan.
          </p>
          {event.readOnly ? (
            <p className="pt-notice" style={{ marginTop: '1rem' }}>
              Masa aktif undangan sudah habis. Impor dinonaktifkan.
            </p>
          ) : (
            <>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.csv"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  void onFile(f);
                }}
              />
              <button
                type="button"
                className="prt-drop"
                disabled={Boolean(busy)}
                onClick={() => inputRef.current?.click()}
              >
                <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 16V5M7.5 9 12 4.5 16.5 9M5 20h14" />
                </svg>
                <b>{busy ?? 'Pilih file Excel'}</b>
                <small>Format .xlsx atau .csv</small>
              </button>
              <a
                href={`/api/client/events/${encodeURIComponent(event.id)}/guests/import/template`}
                className="prt-btn"
              >
                Unduh contoh file
              </a>
            </>
          )}

          {preview ? (
            <div className="prt-import-preview">
              <p>
                Ditemukan <strong>{preview.totalRows}</strong> baris: {preview.validRows} siap disimpan,{' '}
                {preview.duplicateRows} mungkin ganda, {preview.invalidRows} tidak valid.
              </p>
              <div className="prt-ha">
                <button
                  type="button"
                  className="prt-btn prt-btn--p"
                  disabled={Boolean(busy) || preview.validRows === 0}
                  onClick={() => void confirm()}
                >
                  Konfirmasi impor
                </button>
                <button type="button" className="prt-btn" onClick={() => setPreview(null)}>
                  Batal
                </button>
              </div>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="ca-error" style={{ marginTop: '0.8rem' }}>
              {error}
            </p>
          ) : null}
          {done ? (
            <p role="status" className="ca-success" style={{ marginTop: '0.8rem' }}>
              {done}
            </p>
          ) : null}
        </section>

        <section>
          <h3>Ekspor daftar tamu</h3>
          <p className="prt-muted">
            Unduh {guestCount} tamu beserta status undangan dan jawaban hadirnya.
          </p>
          <a
            href={`/api/client/events/${encodeURIComponent(event.id)}/guests/export?format=xlsx`}
            className="prt-btn prt-btn--p"
          >
            Ekspor ke Excel
          </a>
        </section>
      </div>
    </>
  );
}
