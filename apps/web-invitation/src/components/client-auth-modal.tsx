'use client';

import React, { useState } from 'react';
import { ClientAuthForm, type ClientProfile } from './client-auth-form';
import './client-auth-modal.css';

export type { ClientProfile };

interface ClientAuthModalProps {
  open: boolean;
  reason?: string;
  onClose: () => void;
  onAuthenticated: (client: ClientProfile) => void;
}

/** Closing removes the dialog, so a typed password never waits for the next person. */
export function ClientAuthModal({ open, ...dialog }: ClientAuthModalProps) {
  return open ? <ClientAuthDialog {...dialog} /> : null;
}

function ClientAuthDialog({
  reason,
  onClose,
  onAuthenticated,
}: Omit<ClientAuthModalProps, 'open'>) {
  const [tab, setTab] = useState<'login' | 'register'>('login');

  return (
    <div className="irv-auth-backdrop" role="dialog" aria-modal="true" aria-label="Akun IRVITE">
      <div className="irv-auth-modal">
        <div className="irv-auth-head">
          <div>
            <span className="irv-auth-eyebrow">Akun Klien IRVITE</span>
            <h2>{tab === 'login' ? 'Masuk ke Akun Anda' : 'Daftar Akun Gratis'}</h2>
          </div>
          <button
            type="button"
            className="irv-auth-close"
            onClick={onClose}
            aria-label="Tutup jendela akun"
          >
            ✕
          </button>
        </div>

        {reason && <p className="irv-auth-reason">{reason}</p>}

        <ClientAuthForm onTabChange={setTab} onAuthenticated={onAuthenticated} />
      </div>
    </div>
  );
}
