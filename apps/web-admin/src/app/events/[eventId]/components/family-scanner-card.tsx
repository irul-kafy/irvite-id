'use client';

import React, { useState } from 'react';

export interface FamilyScannerState {
  familyScannerEnabled: boolean;
  familyScannerOpenedAt?: string | null;
  familyScannerClosedAt?: string | null;
  familyScannerUpdatedBy?: { id: string; email: string } | null;
}

interface FamilyScannerCardProps {
  eventId: string;
  eventStatus: string;
  initialEnabled: boolean;
  initialOpenedAt?: string | null;
  initialClosedAt?: string | null;
  initialUpdatedBy?: { id: string; email: string } | null;
  onUpdated?: (next: FamilyScannerState) => void;
}

function formatWib(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }) + ' WIB';
}

export function FamilyScannerCard({
  eventId,
  eventStatus,
  initialEnabled,
  initialOpenedAt = null,
  initialClosedAt = null,
  initialUpdatedBy = null,
  onUpdated,
}: FamilyScannerCardProps) {
  const [state, setState] = useState<FamilyScannerState>({
    familyScannerEnabled: initialEnabled,
    familyScannerOpenedAt: initialOpenedAt,
    familyScannerClosedAt: initialClosedAt,
    familyScannerUpdatedBy: initialUpdatedBy,
  });
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const isArchived = eventStatus === 'ARCHIVED';
  const enabled = state.familyScannerEnabled;
  const openedLabel = formatWib(state.familyScannerOpenedAt);
  const closedLabel = formatWib(state.familyScannerClosedAt);

  const toggle = async (nextEnabled: boolean) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/family-scanner`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          ok: false,
          message: data?.message || 'Gagal memperbarui status scanner keluarga.',
        });
        return;
      }
      const next: FamilyScannerState = {
        familyScannerEnabled: Boolean(data.familyScannerEnabled),
        familyScannerOpenedAt: data.familyScannerOpenedAt ?? state.familyScannerOpenedAt,
        familyScannerClosedAt: data.familyScannerClosedAt ?? state.familyScannerClosedAt,
        familyScannerUpdatedBy: data.familyScannerUpdatedBy ?? state.familyScannerUpdatedBy,
      };
      setState(next);
      setConfirmClose(false);
      onUpdated?.(next);
      setNotice({
        ok: true,
        message: nextEnabled
          ? 'Scanner keluarga dibuka. Klien dapat memindai QR dari portalnya.'
          : 'Scanner keluarga ditutup. Pemindaian dari portal klien langsung dihentikan.',
      });
    } catch {
      setNotice({ ok: false, message: 'Tidak dapat terhubung ke server.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card mb-6" id="card-family-scanner">
      <div className="card-header flex-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h2 className="card-header__title">Scanner Keluarga</h2>
          <p className="text-xs text-muted" style={{ margin: '0.25rem 0 0 0' }}>
            Izinkan pemilik acara memindai QR tamu sendiri dari portal klien (khusus acara ini).
          </p>
        </div>
        <span className={`badge ${enabled ? 'badge--success' : 'badge--neutral'}`}>
          {enabled ? 'Aktif (Dibuka)' : 'Tertutup'}
        </span>
      </div>

      <div className="card-body" style={{ display: 'grid', gap: '0.75rem' }}>
        {notice ? (
          <div
            className={`alert ${notice.ok ? 'alert--success' : 'alert--error'}`}
            role={notice.ok ? 'status' : 'alert'}
          >
            {notice.message}
          </div>
        ) : null}

        <div className="text-sm text-muted" style={{ display: 'grid', gap: '0.25rem' }}>
          {openedLabel ? <div>Terakhir dibuka: <strong>{openedLabel}</strong></div> : null}
          {closedLabel ? <div>Terakhir ditutup: <strong>{closedLabel}</strong></div> : null}
          {state.familyScannerUpdatedBy?.email ? (
            <div>Diubah oleh: <strong>{state.familyScannerUpdatedBy.email}</strong></div>
          ) : null}
          {!openedLabel && !closedLabel ? (
            <div>Belum pernah dibuka untuk acara ini.</div>
          ) : null}
        </div>

        {isArchived ? (
          <div className="text-xs text-muted">
            Acara sudah diarsipkan, jadi scanner keluarga tidak dapat dibuka.
          </div>
        ) : confirmClose ? (
          <div
            role="group"
            aria-label="Konfirmasi tutup scanner keluarga"
            style={{ display: 'grid', gap: '0.6rem' }}
          >
            <span className="text-sm">
              Tutup scanner keluarga? Pemindaian dari portal klien akan langsung berhenti.
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => setConfirmClose(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => void toggle(false)}
              >
                {busy ? 'Menutup…' : 'Ya, tutup scanner'}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {enabled ? (
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => setConfirmClose(true)}
              >
                Tutup Scanner Keluarga
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void toggle(true)}
              >
                {busy ? 'Membuka…' : 'Buka Scanner Keluarga'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
