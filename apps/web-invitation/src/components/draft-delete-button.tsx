import React, { useState } from 'react';

export type DeletePhase = 'idle' | 'confirm' | 'deleting' | 'failed';

/** `false` kalau server menolak atau jaringan putus, supaya layar bisa memberi tahu klien. */
export async function deleteClientDraft(id: string, request: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await request(`/api/client-auth/drafts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return res.ok;
  } catch {
    return false;
  }
}

const buttonStyle: React.CSSProperties = {
  padding: '0.48rem 0.75rem',
  borderRadius: '8px',
  border: '1px solid #fecaca',
  background: '#fef2f2',
  color: '#b91c1c',
  fontSize: '0.8rem',
  fontWeight: 600,
  cursor: 'pointer',
};

export function DraftDeleteView({
  title,
  phase,
  onAsk,
  onCancel,
  onConfirm,
}: {
  title: string;
  phase: DeletePhase;
  onAsk: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (phase === 'idle') {
    return (
      <button type="button" onClick={onAsk} style={buttonStyle}>
        Hapus
      </button>
    );
  }
  const busy = phase === 'deleting';
  return (
    <div
      role="group"
      aria-label={`Konfirmasi hapus draft ${title}`}
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}
    >
      {phase === 'failed' ? (
        <span role="alert" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#b91c1c' }}>
          Gagal menghapus. Coba lagi.
        </span>
      ) : (
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#14221B' }}>Hapus draft ini?</span>
      )}
      {/* Satu kelompok supaya kedua tombol tidak terpisah baris di layar HP */}
      <span style={{ display: 'inline-flex', gap: '0.5rem' }}>
        {/* Fokus ke Batal: menekan Enter dua kali tidak boleh menghapus */}
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={onCancel}
          style={{ ...buttonStyle, border: '1px solid #cbd5e1', background: '#FFFFFF', color: '#19382C' }}
        >
          Batal
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          style={{ ...buttonStyle, border: '1px solid #b91c1c', background: '#b91c1c', color: '#FFFFFF' }}
        >
          {busy ? 'Menghapus…' : 'Ya, hapus'}
        </button>
      </span>
    </div>
  );
}

/** `onDelete` mengembalikan `false` kalau gagal; kalau berhasil, pemanggil membuang barisnya. */
export function DraftDeleteButton({ title, onDelete }: { title: string; onDelete: () => Promise<boolean> }) {
  const [phase, setPhase] = useState<DeletePhase>('idle');
  const confirm = async () => {
    setPhase('deleting');
    if (!(await onDelete())) setPhase('failed');
  };
  return (
    <DraftDeleteView
      title={title}
      phase={phase}
      onAsk={() => setPhase('confirm')}
      onCancel={() => setPhase('idle')}
      onConfirm={() => void confirm()}
    />
  );
}
