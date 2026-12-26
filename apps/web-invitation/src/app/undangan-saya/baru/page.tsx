import type { Metadata } from 'next';
import { ClientAreaShell } from '@/components/client-area/client-area-shell';
import { CreateInvitationForm } from '@/components/portal/create-invitation-form';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Buat Undangan | IRVITE' };

export default async function NewInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ design?: string }>;
}) {
  const params = await searchParams;
  return (
    <ClientAreaShell title="Buat undangan" active="invitations">
      <CreateInvitationForm initialDesignSlug={params.design} />
    </ClientAreaShell>
  );
}
