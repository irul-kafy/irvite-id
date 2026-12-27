import type { Metadata } from 'next';
import { LandingNavbar } from '../../components/landing-navbar';
import { MasukView } from './masuk-view';
import '../landing.css';
import '../../components/public-pages.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Masuk / Daftar | IRVITE',
  description: 'Masuk atau daftar akun klien IRVITE untuk mengelola undangan, tamu, dan pesanan.',
};

export default async function MasukPage({
  searchParams,
}: {
  searchParams: Promise<{ kembali?: string }>;
}) {
  const params = await searchParams;

  return (
    <>
      <LandingNavbar currentPath="/masuk" />
      <main className="landing-main">
        <MasukView rawReturnTo={params.kembali} />
      </main>
    </>
  );
}
