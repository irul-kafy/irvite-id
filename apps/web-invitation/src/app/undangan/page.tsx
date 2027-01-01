import Link from 'next/link';
import type { Metadata } from 'next';
import type { MasterPricingConfig } from 'pricing';
import { getCatalogTemplates, filterAvailableTemplates } from '../../catalog';
import {
  fetchLivePublicPricingConfig,
  fetchPublicHeroShowcase,
  fetchPublicTemplateAvailability,
  fetchPublicTemplatePackages,
  type PublicHeroShowcaseResponse,
} from '../../api/client';
import { LandingNavbar } from '../../components/landing-navbar';
import { LandingHashRedirect } from '../../components/landing-hash-redirect';
import { HeroPhoneShowcase } from '../../components/hero-phone-showcase';
import { DesignRow } from '../../components/design-row';
import { HowItWorks } from '../../components/how-it-works';
import { QrCheckInPhoneMock, QrGuestPhoneMock } from '../../components/qr-phone-visual';
import { SiteFooter } from '../../components/site-footer';
import { getGeneralContactUrl } from '../../utils/contact';
import { formatRupiah } from '../../utils/public-design-catalog';
import '../landing.css';
import '../../components/public-pages.css';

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
  twitter: {
    card: 'summary_large_image',
    title: 'IRVITE — Platform Undangan Digital & Kelola Tamu Eksklusif',
    description:
      'Platform undangan digital personal dan kelola buku tamu resepsi dengan sistem check-in QR Code, RSVP real-time, dan pendampingan petugas profesional.',
    images: ['/images/gateway-undangan.jpg'],
  },
};

const MSG_GENERAL = 'Halo IRVITE, saya tertarik dengan layanan undangan digitalnya.';
const MSG_ASK_PACKAGES = 'Halo IRVITE, saya ingin bertanya tentang pilihan paket undangan digital pernikahan.';

const HERO_FEATURES = [
  'Design Eksklusif',
  'Tautan Personal',
  'RSVP Real-Time',
  'Check-in QR Tamu',
];

function IconWA({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M20.5 3.5A11.8 11.8 0 0 0 12.08 0C5.53 0 .2 5.33.2 11.88c0 2.09.55 4.13 1.59 5.93L.1 24l6.34-1.66a11.87 11.87 0 0 0 5.63 1.43h.01c6.55 0 11.87-5.33 11.87-11.88 0-3.17-1.22-6.15-3.46-8.39Zm-8.42 18.27h-.01a9.84 9.84 0 0 1-5.02-1.38l-.36-.21-3.76.99 1-3.67-.24-.38a9.83 9.83 0 0 1-1.51-5.24c0-5.46 4.45-9.9 9.91-9.9a9.82 9.82 0 0 1 7 2.9 9.83 9.83 0 0 1 2.89 7c0 5.46-4.45 9.9-9.9 9.9Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47a8.9 8.9 0 0 1-1.65-2.05c-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.91-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.06 2.87 1.21 3.07c.15.2 2.09 3.19 5.06 4.47.71.3 1.26.49 1.69.63.71.23 1.35.2 1.86.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.3.17-1.42-.07-.13-.27-.2-.57-.35Z" />
    </svg>
  );
}

function HeroSection({ showcase }: { showcase: PublicHeroShowcaseResponse }) {
  const contactUrl = getGeneralContactUrl(MSG_GENERAL);

  return (
    <section className="hero shell" id="top">
      <div className="hero-copy">
        <svg
          className="hero-copy-arc"
          viewBox="0 0 580 660"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M 0 160 C 80 50 170 15 280 15 C 440 180 430 460 250 640"
            stroke="rgba(197, 168, 128, 0.65)"
            strokeWidth="1.5"
          />
          <path
            d="M 0 210 C 90 70 190 30 320 30 C 480 200 470 480 290 660"
            stroke="rgba(197, 168, 128, 0.32)"
            strokeWidth="1.2"
          />
        </svg>
        <p className="eyebrow">PLATFORM UNDANGAN DIGITAL &amp; KELOLA TAMU</p>
        <h1>
          Sambut setiap tamu,{' '}
          <br className="hero-br" />
          <em>rayakan setiap momen</em>{' '}
          <br className="hero-br" />
          dengan sempurna.
        </h1>
        <p className="lead">
          Undangan digital personal dan terkelola rapi—mulai dari pembagian
          tautan eksklusif, konfirmasi kehadiran (RSVP), hingga kemudahan
          check-in registrasi tamu di lokasi acara.
        </p>
        <div className="hero-actions">
          <Link id="hero-catalog-btn" className="button primary" href="/design">
            Lihat design <span aria-hidden="true">→</span>
          </Link>
          {contactUrl ? (
            <a
              id="hero-wa-btn"
              href={contactUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="button outline"
            >
              <IconWA className="wa-icon" />
              <span>Konsultasi gratis</span>
            </a>
          ) : (
            <button
              type="button"
              id="hero-wa-btn"
              disabled
              className="button outline"
              style={{ opacity: 0.5, cursor: 'not-allowed' }}
              title="Kontak belum dikonfigurasi"
            >
              <IconWA className="wa-icon" />
              <span>Konsultasi gratis</span>
            </button>
          )}
        </div>
        <div className="hero-features" aria-label="Keunggulan layanan">
          {HERO_FEATURES.map((label) => (
            <span key={label} className="hero-feature-item">
              <span>{label}</span>
            </span>
          ))}
        </div>
      </div>

      <HeroPhoneShowcase showcase={showcase} />
    </section>
  );
}

function getStartingPrices(pricingConfig: MasterPricingConfig | null) {
  if (!pricingConfig) return null;
  const activeUndangan = pricingConfig.undanganShowcaseCards
    .filter((c) => c.active !== false)
    .map((c) => c.price);
  const undanganStart =
    activeUndangan.length > 0
      ? Math.min(...activeUndangan)
      : pricingConfig.presetPackages.SACRED.price;

  const bukuTamuCodes = ['SEWA_SISTEM', 'INTIMATE', 'SIGNATURE', 'MAJESTIC'] as const;
  const activeBukuTamu = bukuTamuCodes
    .map((code) => pricingConfig.presetPackages[code])
    .filter((p) => p && p.active !== false)
    .map((p) => p.price);
  const bukuTamuStart =
    activeBukuTamu.length > 0
      ? Math.min(...activeBukuTamu)
      : pricingConfig.presetPackages.INTIMATE.price;

  const capPrices = Object.values(pricingConfig.serviceRates.capacityPrices);
  const customStart = capPrices.length > 0 ? Math.min(...capPrices) : undanganStart;

  return { undanganStart, bukuTamuStart, customStart };
}

function PricingSummaryBand({ pricingConfig }: { pricingConfig: MasterPricingConfig | null }) {
  const prices = getStartingPrices(pricingConfig);
  const askWaUrl = getGeneralContactUrl(MSG_ASK_PACKAGES);

  return (
    <section className="pub-cream-band" id="paket">
      <div className="pub-shell">
        <div className="pub-section-head">
          <h2>Coba dulu, bayar saat mengaktifkan</h2>
          <Link href="/harga" className="pub-btn">
            Lihat semua harga
          </Link>
        </div>

        {prices ? (
          <div className="pub-price-summary">
            <Link href="/harga?tab=undangan">
              <h3>Undangan digital</h3>
              <p>Undangan online dengan nama setiap tamu.</p>
              <span>Mulai</span>
              <b>{formatRupiah(prices.undanganStart)}</b>
            </Link>
            <Link href="/harga?tab=buku-tamu">
              <h3>Dengan buku tamu</h3>
              <p>Undangan dan pencatatan tamu di lokasi.</p>
              <span>Mulai</span>
              <b>{formatRupiah(prices.bukuTamuStart)}</b>
            </Link>
            <Link href="/harga?tab=rakit">
              <h3>Rakit sendiri</h3>
              <p>Pilih sendiri jumlah undangan dan petugas.</p>
              <span>Mulai</span>
              <b>{formatRupiah(prices.customStart)}</b>
            </Link>
          </div>
        ) : (
          <div className="pub-price-error">
            <p style={{ margin: 0 }}>
              Daftar harga belum bisa dimuat saat ini. Hubungi admin untuk info harga terbaru.
            </p>
            {askWaUrl && (
              <a
                href={askWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-btn pub-btn--primary"
              >
                Tanya harga di WhatsApp
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function WaFab() {
  const fabUrl = getGeneralContactUrl(MSG_GENERAL);
  if (!fabUrl) return null;

  return (
    <a
      id="wa-fab"
      href={fabUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="wa-fab"
      aria-label="Hubungi kami via WhatsApp"
    >
      <IconWA />
      <span>Hubungi Kami</span>
    </a>
  );
}

export const dynamic = 'force-dynamic';

export default async function UndanganLandingPage() {
  const [availability, pricingConfig, heroShowcase, studioTemplates] = await Promise.all([
    fetchPublicTemplateAvailability(),
    fetchLivePublicPricingConfig(),
    fetchPublicHeroShowcase(),
    fetchPublicTemplatePackages(),
  ]);
  const allTemplates = getCatalogTemplates();
  const templates =
    availability && availability.length > 0
      ? filterAvailableTemplates(allTemplates, availability)
      : allTemplates;

  return (
    <>
      <LandingNavbar currentPath="/" />
      <LandingHashRedirect />
      <main className="landing-main">
        <HeroSection showcase={heroShowcase} />
        <DesignRow templates={templates} studioTemplates={studioTemplates} />
        <HowItWorks />

        <section className="pub-shell">
          <div className="pub-qr-band">
            <div>
              <h2>Di hari acara, tamu tinggal menunjukkan QR</h2>
              <p>
                Siapa yang datang tercatat rapi tanpa antre menulis di buku tamu kertas.
                Didampingi petugas IRVITE di lokasi acara.
              </p>
              <Link href="/buku-tamu" className="pub-btn pub-btn--gold">
                Lihat cara kerjanya
              </Link>
            </div>
            <div className="pub-qr-pair">
              <QrGuestPhoneMock />
              <QrCheckInPhoneMock count={5} />
            </div>
          </div>
        </section>

        <PricingSummaryBand pricingConfig={pricingConfig} />

        <section className="pub-closing pub-closing--flush">
          <h2>Mulai isi undangan kalian</h2>
          <p>Gratis sampai undangan diaktifkan.</p>
          <div className="pub-cta-row">
            <Link href="/undangan-saya/baru" className="pub-btn pub-btn--gold">
              Buat Undangan
            </Link>
            <Link href="/design" className="pub-btn pub-btn--outline-light">
              Lihat design dulu
            </Link>
          </div>
        </section>

        <SiteFooter />
        <WaFab />
      </main>
    </>
  );
}
