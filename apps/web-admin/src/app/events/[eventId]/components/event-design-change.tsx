'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UnauthorizedError } from '../../../templates/components/studio/use-draft-autosave';
import { callApi } from '../../../templates/components/studio/use-studio-persistence';
import { userFacingError } from '../../../templates/utils/user-facing-error';
import {
  changeDesign,
  studioTemplates,
  type DesignChoice,
  type EventDesignView,
  type StudioTemplate,
} from '../../utils/event-design';

const CHANGE_FAILED = 'Desain gagal diganti. Coba lagi.';
const CARD: React.CSSProperties = {
  display: 'grid',
  gap: '0.5rem',
  alignContent: 'start',
  padding: '0.75rem',
  border: '1px solid var(--admin-border)',
  borderRadius: 'var(--radius-md)',
};
const PICTURE: React.CSSProperties = {
  width: '100%',
  aspectRatio: '2 / 3',
  objectFit: 'cover',
  display: 'grid',
  placeItems: 'center',
  textAlign: 'center',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--admin-surface-hover)',
};

interface EventDesignChangeProps {
  eventId: string;
  view: EventDesignView;
  /** The draft changed, here or somewhere else: read the design again. */
  onChanged: (ok: boolean) => void;
}

/** Another studio template, or a design from nothing. Both only fill the draft. */
export function EventDesignChange({ eventId, view, onChanged }: EventDesignChangeProps) {
  const router = useRouter();
  const [templates, setTemplates] = useState<StudioTemplate[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch('/api/templates?page=1&limit=100', { cache: 'no-store', signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`GET templates answered ${res.status}`);
        const body = (await res.json()) as { data?: Parameters<typeof studioTemplates>[0] };
        if (!signal.aborted) setTemplates(studioTemplates(body.data ?? []));
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        console.error('[studio] templates not loaded', error);
        setLoadFailed(true);
      });
    return () => controller.abort();
  }, []);

  const choose = async (choice: DesignChoice) => {
    const name = choice.kind === 'blank' ? 'desain kosong' : choice.name;
    if (
      view.draft?.changed &&
      !window.confirm(`Draf berisi perubahan yang belum ditayangkan. Ganti isinya dengan ${name}?`)
    ) {
      return;
    }
    setBusyId(choice.kind === 'blank' ? 'blank' : choice.id);
    setMessage(null);
    try {
      const result = await changeDesign(eventId, choice, view.draft, callApi);
      setMessage({ ok: result.ok, text: result.message });
      onChanged(result.ok);
    } catch (error) {
      if (error instanceof UnauthorizedError) router.push('/login');
      else setMessage({ ok: false, text: userFacingError(error, CHANGE_FAILED) });
    } finally {
      setBusyId(null);
    }
  };

  const card = (id: string, name: string, picture: React.ReactNode, action: string, choice: DesignChoice) => (
    <li key={id} style={CARD}>
      {picture}
      <strong className="text-sm">{name}</strong>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        aria-label={`${action}: ${name}`}
        disabled={busyId !== null}
        onClick={() => void choose(choice)}
      >
        {busyId === id ? 'Menyalin…' : action}
      </button>
    </li>
  );

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-header__title">Ganti desain</h3>
      </div>
      <div className="card-body" style={{ display: 'grid', gap: '0.75rem' }}>
        <p className="text-sm text-muted" style={{ margin: 0 }}>
          Pilihan ini hanya mengganti draf. Data acara, foto acara, tamu, RSVP, dan ucapan tetap ada.
        </p>
        {message && (
          <p
            role={message.ok ? 'status' : 'alert'}
            className="text-sm"
            style={{ margin: 0, color: message.ok ? 'var(--status-success)' : 'var(--status-danger)' }}
          >
            {message.text}{' '}
            {message.ok && (
              <Link
                href={`/events/${encodeURIComponent(eventId)}/design`}
                style={{ textDecoration: 'underline', fontWeight: 600 }}
              >
                Buka di studio
              </Link>
            )}
          </p>
        )}
        {loadFailed && (
          <p role="alert" className="text-sm" style={{ margin: 0, color: 'var(--status-danger)' }}>
            Daftar template gagal dimuat. Muat ulang halaman.
          </p>
        )}
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'grid',
            gap: '0.75rem',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          }}
        >
          {card(
            'blank',
            'Desain kosong',
            <span className="text-sm text-muted" style={PICTURE}>
              Kosong
            </span>,
            'Mulai dari kosong',
            { kind: 'blank' },
          )}
          {templates?.map(({ id, name, image }) =>
            card(
              id,
              name,
              image ? (
                // Files from the admin's own file route.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" loading="lazy" style={PICTURE} />
              ) : (
                <span className="text-sm text-muted" style={PICTURE}>
                  Belum ada gambar
                </span>
              ),
              'Pakai template',
              { kind: 'template', id, name },
            ),
          )}
        </ul>
        {templates === null && !loadFailed && (
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            Memuat template…
          </p>
        )}
        {templates?.length === 0 && (
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            Belum ada template studio yang tersedia.
          </p>
        )}
      </div>
    </div>
  );
}
