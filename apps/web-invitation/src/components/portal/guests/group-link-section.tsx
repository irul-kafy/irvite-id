'use client';

import React, { useState } from 'react';
import {
  buildPublicCustomInvitationUrl,
  buildPublicGroupWhatsAppShareUrl,
  generateGroupInvitationShareMessage,
  generatePublicBroadcastMessage,
  type PublicBroadcastTone,
} from '@/utils/whatsapp-share';
import { sendToPortal, type PortalEvent } from '../portal-api';
import {
  splitGroupGuests,
  summarizeGroupMembers,
  type PortalGuestItem,
} from './guests-model';

const TONES: { key: PublicBroadcastTone; label: string }[] = [
  { key: 'formal', label: 'Formal' },
  { key: 'casual', label: 'Santai' },
  { key: 'islamic', label: 'Islami' },
];

export function GroupLinkSection({
  event,
  guests = [],
  onChanged,
  onSignedOut,
}: {
  event: PortalEvent;
  guests?: PortalGuestItem[];
  onChanged?: () => Promise<void>;
  onSignedOut?: () => void;
}) {
  const [groupName, setGroupName] = useState('');
  const [tone, setTone] = useState<PublicBroadcastTone>('formal');
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMaxPax, setNewGroupMaxPax] = useState('2');
  const [grpBusyId, setGrpBusyId] = useState<string | null>(null);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [grpError, setGrpError] = useState<string | null>(null);
  const [grpNotice, setGrpNotice] = useState<string | null>(null);
  const [copiedGroupId, setCopiedGroupId] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const baseUrl = `${origin}/e/${event.slug}`;
  const targetUrl = buildPublicCustomInvitationUrl(baseUrl, groupName);
  const message = generatePublicBroadcastMessage(groupName || null, event.title, baseUrl, tone);
  const shareUrl = buildPublicGroupWhatsAppShareUrl(groupName || null, event.title, baseUrl, tone, message);

  const { groupGuests } = splitGroupGuests(guests);

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  const createGroupLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newGroupName.trim();
    if (!clean) {
      setGrpError('Nama grup wajib diisi.');
      return;
    }
    const maxPax = Math.min(10, Math.max(1, Number.parseInt(newGroupMaxPax, 10) || 2));
    setGrpBusyId('new');
    setGrpError(null);
    setGrpNotice(null);
    const answer = await sendToPortal(`${event.id}/guests`, {
      method: 'POST',
      body: { name: clean, kind: 'GROUP', maxPax, category: 'REGULAR' },
    });
    setGrpBusyId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut?.();
      setGrpError(answer.message);
      return;
    }
    setNewGroupName('');
    setGrpNotice(`Link grup "${clean}" berhasil dibuat.`);
    await onChanged?.();
  };

  const removeGroup = async (guestId: string) => {
    setGrpBusyId(guestId);
    setGrpError(null);
    setGrpNotice(null);
    const answer = await sendToPortal(`${event.id}/guests/${guestId}`, { method: 'DELETE' });
    setGrpBusyId(null);
    setDeletingGroupId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut?.();
      setGrpError(answer.message);
      return;
    }
    setGrpNotice('Link grup dihapus.');
    await onChanged?.();
  };

  const removeMember = async (guestId: string, memberId: string) => {
    setGrpBusyId(memberId);
    setGrpError(null);
    setGrpNotice(null);
    const answer = await sendToPortal(`${event.id}/guests/${guestId}/members/${memberId}`, {
      method: 'DELETE',
    });
    setGrpBusyId(null);
    if (!answer.ok) {
      if (answer.signedOut) onSignedOut?.();
      setGrpError(answer.message);
      return;
    }
    setGrpNotice('Jawaban anggota dihapus.');
    await onChanged?.();
  };

  const copyGroupLink = async (groupId: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedGroupId(groupId);
      setTimeout(() => setCopiedGroupId(null), 2000);
    } catch {
      setGrpError('Gagal menyalin link grup.');
    }
  };

  return (
    <>
      <h1>Link grup WA</h1>
      <p className="prt-lead">Satu link untuk dibagikan di grup, dengan sapaan nama grupnya.</p>

      <div className="prt-gl">
        <div className="prt-gl__form">
          {!event.isLive ? (
            <p className="pt-notice" role="status">
              {event.readOnly
                ? 'Masa aktif undangan sudah habis, jadi link grup tidak bisa dibuka tamu lagi.'
                : 'Link grup baru bisa dibuka tamu setelah undangan aktif. Anda tetap bisa mencoba contoh pesannya di bawah.'}
            </p>
          ) : null}

          <label className="ca-field">
            <span>Nama grup</span>
            <input
              value={groupName}
              maxLength={60}
              placeholder="Contoh: Keluarga Besar SMA 3"
              onChange={(e) => {
                setGroupName(e.target.value);
                setCopied(null);
              }}
            />
          </label>

          <div className="prt-gl__tone">
            <span className="prt-gl__label">Gaya bahasa pesan</span>
            <div className="prt-seg" role="group" aria-label="Gaya bahasa pesan">
              {TONES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={tone === t.key}
                  onClick={() => {
                    setTone(t.key);
                    setCopied(null);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="prt-gl__preview">
          <div className="prt-ps">
            <small>Pesan yang dikirim</small>
            <p className="prt-ps__body">{message}</p>
            <span className="prt-ps__url">{targetUrl}</span>
          </div>

          <div className="prt-ha">
            {event.isLive ? (
              <a href={shareUrl} target="_blank" rel="noopener noreferrer" className="prt-btn prt-btn--p">
                Bagikan ke WA
              </a>
            ) : null}
            <button type="button" className="prt-btn" onClick={() => void copyMessage()}>
              Salin pesan
            </button>
          </div>
          {copied ? (
            <p role="status" className={copied === 'yes' ? 'ca-success' : 'ca-error'}>
              {copied === 'yes' ? 'Pesan disalin.' : 'Belum tersalin. Pilih teks pesan di atas lalu salin.'}
            </p>
          ) : null}
        </div>
      </div>

      <div className="prt-mh2" style={{ marginTop: '2.2rem' }}>
        <h3>Link grup dengan RSVP per orang</h3>
      </div>
      <p className="prt-muted" style={{ marginTop: 0 }}>
        Buat link khusus per grup supaya tiap anggota bisa isi nama dan konfirmasi hadir sendiri tanpa saling menimpa jawaban.
      </p>

      {!event.readOnly ? (
        <form className="prt-guest-form" onSubmit={(e) => void createGroupLink(e)}>
          <div className="prt-guest-form__grid">
            <label className="ca-field">
              <span>Nama grup baru</span>
              <input
                value={newGroupName}
                maxLength={60}
                placeholder="Contoh: Alumni SMA 3 / Grup Kantor"
                onChange={(e) => setNewGroupName(e.target.value)}
                required
              />
            </label>
            <label className="ca-field">
              <span>Maks. orang per anggota</span>
              <input
                type="number"
                min={1}
                max={10}
                value={newGroupMaxPax}
                onChange={(e) => setNewGroupMaxPax(e.target.value)}
              />
            </label>
          </div>
          <div style={{ marginTop: '0.9rem' }}>
            <button type="submit" className="prt-btn prt-btn--p" disabled={grpBusyId !== null}>
              {grpBusyId === 'new' ? 'Membuat…' : '+ Buat link grup'}
            </button>
          </div>
        </form>
      ) : null}

      {grpError ? (
        <p role="alert" className="ca-error" style={{ marginTop: '0.7rem' }}>
          {grpError}
        </p>
      ) : null}
      {grpNotice ? (
        <p role="status" className="ca-success" style={{ marginTop: '0.7rem' }}>
          {grpNotice}
        </p>
      ) : null}

      {groupGuests.length === 0 ? (
        <div className="prt-ks" style={{ marginTop: '1rem' }}>
          <b>Belum ada link grup dengan RSVP per orang</b>
          <p>Buat satu link di atas lalu bagikan ke grup WA agar tiap anggota dapat mengisi konfirmasi sendiri.</p>
        </div>
      ) : (
        <div className="prt-group-cards">
          {groupGuests.map((g) => {
            const members = g.groupMembers ?? [];
            const summary = summarizeGroupMembers(members);
            const code = g.invitation?.uniqueCode;
            const grpUrl = code ? `${origin}/i/${code}` : baseUrl;
            const waText = code
              ? generateGroupInvitationShareMessage(g.name, event.title, grpUrl, tone)
              : generatePublicBroadcastMessage(g.name, event.title, grpUrl, tone);
            const grpWaUrl = `https://wa.me/?text=${encodeURIComponent(waText)}`;
            return (
              <article key={g.id} className="prt-group-card">
                <div className="prt-group-card__head">
                  <div>
                    <b>{g.name}</b>
                    <small className="prt-muted" style={{ display: 'block', overflowWrap: 'anywhere' }}>
                      {grpUrl}
                    </small>
                    <small className="prt-muted">
                      {summary.yesCount} hadir ({summary.yesPax} orang) · {summary.noCount} tidak hadir
                    </small>
                  </div>
                  <div className="prt-row-actions">
                    {event.isLive ? (
                      <a href={grpWaUrl} target="_blank" rel="noopener noreferrer" className="prt-wa">
                        Bagikan ke WA
                      </a>
                    ) : null}
                    <button
                      type="button"
                      className="prt-mini-btn"
                      onClick={() => void copyGroupLink(g.id, grpUrl)}
                    >
                      {copiedGroupId === g.id ? 'Tersalin' : 'Salin link'}
                    </button>
                    {!event.readOnly ? (
                      deletingGroupId === g.id ? (
                        <button
                          type="button"
                          className="prt-mini-btn prt-mini-btn--danger"
                          disabled={grpBusyId === g.id}
                          onClick={() => void removeGroup(g.id)}
                          onBlur={() => setDeletingGroupId(null)}
                        >
                          Yakin hapus?
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="prt-mini-btn"
                          onClick={() => setDeletingGroupId(g.id)}
                        >
                          Hapus
                        </button>
                      )
                    ) : null}
                  </div>
                </div>

                {members.length === 0 ? (
                  <p className="prt-muted" style={{ margin: '0.6rem 0 0', fontSize: '13.5px' }}>
                    Belum ada jawaban dari anggota grup.
                  </p>
                ) : (
                  <ul className="prt-group-members">
                    {members.map((m) => (
                      <li key={m.id} className="prt-group-member">
                        <div>
                          <b>{m.memberName}</b>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.2rem' }}>
                            <span className={`prt-st${m.response === 'YES' ? ' prt-st--ok' : ' prt-st--no'}`}>
                              {m.response === 'YES' ? `Hadir · ${m.pax ?? 1} orang` : 'Tidak hadir'}
                            </span>
                            {m.mealChoice ? (
                              <span className="prt-st">Menu: {m.mealChoice}</span>
                            ) : null}
                          </div>
                        </div>
                        {!event.readOnly ? (
                          <button
                            type="button"
                            className="prt-mini-btn"
                            disabled={grpBusyId === m.id}
                            onClick={() => void removeMember(g.id, m.id)}
                          >
                            Hapus
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
