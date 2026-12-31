'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sendToPortal, type PortalEvent } from '../portal-api';
import {
  addLocalFamilyWalkIn,
  enqueueFamilyOp,
  findFamilyGuestByCode,
  listFamilyOps,
  loadFamilySnapshot,
  removeFamilyOps,
  saveFamilySnapshot,
  searchFamilySnapshot,
  updateFamilyGuestLocal,
  type FamilyOfflineGuest,
  type FamilyOfflineMeta,
} from './family-scanner-storage';
import { makeOfflineOpId, parseFamilyQrCode } from './family-scanner-utils';
import { guestCategoryLabel } from './guests-model';

interface ResolvedGuest {
  code: string;
  guestId?: string | null;
  name: string;
  category: string | null;
  tableNumber: string | null;
  maxPax: number;
  scannedPax: number;
  remainingPax: number;
  status: 'NOT_CHECKED_IN' | 'PARTIAL' | 'COMPLETE' | 'ALREADY_CHECKED_IN';
}

interface SnapshotPayload extends FamilyOfflineMeta {
  guests: FamilyOfflineGuest[];
}

interface SyncResultItem {
  opId: string;
  status: 'APPLIED' | 'DUPLICATE' | 'FAILED';
  retryable?: boolean;
  message?: string;
}

interface SyncResponse {
  appliedCount: number;
  duplicateCount: number;
  failedCount: number;
  results: SyncResultItem[];
}

function playBeep() {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(60);
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
  } catch {
    // ignore audio/haptic errors
  }
}

export function FamilyScannerView({
  event,
  onClose,
  onOpenAttendance,
  onSignedOut,
  onChanged,
}: {
  event: PortalEvent;
  onClose: () => void;
  onOpenAttendance: () => void;
  onSignedOut: () => void;
  onChanged?: () => Promise<void> | void;
}) {
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [closedByAdmin, setClosedByAdmin] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [offlineGuests, setOfflineGuests] = useState<FamilyOfflineGuest[]>([]);
  const [offlineMeta, setOfflineMeta] = useState<FamilyOfflineMeta | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resolved, setResolved] = useState<ResolvedGuest | null>(null);
  const [pax, setPax] = useState(1);
  const [message, setMessage] = useState<{ tone: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [lastCheckIn, setLastCheckIn] = useState<{ code?: string; guestId?: string; name: string } | null>(null);
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInPax, setWalkInPax] = useState(1);
  const [walkInTable, setWalkInTable] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const stopCamera = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    controlsRef.current = null;
    setCameraActive(false);
  }, []);

  const tripKillSwitch = useCallback(
    (text = 'Scanner sudah ditutup oleh admin.') => {
      stopCamera();
      setClosedByAdmin(true);
      setResolved(null);
      setMessage({ tone: 'err', text });
    },
    [stopCamera],
  );

  const refreshLocalState = useCallback(async () => {
    const [snap, ops] = await Promise.all([
      loadFamilySnapshot(event.id),
      listFamilyOps(event.id),
    ]);
    setOfflineMeta(snap.meta);
    setOfflineGuests(snap.guests);
    setPendingCount(ops.length);
  }, [event.id]);

  const downloadSnapshot = useCallback(async () => {
    if (closedByAdmin) return;
    const answer = await sendToPortal<SnapshotPayload>(`${event.id}/attendance/offline-snapshot`);
    if (answer.ok) {
      await saveFamilySnapshot(event.id, answer.data);
      await refreshLocalState();
      return;
    }
    if (answer.signedOut) {
      stopCamera();
      onSignedOut();
    } else if (answer.status === 403) {
      tripKillSwitch(answer.message || 'Scanner sudah ditutup oleh admin.');
    }
  }, [event.id, closedByAdmin, refreshLocalState, stopCamera, onSignedOut, tripKillSwitch]);

  const syncPending = useCallback(async () => {
    if (closedByAdmin || syncing) return;
    const ops = await listFamilyOps(event.id);
    if (ops.length === 0) return;
    setSyncing(true);
    try {
      const answer = await sendToPortal<SyncResponse>(`${event.id}/attendance/sync`, {
        method: 'POST',
        body: { operations: ops },
      });
      if (answer.ok) {
        const doneIds = (answer.data.results ?? [])
          .filter((r) => r.status === 'APPLIED' || r.status === 'DUPLICATE' || !r.retryable)
          .map((r) => r.opId);
        await removeFamilyOps(event.id, doneIds);
        await refreshLocalState();
        if (answer.data.failedCount > 0) {
          setMessage({
            tone: 'warn',
            text: `${answer.data.appliedCount} disinkronkan, ${answer.data.failedCount} perlu dicek.`,
          });
        } else {
          setMessage({ tone: 'ok', text: `${answer.data.appliedCount} catatan offline berhasil dikirim.` });
        }
        void onChanged?.();
        void downloadSnapshot();
      } else if (answer.signedOut) {
        stopCamera();
        onSignedOut();
      } else if (answer.status === 403) {
        tripKillSwitch('Scanner sudah ditutup oleh admin. Data offline belum terkirim.');
      }
    } finally {
      setSyncing(false);
    }
  }, [event.id, closedByAdmin, syncing, refreshLocalState, onChanged, downloadSnapshot, stopCamera, onSignedOut, tripKillSwitch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshLocalState();
      void downloadSnapshot();
    }, 0);
    const onOnline = () => {
      setOnline(true);
      void syncPending();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  const resolveCode = useCallback(
    async (rawInput: string) => {
      if (closedByAdmin) return;
      const trusted = typeof window !== 'undefined' ? window.location.origin : '';
      const code = parseFamilyQrCode(rawInput, trusted);
      if (!code) {
        setMessage({ tone: 'err', text: 'Kode QR tidak dikenali. Periksa kembali undangan tamu.' });
        return;
      }
      setBusy(true);
      setMessage(null);
      try {
        if (navigator.onLine) {
          const answer = await sendToPortal<{
            result: string;
            status: 'NOT_CHECKED_IN' | 'PARTIAL' | 'COMPLETE';
            scannedPax: number;
            remainingPax: number;
            guest: {
              id?: string;
              name: string;
              maxPax: number;
              category: string | null;
              tableNumber: string | null;
            };
          }>(`${event.id}/attendance/resolve`, {
            method: 'POST',
            body: { code },
          });
          if (answer.ok) {
            playBeep();
            const d = answer.data;
            setResolved({
              code,
              guestId: d.guest.id ?? null,
              name: d.guest.name,
              category: d.guest.category,
              tableNumber: d.guest.tableNumber,
              maxPax: d.guest.maxPax,
              scannedPax: d.scannedPax,
              remainingPax: d.remainingPax,
              status: d.result === 'ALREADY_CHECKED_IN' ? 'ALREADY_CHECKED_IN' : d.status,
            });
            setPax(d.remainingPax > 0 ? Math.min(1, d.remainingPax) : 1);
            return;
          }
          if (answer.signedOut) {
            stopCamera();
            onSignedOut();
            return;
          }
          if (answer.status === 403) {
            tripKillSwitch(answer.message || 'Scanner sudah ditutup oleh admin.');
            return;
          }
          if (answer.status !== 0) {
            setMessage({ tone: 'err', text: answer.message || 'Tamu tidak ditemukan di acara ini.' });
            return;
          }
        }

        const local = await findFamilyGuestByCode(event.id, code);
        if (!local) {
          setMessage({ tone: 'err', text: 'Offline: kode tidak ada di daftar tersimpan.' });
          return;
        }
        playBeep();
        const remaining = Math.max(0, local.maxPax - local.scannedPax);
        setResolved({
          code,
          guestId: local.guestId,
          name: local.name,
          category: local.category,
          tableNumber: local.tableNumber,
          maxPax: local.maxPax,
          scannedPax: local.scannedPax,
          remainingPax: remaining,
          status: remaining === 0 ? 'ALREADY_CHECKED_IN' : local.scannedPax > 0 ? 'PARTIAL' : 'NOT_CHECKED_IN',
        });
        setPax(remaining > 0 ? 1 : 1);
      } finally {
        setBusy(false);
      }
    },
    [closedByAdmin, event.id, stopCamera, onSignedOut, tripKillSwitch],
  );

  const startCamera = useCallback(async () => {
    if (closedByAdmin) return;
    setCameraError(null);
    if (!videoRef.current) return;
    try {
      const zxing = await import('@zxing/browser');
      const reader = new zxing.BrowserQRCodeReader();
      setCameraActive(true);
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } } },
        videoRef.current,
        (result) => {
          if (!result) return;
          const text = result.getText();
          const now = Date.now();
          if (lastScanRef.current.code === text && now - lastScanRef.current.at < 2500) return;
          lastScanRef.current = { code: text, at: now };
          void resolveCode(text);
        },
      );
      controlsRef.current = controls;
    } catch {
      setCameraActive(false);
      setCameraError('Kamera tidak tersedia atau izin ditolak. Gunakan pencarian nama atau kode manual di bawah.');
    }
  }, [closedByAdmin, resolveCode]);

  const confirmCheckIn = async () => {
    if (!resolved || closedByAdmin) return;
    const count = Math.max(1, Math.min(pax, Math.max(1, resolved.remainingPax)));
    setBusy(true);
    setMessage(null);
    try {
      if (navigator.onLine) {
        const answer = await sendToPortal<{
          result?: string;
          scannedPax: number;
          remainingPax: number;
          message?: string;
        }>(
          `${event.id}/attendance/check-in`,
          { method: 'POST', body: { code: resolved.code, pax: count } },
        );
        if (answer.ok) {
          if (answer.data.result === 'ALREADY_CHECKED_IN') {
            setMessage({
              tone: 'warn',
              text:
                answer.data.message ||
                `${resolved.name} sudah tercatat hadir penuh sebelumnya.`,
            });
            setLastCheckIn(null);
            setResolved(null);
            setManualCode('');
            void onChanged?.();
            void downloadSnapshot();
            return;
          }
          setMessage({ tone: 'ok', text: `${resolved.name} (${count} orang) berhasil dicatat.` });
          setLastCheckIn({ code: resolved.code, guestId: resolved.guestId ?? undefined, name: resolved.name });
          setResolved(null);
          setManualCode('');
          void onChanged?.();
          void downloadSnapshot();
          return;
        }
        if (answer.signedOut) {
          stopCamera();
          onSignedOut();
          return;
        }
        if (answer.status === 403) {
          tripKillSwitch(answer.message || 'Scanner sudah ditutup oleh admin.');
          return;
        }
        if (answer.status !== 0) {
          setMessage({ tone: 'err', text: answer.message || 'Gagal mencatat kehadiran.' });
          return;
        }
      }

      await enqueueFamilyOp(event.id, {
        opId: makeOfflineOpId(),
        type: 'CHECK_IN',
        code: resolved.code,
        pax: count,
        clientTimestamp: new Date().toISOString(),
      });
      if (resolved.guestId) {
        await updateFamilyGuestLocal(event.id, resolved.guestId, resolved.scannedPax + count);
      }
      await refreshLocalState();
      setMessage({ tone: 'warn', text: `Disimpan offline: ${resolved.name} (${count} orang). Akan dikirim saat online.` });
      setLastCheckIn({ code: resolved.code, guestId: resolved.guestId ?? undefined, name: resolved.name });
      setResolved(null);
      setManualCode('');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!lastCheckIn || closedByAdmin) return;
    setBusy(true);
    setMessage(null);
    try {
      if (navigator.onLine) {
        const answer = await sendToPortal<{ message?: string }>(`${event.id}/attendance/undo`, {
          method: 'POST',
          body: { code: lastCheckIn.code, guestId: lastCheckIn.guestId },
        });
        if (answer.ok) {
          setMessage({ tone: 'ok', text: answer.data.message || `Check-in ${lastCheckIn.name} dibatalkan.` });
          setLastCheckIn(null);
          void onChanged?.();
          void downloadSnapshot();
          return;
        }
        if (answer.signedOut) {
          stopCamera();
          onSignedOut();
          return;
        }
        if (answer.status === 403) {
          tripKillSwitch(answer.message || 'Scanner sudah ditutup oleh admin.');
          return;
        }
        if (answer.status !== 0) {
          setMessage({ tone: 'err', text: answer.message || 'Gagal membatalkan check-in.' });
          return;
        }
      }

      await enqueueFamilyOp(event.id, {
        opId: makeOfflineOpId(),
        type: 'UNDO',
        code: lastCheckIn.code,
        guestId: lastCheckIn.guestId,
        clientTimestamp: new Date().toISOString(),
      });
      await refreshLocalState();
      setMessage({ tone: 'warn', text: `Pembatalan ${lastCheckIn.name} masuk antrean offline.` });
      setLastCheckIn(null);
    } finally {
      setBusy(false);
    }
  };

  const handleWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (closedByAdmin) return;
    const cleanName = walkInName.trim();
    if (!cleanName) {
      setMessage({ tone: 'err', text: 'Nama tamu dadakan wajib diisi.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      if (navigator.onLine) {
        const answer = await sendToPortal<{ guest: { id: string; name: string } }>(
          `${event.id}/attendance/walk-in`,
          {
            method: 'POST',
            body: {
              name: cleanName,
              pax: walkInPax,
              tableNumber: walkInTable.trim() || undefined,
            },
          },
        );
        if (answer.ok) {
          setMessage({ tone: 'ok', text: `Tamu dadakan ${cleanName} (${walkInPax} orang) tercatat.` });
          setLastCheckIn({ guestId: answer.data.guest.id, name: cleanName });
          setWalkInName('');
          setWalkInPax(1);
          setWalkInTable('');
          setShowWalkIn(false);
          void onChanged?.();
          void downloadSnapshot();
          return;
        }
        if (answer.signedOut) {
          stopCamera();
          onSignedOut();
          return;
        }
        if (answer.status === 403) {
          tripKillSwitch(answer.message || 'Scanner sudah ditutup oleh admin.');
          return;
        }
        if (answer.status !== 0) {
          setMessage({ tone: 'err', text: answer.message || 'Gagal mencatat tamu dadakan.' });
          return;
        }
      }

      const tempId = makeOfflineOpId();
      await enqueueFamilyOp(event.id, {
        opId: tempId,
        type: 'WALK_IN',
        walkInData: {
          name: cleanName,
          pax: walkInPax,
          tableNumber: walkInTable.trim() || undefined,
        },
        clientTimestamp: new Date().toISOString(),
      });
      await addLocalFamilyWalkIn(event.id, {
        guestId: tempId,
        name: cleanName,
        category: 'ON_THE_SPOT',
        isVip: false,
        tableNumber: walkInTable.trim() || null,
        maxPax: walkInPax,
        invitationId: null,
        uniqueCode: null,
        status: 'CHECKED_IN',
        scannedPax: walkInPax,
        lastScannedAt: new Date().toISOString(),
      });
      await refreshLocalState();
      setMessage({ tone: 'warn', text: `Tamu dadakan ${cleanName} disimpan offline.` });
      setWalkInName('');
      setWalkInPax(1);
      setWalkInTable('');
      setShowWalkIn(false);
    } finally {
      setBusy(false);
    }
  };

  const searchResults = useMemo(
    () => (searchQuery.trim() ? searchFamilySnapshot(offlineGuests, searchQuery) : []),
    [offlineGuests, searchQuery],
  );

  return (
    <div className="prt-fs">
      <div className="prt-fs__top">
        <button
          type="button"
          className="prt-btn"
          onClick={() => {
            stopCamera();
            onClose();
          }}
        >
          ← Kembali
        </button>
        <div className="prt-fs__badges">
          <span className={`prt-fs__pill${online ? ' is-on' : ' is-off'}`}>
            {online ? 'Online' : 'Offline'}
          </span>
          {pendingCount > 0 ? (
            <span className="prt-fs__pill is-wait">{pendingCount} antrean</span>
          ) : null}
        </div>
      </div>

      <h1>Scanner keluarga</h1>
      <p className="prt-lead">
        Arahkan kamera ke QR tamu, atau cari namanya di bawah.{' '}
        {offlineMeta ? `Daftar offline siap (${offlineMeta.totalGuests} tamu).` : ''}
      </p>

      {closedByAdmin ? (
        <section className="prt-fs__alert is-err" role="alert">
          <strong>Scanner sudah ditutup oleh admin.</strong>
          <p>Hubungi admin IRVITE bila masih perlu mencatat kedatangan tamu.</p>
          <div className="prt-ha" style={{ marginTop: '0.6rem' }}>
            <button type="button" className="prt-btn prt-btn--p" onClick={onOpenAttendance}>
              Lihat kehadiran
            </button>
            <button type="button" className="prt-btn" onClick={onClose}>
              Kembali ke Buku tamu
            </button>
          </div>
        </section>
      ) : (
        <>
          {message ? (
            <div className={`prt-fs__alert is-${message.tone}`} role={message.tone === 'err' ? 'alert' : 'status'}>
              <span>{message.text}</span>
              {lastCheckIn && (message.tone === 'ok' || message.tone === 'warn') ? (
                <button type="button" className="prt-btn" disabled={busy} onClick={() => void handleUndo()}>
                  Urungkan
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="prt-fs__actions">
            <button
              type="button"
              className="prt-btn prt-btn--p"
              onClick={() => (cameraActive ? stopCamera() : void startCamera())}
            >
              {cameraActive ? 'Matikan kamera' : 'Nyalakan kamera'}
            </button>
            <button type="button" className="prt-btn" onClick={() => void downloadSnapshot()}>
              Segarkan offline
            </button>
            {pendingCount > 0 ? (
              <button
                type="button"
                className="prt-btn"
                disabled={!online || syncing}
                onClick={() => void syncPending()}
              >
                {syncing ? 'Mengirim…' : `Kirim ${pendingCount} data`}
              </button>
            ) : null}
          </div>

          <div className={`prt-fs__cam${cameraActive ? ' is-active' : ''}`}>
            <video ref={videoRef} muted playsInline aria-label="Kamera pemindai QR" />
            {!cameraActive ? (
              <p className="prt-muted">Tekan “Nyalakan kamera” untuk mulai memindai QR.</p>
            ) : null}
          </div>
          {cameraError ? <p className="prt-fs__hint">{cameraError}</p> : null}

          {resolved ? (
            <section className="prt-fs__card" aria-live="polite">
              <h2>{resolved.name}</h2>
              <p className="prt-muted">
                {guestCategoryLabel(resolved.category || 'REGULAR')}
                {resolved.tableNumber ? ` · Meja ${resolved.tableNumber}` : ''}
                {` · ${resolved.scannedPax}/${resolved.maxPax} orang tercatat`}
              </p>

              {resolved.remainingPax <= 0 ? (
                <p className="prt-fs__done">Seluruh kuota undangan ini sudah tercatat hadir.</p>
              ) : (
                <>
                  <div className="pt-counter" style={{ justifyContent: 'center', margin: '0.8rem 0' }}>
                    <button
                      type="button"
                      aria-label="Kurangi jumlah orang"
                      disabled={pax <= 1}
                      onClick={() => setPax((p) => Math.max(1, p - 1))}
                    >
                      −
                    </button>
                    <output>{pax}</output>
                    <button
                      type="button"
                      aria-label="Tambah jumlah orang"
                      disabled={pax >= resolved.remainingPax}
                      onClick={() => setPax((p) => Math.min(resolved.remainingPax, p + 1))}
                    >
                      +
                    </button>
                  </div>
                  <div className="prt-fs__actions">
                    <button
                      type="button"
                      className="prt-btn prt-btn--p"
                      disabled={busy}
                      onClick={() => void confirmCheckIn()}
                    >
                      {busy ? 'Mencatat…' : `Catat ${pax} orang hadir`}
                    </button>
                    <button type="button" className="prt-btn" onClick={() => setResolved(null)}>
                      Batal
                    </button>
                  </div>
                </>
              )}
            </section>
          ) : null}

          <form
            className="prt-fs__manual"
            onSubmit={(e) => {
              e.preventDefault();
              void resolveCode(manualCode);
            }}
          >
            <label htmlFor="prt-fs-code">Kode undangan manual</label>
            <div className="prt-fs__row">
              <input
                id="prt-fs-code"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Tempel link atau 22 karakter kode"
                autoComplete="off"
              />
              <button type="submit" className="prt-btn" disabled={busy || !manualCode.trim()}>
                Cari
              </button>
            </div>
          </form>

          <div className="prt-fs__manual">
            <label htmlFor="prt-fs-search">Cari nama tamu</label>
            <input
              id="prt-fs-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ketik nama atau nomor meja"
            />
            {searchResults.length > 0 ? (
              <ul className="prt-dl" style={{ marginTop: '0.5rem' }}>
                {searchResults.map((g) => (
                  <li key={g.guestId}>
                    <span>
                      <b>{g.name}</b>
                      <small>
                        {guestCategoryLabel(g.category)}
                        {g.tableNumber ? ` · Meja ${g.tableNumber}` : ''}
                        {` · ${g.scannedPax}/${g.maxPax} hadir`}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="prt-btn"
                      disabled={!g.uniqueCode}
                      onClick={() => {
                        if (g.uniqueCode) {
                          setSearchQuery('');
                          void resolveCode(g.uniqueCode);
                        }
                      }}
                    >
                      Pilih
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="prt-fs__walkin">
            <button
              type="button"
              className="prt-btn"
              onClick={() => setShowWalkIn((v) => !v)}
            >
              {showWalkIn ? 'Tutup form tamu dadakan' : '+ Tambah tamu dadakan'}
            </button>
            {showWalkIn ? (
              <form onSubmit={(e) => void handleWalkIn(e)} className="prt-fs__card">
                <label htmlFor="prt-fs-wi-name">Nama tamu</label>
                <input
                  id="prt-fs-wi-name"
                  type="text"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder="Nama lengkap tamu"
                  required
                />
                <div className="prt-fs__row">
                  <label style={{ flex: 1 }}>
                    Jumlah orang
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={walkInPax}
                      onChange={(e) => setWalkInPax(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </label>
                  <label style={{ flex: 1 }}>
                    No. meja (opsional)
                    <input
                      type="text"
                      value={walkInTable}
                      onChange={(e) => setWalkInTable(e.target.value)}
                      placeholder="Contoh: A-1"
                    />
                  </label>
                </div>
                <button type="submit" className="prt-btn prt-btn--p" disabled={busy}>
                  {busy ? 'Menyimpan…' : 'Catat tamu dadakan'}
                </button>
              </form>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
