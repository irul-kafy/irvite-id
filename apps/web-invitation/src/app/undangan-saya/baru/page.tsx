import type { Metadata } from 'next';
import { ClientAreaShell } from '@/components/client-area/client-area-shell';
import { CreateInvitationForm } from '@/components/portal/create-invitation-form';

export const metadata: Metadata = { title: 'Buat Undangan | IRVITE' };

export default function NewInvitationPage() {
  return (
    <ClientAreaShell title="Buat undangan" active="invitations">
      <CreateInvitationForm />
    </ClientAreaShell>
  );
}
