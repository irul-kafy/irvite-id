import type { Metadata } from 'next';
import { LandingNavbar } from '../../components/landing-navbar';
import { SiteFooter } from '../../components/site-footer';
import { BukuTamuView } from './buku-tamu-view';
import '../landing.css';
import '../../components/public-pages.css';

export const metadata: Metadata = {
  title: 'Buku Tamu Digital QR Code | IRVITE',
  description:
    'Sistem pencatatan kehadiran tamu resepsi dengan QR Code real-time dan pendampingan petugas profesional IRVITE.',
};

export default function BukuTamuPage() {
  return (
    <>
      <LandingNavbar currentPath="/buku-tamu" />
      <main className="landing-main">
        <BukuTamuView />
        <SiteFooter />
      </main>
    </>
  );
}
