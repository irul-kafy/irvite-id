'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ClientAuthModal } from '@/components/client-auth-modal';
import { LandingNavbar } from '@/components/landing-navbar';
import { loadMyInvitations, type MyInvitations } from '@/components/client-area/my-invitations';
import { MyInvitationsView } from '@/components/client-area/my-invitations-view';
import { deleteClientDraft } from '@/components/draft-delete-button';
import '@/components/client-area/client-area.css';
import '../landing.css';
import '@/components/public-pages.css';

export default function MyInvitationsPage() {
  const [state, setState] = useState<MyInvitations | { phase: 'loading' }>({ phase: 'loading' });
  const [round, setRound] = useState(0);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    let active = true;
    void loadMyInvitations().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [round]);

  const reload = useCallback(() => {
    setSigningIn(false);
    setState({ phase: 'loading' });
    setRound((now) => now + 1);
  }, []);

  const deleteDraft = async (id: string) => {
    const deleted = await deleteClientDraft(id);
    if (deleted) {
      setState((now) =>
        now.phase === 'ready' ? { ...now, drafts: now.drafts?.filter((draft) => draft.id !== id) ?? null } : now,
      );
    }
    return deleted;
  };

  return (
    <>
      <LandingNavbar currentPath="/undangan-saya" />
      <main className="landing-main ca">
        <div className="pub-shell pub-sls">
          <div className="pub-sls__head">
            <div>
              <h1>Undangan Saya</h1>
              <p>Semua undangan di akun kalian.</p>
            </div>
            <div className="pub-sls__head-actions">
              <Link href="/akun" className="pub-btn">
                Akun
              </Link>
              {state.phase === 'ready' && state.events.length > 0 ? (
                <Link href="/undangan-saya/baru" className="pub-btn pub-btn--primary">
                  Buat undangan
                </Link>
              ) : null}
            </div>
          </div>

          <MyInvitationsView
            state={state}
            onSignIn={() => setSigningIn(true)}
            onRetry={reload}
            onDeleteDraft={deleteDraft}
          />
          <ClientAuthModal open={signingIn} onClose={() => setSigningIn(false)} onAuthenticated={reload} />
        </div>
      </main>
    </>
  );
}
