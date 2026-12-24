'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ClientAuthModal, type ClientProfile } from '@/components/client-auth-modal';

interface ClientDraftItem {
  id: string;
  templateSlug: string;
  title: string;
  themeCode: string;
  updatedAt: string;
}

export default function ClientAccountPage() {
  const [client, setClient] = useState<ClientProfile | null>(null);
  const [drafts, setDrafts] = useState<ClientDraftItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);

  const loadAccountAndDrafts = async () => {
    setLoading(true);
    try {
      const meRes = await fetch('/api/client-auth/me', { cache: 'no-store' });
      const meData = await meRes.json();
      if (meData?.client) {
        setClient(meData.client);
        const draftsRes = await fetch('/api/client-auth/drafts', { cache: 'no-store' });
        if (draftsRes.ok) {
          const d = await draftsRes.json();
          setDrafts(Array.isArray(d) ? d : []);
        }
      } else {
        setClient(null);
        setDrafts([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const meRes = await fetch('/api/client-auth/me', { cache: 'no-store' });
        const meData = await meRes.json();
        if (cancelled) return;
        if (meData?.client) {
          setClient(meData.client);
          const draftsRes = await fetch('/api/client-auth/drafts', { cache: 'no-store' });
          if (draftsRes.ok && !cancelled) {
            const d = await draftsRes.json();
            setDrafts(Array.isArray(d) ? d : []);
          }
        } else {
          setClient(null);
          setDrafts([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    await fetch('/api/client-auth/logout', { method: 'POST' });
    setClient(null);
    setDrafts([]);
  };

  const handleDeleteDraft = async (id: string) => {
    const res = await fetch(`/api/client-auth/drafts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setDrafts((prev) => prev.filter((d) => d.id !== id));
    }
  };

  return (
    <main
      style={{
        minHeight: '100vh',
        background: '#F3F6F4',
        color: '#14221B',
        padding: '2.5rem 1.25rem',
      }}
    >
      <div style={{ maxWidth: 880, margin: '0 auto' }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            flexWrap: 'wrap',
            marginBottom: '1.75rem',
          }}
        >
          <div>
            <Link
              href="/templates"
              style={{
                fontSize: '0.84rem',
                fontWeight: 600,
                color: '#19382C',
                textDecoration: 'none',
              }}
            >
              ← Kembali ke Katalog Template
            </Link>
            <h1 style={{ margin: '0.35rem 0 0', fontSize: '1.75rem', color: '#19382C' }}>
              Akun &amp; Draft Undangan Saya
            </h1>
          </div>

          {client ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              style={{
                padding: '0.55rem 1rem',
                borderRadius: '10px',
                border: '1px solid rgba(25, 56, 44, 0.25)',
                background: '#FFFFFF',
                color: '#19382C',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Keluar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              style={{
                padding: '0.65rem 1.2rem',
                borderRadius: '10px',
                border: 'none',
                background: '#19382C',
                color: '#FFFFFF',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Masuk / Daftar Gratis
            </button>
          )}
        </header>

        {loading ? (
          <div
            style={{
              padding: '2rem',
              borderRadius: '16px',
              background: '#FFFFFF',
              border: '1px solid rgba(25, 56, 44, 0.12)',
            }}
          >
            Memuat akun...
          </div>
        ) : !client ? (
          <div
            style={{
              padding: '2rem',
              borderRadius: '16px',
              background: '#FFFFFF',
              border: '1px solid rgba(25, 56, 44, 0.12)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              alignItems: 'flex-start',
            }}
          >
            <h2 style={{ margin: 0, color: '#19382C' }}>Masuk untuk Menyimpan Desain Anda</h2>
            <p style={{ margin: 0, color: '#475569', lineHeight: 1.6 }}>
              Daftar gratis menggunakan Nomor HP &amp; Kata Sandi atau akun Google untuk mengubah template, membuat desain sendiri, dan melanjutkan pemesanan undangan.
            </p>
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              style={{
                padding: '0.72rem 1.35rem',
                borderRadius: '10px',
                border: 'none',
                background: '#19382C',
                color: '#FFFFFF',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Masuk atau Daftar Gratis
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <section
              style={{
                padding: '1.35rem',
                borderRadius: '16px',
                background: '#FFFFFF',
                border: '1px solid rgba(25, 56, 44, 0.12)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '1rem',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#C5A365', textTransform: 'uppercase' }}>
                  Profil Klien Terdaftar
                </span>
                <h2 style={{ margin: '0.2rem 0 0', color: '#19382C' }}>{client.name}</h2>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.88rem', color: '#475569' }}>
                  {client.phone ? `WhatsApp: +${client.phone}` : client.email || 'Akun Google'}
                </p>
              </div>
              <Link
                href="/templates"
                style={{
                  padding: '0.68rem 1.15rem',
                  borderRadius: '10px',
                  background: '#19382C',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                + Pilih / Ubah Template
              </Link>
            </section>

            <section
              style={{
                padding: '1.35rem',
                borderRadius: '16px',
                background: '#FFFFFF',
                border: '1px solid rgba(25, 56, 44, 0.12)',
              }}
            >
              <h2 style={{ margin: '0 0 1rem', fontSize: '1.15rem', color: '#19382C' }}>
                Draft Desain Tersimpan ({drafts.length})
              </h2>
              {drafts.length === 0 ? (
                <p style={{ margin: 0, color: '#64748b' }}>
                  Belum ada draft tersimpan. Buka salah satu template di katalog, lalu klik &ldquo;Simpan Draft&rdquo;.
                </p>
              ) : (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  {drafts.map((draft) => {
                    const studio = draft.templateSlug.startsWith('custom-')
                      ? `/templates/custom/${draft.templateSlug.replace(/^custom-/, '')}`
                      : `/templates/${draft.templateSlug}/demo`;
                    const href = `${studio}?customize=1&draft=${encodeURIComponent(draft.id)}`;
                    return (
                      <div
                        key={draft.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '0.75rem 1rem',
                          minWidth: 0,
                          padding: '0.85rem 1rem',
                          borderRadius: '12px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        {/* Theme codes have no spaces: let them break instead of widening the card */}
                        <div style={{ flex: '1 1 11rem', minWidth: 0, overflowWrap: 'anywhere' }}>
                          <strong style={{ display: 'block', color: '#19382C' }}>{draft.title}</strong>
                          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                            Tema {draft.themeCode} • Diperbarui {new Date(draft.updatedAt).toLocaleDateString('id-ID')}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <Link
                            href={href}
                            style={{
                              padding: '0.48rem 0.85rem',
                              borderRadius: '8px',
                              background: '#19382C',
                              color: '#FFFFFF',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              textDecoration: 'none',
                            }}
                          >
                            Lanjut Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleDeleteDraft(draft.id)}
                            style={{
                              padding: '0.48rem 0.75rem',
                              borderRadius: '8px',
                              border: '1px solid #fecaca',
                              background: '#fef2f2',
                              color: '#b91c1c',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      <ClientAuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={() => {
          setAuthOpen(false);
          void loadAccountAndDrafts();
        }}
      />
    </main>
  );
}
