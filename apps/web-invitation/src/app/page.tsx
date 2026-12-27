import type { Metadata } from 'next';
import UndanganLandingPage from './undangan/page';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'IRVITE — Platform Undangan Digital & Kelola Tamu Eksklusif',
  description:
    'Platform undangan digital personal dan kelola buku tamu resepsi dengan sistem check-in QR Code, RSVP real-time, dan pendampingan petugas profesional.',
  openGraph: {
    title: 'IRVITE — Platform Undangan Digital & Kelola Tamu Eksklusif',
    description:
      'Platform undangan digital personal dan kelola buku tamu resepsi dengan sistem check-in QR Code, RSVP real-time, dan pendampingan petugas profesional.',
    type: 'website',
    images: [
      {
        url: '/images/gateway-undangan.jpg',
        width: 1200,
        height: 630,
        alt: 'IRVITE - Platform Undangan Digital & Kelola Tamu',
      },
    ],
  },
};

/**
 * Beranda Utama Publik IRVITE.
 * E-Tiket sementara disembunyikan dari halaman depan sesuai keputusan Tahap 2
 * (berkas /tiket dan home-gateway-client.tsx tetap utuh untuk pengembangan berikutnya).
 */
export default async function LandingPage() {
  return <UndanganLandingPage />;
}
