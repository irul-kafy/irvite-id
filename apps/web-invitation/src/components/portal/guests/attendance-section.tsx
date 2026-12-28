'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { sendToPortal, type PortalEvent } from '../portal-api';
import { formatScannerSourceLabel } from './family-scanner-utils';
import {
  guestCategoryLabel,
  resolveAttendancePhase,
  rsvpLabel,
  shouldPollAttendance,
  type ClientAttendanceResponse,
  type PortalGuestItem,
} from './guests-model';

const POLL_MS = 10_000;

function formatClock(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
}

/**
 * Adaptive attendance card: before (RSVP summary), today (live 10s polling only when visible),
 * after (recap). Never shows staff emails or Google Sheet settings.
 */
export function AttendanceSection({
  event,
  guests,
  onSignedOut,
}: {
  event: PortalEvent;
  guests: PortalGuestItem[];
  onSignedOut: () => void;
}) {
  const phase = resolveAttendancePhase(event.eventDate);
  const [tab, setTab] = useState(0);
  const [attendance, setAttendance] = useState<ClientAttendanceResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    const answer = await sendToPortal<ClientAttendanceResponse>(`${event.id}/attendance`);
    if (answer.ok) {
      setAttendance(answer.data);
      setLoadError(null);
      return;
    }
    if (answer.signedOut) onSignedOut();
    else setLoadError(answer.message);
  }, [event.id, onSignedOut]);

  useEffect(() => {
    if (phase === 'before') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAttendance();
  }, [phase, loadAttendance]);

  // Poll every 10 seconds ONLY on event day while tab is visible.
  useEffect(() => {
    if (phase !== 'today') return;
    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const sync = () => {
      stop();
      if (shouldPollAttendance(phase, document.visibilityState)) {
        timer = window.setInterval(() => void loadAttendance(), POLL_MS);
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [phase, loadAttendance]);

  if (phase === 'before') {
    const yes = guests.filter((g) => g.invitation?.status === 'RSVP_YES');
    const no = guests.filter((g) => g.invitation?.status === 'RSVP_NO');
    const pending = guests.filter(
      (g) => g.invitation?.status !== 'RSVP_YES' && g.invitation?.status !== 'RSVP_NO',
    );
    const lists = [yes, no, pending];
    const active = lists[tab] ?? yes;
    const yesPax = yes.reduce((s, g) => s + (g.invitation?.rsvpPax || g.maxPax || 1), 0);

    return (
      <>
        <h1>Kehadiran</h1>
        <p className="prt-lead">Jawaban tamu dari undangan.</p>

        <div className="prt-kb2">
          <b className="prt-serif">{yesPax}</b>
          <span>
            orang akan hadir
            <small>dari {yes.length} undangan yang menjawab hadir</small>
          </span>
        </div>

        <div
          className="prt-meter"
          role="img"
          aria-label={`${yes.length} hadir, ${no.length} tidak hadir, ${pending.length} belum menjawab`}
        >
          {yes.length > 0 ? <i className="prt-m1" style={{ flex: yes.length }} /> : null}
          {no.length > 0 ? <i className="prt-m2" style={{ flex: no.length }} /> : null}
          {pending.length > 0 ? <i className="prt-m3" style={{ flex: pending.length }} /> : null}
        </div>

        <div className="prt-seg" role="group" aria-label="Pilih daftar">
          {[
            ['Hadir', yes.length],
            ['Tidak hadir', no.length],
            ['Belum menjawab', pending.length],
          ].map(([label, count], idx) => (
            <button
              key={label as string}
              type="button"
              aria-pressed={tab === idx}
              onClick={() => setTab(idx)}
            >
              {label} <b>{count}</b>
            </button>
          ))}
        </div>

        {active.length === 0 ? (
          <p className="prt-none">Belum ada tamu di kelompok ini.</p>
        ) : (
          <ul className="prt-dl">
            {active.map((g) => (
              <li key={g.id}>
                <span>
                  <b>{g.name}</b>
                  <small>
                    {guestCategoryLabel(g.category)}
                    {g.tableNumber ? ` · Meja ${g.tableNumber}` : ''}
                  </small>
                </span>
                <em>{tab === 0 ? `${g.invitation?.rsvpPax || g.maxPax || 1} orang` : ''}</em>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  const isLive = phase === 'today';
  const summary = attendance?.summary;
  const rows = attendance?.guests ?? [];
  const arrived = rows.filter((g) => g.isCheckedIn);
  const notArrived = isLive
    ? rows.filter((g) => !g.isCheckedIn && g.rsvpStatus !== 'RSVP_NO')
    : rows.filter((g) => !g.isCheckedIn);
  const active = tab === 0 ? arrived : notArrived;
  const yesPax = rows
    .filter((g) => g.rsvpStatus === 'RSVP_YES')
    .reduce((sum, g) => sum + (g.rsvpPax || g.maxPax || 1), 0);
  const pct = summary && summary.totalGuests > 0
    ? Math.min(100, (summary.checkedInGuests / summary.totalGuests) * 100)
    : 0;

  return (
    <>
      <h1>Kehadiran</h1>

      {loadError ? (
        <p role="alert" className="ca-error" style={{ marginTop: '0.8rem' }}>
          {loadError}{' '}
          <button type="button" className="prt-link" onClick={() => void loadAttendance()}>
            Coba lagi
          </button>
        </p>
      ) : null}

      <section className="prt-kl">
        <small className={isLive ? 'prt-lv' : ''}>{isLive ? 'Langsung' : 'Rekap acara'}</small>
        <b className="prt-serif">{summary?.checkedInPax ?? 0}</b>
        <h2>orang {isLive ? 'sudah datang' : 'datang'}</h2>
        <div className="prt-kp">
          <i style={{ width: `${pct}%` }} />
        </div>
        <p>
          {summary?.checkedInGuests ?? 0} dari {summary?.totalGuests ?? guests.length} undangan.{' '}
          {yesPax} orang menjawab akan hadir.
        </p>
        {isLive && summary?.lastRefreshedAt ? (
          <p className="prt-up">
            Diperbarui otomatis tiap 10 detik, terakhir pukul {formatClock(summary.lastRefreshedAt)}
          </p>
        ) : null}
      </section>

      <div className="prt-seg" role="group" aria-label="Pilih daftar">
        <button type="button" aria-pressed={tab === 0} onClick={() => setTab(0)}>
          {isLive ? 'Sudah datang' : 'Datang'} <b>{arrived.length}</b>
        </button>
        <button type="button" aria-pressed={tab === 1} onClick={() => setTab(1)}>
          {isLive ? 'Belum datang' : 'Tidak datang'} <b>{notArrived.length}</b>
        </button>
      </div>

      {active.length === 0 ? (
        <p className="prt-none">Belum ada data pada daftar ini.</p>
      ) : (
        <ul className="prt-dl">
          {active.map((g) => {
            const rsvp = rsvpLabel(g.rsvpStatus);
            return (
              <li key={g.id}>
                <span>
                  <b>{g.name}</b>
                  <small>
                    {guestCategoryLabel(g.category)}
                    {g.tableNumber ? ` · Meja ${g.tableNumber}` : ''}
                    {tab === 0 && formatScannerSourceLabel(g.scannerSource)
                      ? ` · ${formatScannerSourceLabel(g.scannerSource)}`
                      : ''}
                  </small>
                </span>
                {tab === 0 ? (
                  <em>
                    {g.scannedPax} orang
                    {g.scannedAt ? <small>{formatClock(g.scannedAt)}</small> : null}
                  </em>
                ) : (
                  <span
                    className={`prt-st${
                      rsvp.tone === 'ok' ? ' prt-st--ok' : rsvp.tone === 'no' ? ' prt-st--no' : ' prt-st--mt'
                    }`}
                  >
                    {rsvp.tone === 'ok' ? 'Bilang hadir' : rsvp.label}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
