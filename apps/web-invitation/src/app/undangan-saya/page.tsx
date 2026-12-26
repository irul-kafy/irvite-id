'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ClientAuthModal } from '@/components/client-auth-modal';
import { ClientAreaShell } from '@/components/client-area/client-area-shell';
import { loadMyInvitations, type MyInvitations } from '@/components/client-area/my-invitations';
import { MyInvitationsView } from '@/components/client-area/my-invitations-view';
import { deleteClientDraft } from '@/components/draft-delete-button';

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
    <ClientAreaShell
      title="Undangan Saya"
      active="invitations"
      action={
        state.phase === 'ready' && state.events.length > 0 ? (
          <Link href="/undangan-saya/baru" className="ca-btn ca-btn--primary">
            Buat undangan
          </Link>
        ) : null
      }
    >
      <MyInvitationsView
        state={state}
        onSignIn={() => setSigningIn(true)}
        onRetry={reload}
        onDeleteDraft={deleteDraft}
      />
      <ClientAuthModal open={signingIn} onClose={() => setSigningIn(false)} onAuthenticated={reload} />
    </ClientAreaShell>
  );
}
