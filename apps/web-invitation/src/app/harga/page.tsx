import type { Metadata } from 'next';
import { fetchLivePublicPricingConfig } from '../../api/client';
import { LandingNavbar } from '../../components/landing-navbar';
import { SiteFooter } from '../../components/site-footer';
import { HargaView } from './harga-view';
import '../landing.css';
import '../../components/public-pages.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Harga Paket Undangan Digital & Buku Tamu | IRVITE',
  description:
    'Lihat daftar harga resmi undangan digital, buku tamu QR Code, atau rakit paket sendiri sesuai kebutuhan acaramu.',
};

export default async function HargaPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [pricingConfig, params] = await Promise.all([
    fetchLivePublicPricingConfig(),
    searchParams,
  ]);
  const initialTab =
    params.tab === 'buku-tamu' || params.tab === 'rakit' ? params.tab : 'undangan';

  return (
    <>
      <LandingNavbar currentPath="/harga" />
      <main className="landing-main">
        <HargaView pricingConfig={pricingConfig} initialTab={initialTab} />
        <SiteFooter />
      </main>
    </>
  );
}
