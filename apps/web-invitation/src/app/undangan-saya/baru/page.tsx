import type { Metadata } from 'next';
import { LandingNavbar } from '@/components/landing-navbar';
import { CreateInvitationForm } from '@/components/portal/create-invitation-form';
import '../../landing.css';
import '@/components/public-pages.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Buat Undangan | IRVITE' };

export default async function NewInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ design?: string; template?: string }>;
}) {
  const params = await searchParams;
  return (
    <>
      <LandingNavbar currentPath="/undangan-saya/baru" />
      <main className="landing-main">
        <div className="pub-shell">
          <CreateInvitationForm
            initialDesignSlug={params.design}
            initialTemplateId={params.template}
          />
        </div>
      </main>
    </>
  );
}
