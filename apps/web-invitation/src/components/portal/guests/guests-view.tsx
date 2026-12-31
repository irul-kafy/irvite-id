'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { sendToPortal } from '../portal-api';
import { usePortal } from '../portal-context';
import { AttendanceSection } from './attendance-section';
import { GiftsSection } from './gifts-section';
import { GroupLinkSection } from './group-link-section';
import { GuestImportSection } from './guest-import-section';
import { GuestListSection } from './guest-list-section';
import { GuestbookSection } from './guestbook-section';
import { GuestsHub } from './guests-hub';
import {
  isNewGuestsApiMissing,
  type GuestSection,
  type PortalGuestsResponse,
} from './guests-model';
import { TablesSection } from './tables-section';
import { WishesSection } from './wishes-section';

const SWITCH_TABS: { key: GuestSection; label: string; icon: React.ReactNode }[] = [
  {
    key: 'daftar',
    label: 'Daftar tamu',
    icon: (
      <path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
    ),
  },
  { key: 'hadir', label: 'Kehadiran', icon: <path d="M5 12.5l4.5 4.5L19 7.5" /> },
  {
    key: 'buku',
    label: 'Buku tamu',
    icon: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5M20 14v2.5M14 20h2.5M20 20h-.01" />,
  },
  { key: 'meja', label: 'Meja & menu', icon: <path d="M3 10h18l-2.5-4h-13zM6 10v9M18 10v9" /> },
  { key: 'ucapan', label: 'Ucapan', icon: <path d="M5 5h14v11h-7l-4 4v-4H5z" /> },
  {
    key: 'hadiah',
    label: 'Hadiah',
    icon: (
      <path d="M4 9h16v4H4zM5.5 13h13v7h-13zM12 9v11M12 9c-5 0-5-5-2-5 1.5 0 2 2 2 5ZM12 9c5 0 5-5 2-5-1.5 0-2 2-2 5Z" />
    ),
  },
  {
    key: 'link',
    label: 'Link grup WA',
    icon: (
      <path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" />
    ),
  },
];

const INITIAL_SECTIONS = new Set<GuestSection>([
  'daftar',
  'hadir',
  'buku',
  'meja',
  'ucapan',
  'hadiah',
  'link',
]);

export function GuestsView() {
  const { event, askToSignIn, reload } = usePortal();
  const [section, setSection] = useState<GuestSection>('hub');
  const [data, setData] = useState<PortalGuestsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('bagian') as GuestSection | null;
    if (requested && INITIAL_SECTIONS.has(requested)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSection(requested);
    }
  }, []);

  const load = useCallback(async () => {
    setError(null);
    const answer = await sendToPortal<PortalGuestsResponse>(`${event.id}/guests`);
    setLoading(false);
    if (answer.ok) {
      setData(answer.data);
      return;
    }
    if (answer.signedOut) askToSignIn();
    setError({ status: answer.status, message: answer.message });
  }, [event.id, askToSignIn]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const refresh = useCallback(async () => {
    await Promise.all([load(), reload()]);
  }, [load, reload]);

  if (loading && !data) {
    return (
      <p role="status" className="prt-muted">
        Memuat data tamu…
      </p>
    );
  }

  if (error && !data) {
    const missing = isNewGuestsApiMissing(error.status);
    return (
      <section className="prt-ks" role="alert">
        <b>{missing ? 'Halaman tamu baru belum aktif di server' : 'Data tamu belum bisa dimuat'}</b>
        <p>
          {missing
            ? 'Gunakan halaman kelola tamu sebelumnya selama server diperbarui.'
            : error.message}
        </p>
        <div className="prt-ha" style={{ marginTop: '0.8rem' }}>
          {event.managePath ? (
            <a href={event.managePath} className="prt-btn prt-btn--p">
              {missing ? 'Buka Kelola Tamu' : 'Alat lainnya'}
            </a>
          ) : null}
          {!missing ? (
            <button
              type="button"
              className="prt-btn"
              onClick={() => {
                setLoading(true);
                void load();
              }}
            >
              Coba lagi
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  const guests = data?.guests ?? [];
  const wishes = data?.wishes ?? [];
  const mealOptions = data?.event?.mealOptions ?? [];
  const guestMessageTemplate = data?.event?.guestMessageTemplate ?? null;
  const giftNotesCount = data?.stats?.giftNotesCount ?? event.stats.giftNotes ?? 0;

  if (section === 'hub') {
    return (
      <GuestsHub
        event={event}
        guests={guests}
        wishes={wishes}
        mealOptions={mealOptions}
        giftNotesCount={giftNotesCount}
        onOpen={setSection}
      />
    );
  }

  const isImport = section === 'impor';

  return (
    <>
      <div className="prt-ats">
        <button
          type="button"
          className="prt-link-back"
          onClick={() => setSection(isImport ? 'daftar' : 'hub')}
        >
          <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          {isImport ? 'Daftar tamu' : 'Kelola tamu'}
        </button>

        <nav className="prt-sip" aria-label="Pindah bagian tamu">
          {SWITCH_TABS.map(({ key, label, icon }) => {
            const active = key === (isImport ? 'daftar' : section);
            return (
              <button
                key={key}
                type="button"
                className={active ? 'prt-sip__on' : undefined}
                aria-current={active ? 'page' : undefined}
                aria-label={label}
                title={label}
                onClick={() => setSection(key)}
              >
                <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
                  {icon}
                </svg>
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {section === 'daftar' ? (
        <GuestListSection
          event={event}
          guests={guests}
          mealOptions={mealOptions}
          guestMessageTemplate={guestMessageTemplate}
          onOpenImport={() => setSection('impor')}
          onChanged={refresh}
          onSignedOut={askToSignIn}
        />
      ) : section === 'impor' ? (
        <GuestImportSection
          event={event}
          guestCount={guests.length}
          onImported={refresh}
          onSignedOut={askToSignIn}
        />
      ) : section === 'hadir' ? (
        <AttendanceSection event={event} guests={guests} onSignedOut={askToSignIn} />
      ) : section === 'buku' ? (
        <GuestbookSection
          event={event}
          onOpenAttendance={() => setSection('hadir')}
          onSignedOut={askToSignIn}
          onChanged={refresh}
        />
      ) : section === 'meja' ? (
        <TablesSection
          event={event}
          guests={guests}
          mealOptions={mealOptions}
          onChanged={refresh}
          onSignedOut={askToSignIn}
        />
      ) : section === 'ucapan' ? (
        <WishesSection
          event={event}
          wishes={wishes}
          onChanged={refresh}
          onSignedOut={askToSignIn}
        />
      ) : section === 'hadiah' ? (
        <GiftsSection
          event={event}
          onChanged={refresh}
          onSignedOut={askToSignIn}
        />
      ) : (
        <GroupLinkSection
          event={event}
          guests={guests}
          onChanged={refresh}
          onSignedOut={askToSignIn}
        />
      )}
    </>
  );
}
