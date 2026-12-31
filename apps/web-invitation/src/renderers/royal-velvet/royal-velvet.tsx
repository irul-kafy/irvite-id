'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { RendererProps } from '../registry';
import { RsvpForm } from '../../components/rsvp-form';
import QRDisplay from '../../components/QRDisplay';
import { AddToCalendarButton } from '../../components/calendar';
import { QrisGiftCard } from '../../components/qris';
import { CountdownSection } from '../shared/sections';
import { getCanonicalInvitationUrl } from '../../utils/url';
import { formatCeremonyDate, formatCeremonyTime, parseTargetEpoch } from '../datetime-formatter';
import {
  shouldRenderRsvpAndQr,
  shouldRenderCheckInQr,
  shouldRenderSereneGuest,
  extractPublicRecipientFromSearchParams,
} from '../mode-gating';
import {
  adaptRoyalVelvetContent,
  adaptRoyalVelvetMedia,
} from './royal-velvet.adapter';
import {
  BaroqueCrestSvg,
  BaroqueCornerSvg,
  BaroqueDividerSvg,
  BaroquePetalSvg,
} from './ornaments';
import styles from './royal-velvet.module.css';

interface WishItem {
  name: string;
  message: string;
  createdAt: string;
}

const DEFAULT_WISHES: WishItem[] = [
  {
    name: 'Keluarga Besar Prof. Dr. Arman Wijaya',
    createdAt: 'Baru saja',
    message:
      'Selamat menempuh hidup baru untuk Neng Citra dan Kang Galih. Semoga menjadi keluarga sakinah, mawaddah, warahmah penuh keberkahan.',
  },
  {
    name: 'dr. Clarissa Putri, Sp.A & Suami',
    createdAt: '20 menit lalu',
    message:
      'Happy Wedding Citra & Galih! Semoga senantiasa dilimpahi kebahagiaan dan keberkahan sepanjang usia.',
  },
  {
    name: 'Raden Bagus Pradipta, S.T.',
    createdAt: '1 jam lalu',
    message:
      'Selamat berbahagia sahabatku! InsyaAllah mahligai rumah tangga kalian berdua senantiasa dirahmati Allah SWT.',
  },
  {
    name: 'Nadya Maharani, M.Ds.',
    createdAt: '3 jam lalu',
    message:
      'Turut bersuka cita atas pernikahan Citra & Galih. Doa terbaik selalu menyertai perjalanan cinta kalian berdua!',
  },
];

export function RoyalVelvetRenderer({
  data,
  uniqueCode,
  isPreview = false,
  mode = 'PUBLIC',
  canonicalUrl,
}: RendererProps) {
  const content = useMemo(
    () =>
      adaptRoyalVelvetContent(
        data.event?.content,
        data.event?.title,
        data.event?.eventDate,
        data.event?.locationDetails,
        isPreview,
      ),
    [
      data.event?.content,
      data.event?.title,
      data.event?.eventDate,
      data.event?.locationDetails,
      isPreview,
    ],
  );

  const media = useMemo(
    () => adaptRoyalVelvetMedia(data.mediaBySlot, data.media, isPreview),
    [data.mediaBySlot, data.media, isPreview],
  );

  const guestVisible = shouldRenderSereneGuest(mode, data?.guest);
  const showRsvpAndQr = shouldRenderRsvpAndQr(mode, uniqueCode, isPreview);
  const showCheckInQr = shouldRenderCheckInQr(
    mode,
    uniqueCode,
    isPreview,
    data?.event?.qrCheckInEnabled,
  );

  // Guest Name Resolution
  const [guestName, setGuestName] = useState<string>(() => {
    if (guestVisible && data.guest?.name) return data.guest.name;
    if (data.guest?.name) return data.guest.name;
    return 'Bapak / Ibu / Saudara/i';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const urlGuest = extractPublicRecipientFromSearchParams(sp);
      if (urlGuest) {
        setGuestName(urlGuest);
      } else if (guestVisible && data.guest?.name) {
        setGuestName(data.guest.name);
      } else if (data.guest?.name) {
        setGuestName(data.guest.name);
      } else {
        setGuestName('Bapak / Ibu / Saudara/i');
      }
    }
  }, [data.guest?.name, guestVisible]);

  // Audio & Curtain Opening State
  const [isOpen, setIsOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Toast Notification
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 2600);
  }, []);

  const handleOpenInvitation = useCallback(() => {
    setIsOpen(true);
    if (audioRef.current) {
      audioRef.current.volume = 0.75;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          // Autoplay blocked by browser policy
        });
    }
  }, []);

  const toggleMusic = useCallback(() => {
    if (!audioRef.current) return;
    if (audioRef.current.paused) {
      audioRef.current
        .play()
        .then(() => {
          setIsPlaying(true);
          showToast('Musik orkestra diputar');
        })
        .catch(() => { });
    } else {
      audioRef.current.pause();
      setIsPlaying(false);
      showToast('Musik orkestra dijeda');
    }
  }, [showToast]);

  // Countdown Timer
  const primaryCeremonyDate = content.ceremonies[0]?.startDateTime || '2027-02-14T08:00:00+07:00';

  // Lightbox Modal
  const [lightboxData, setLightboxData] = useState<{
    src: string;
    caption: string;
  } | null>(null);

  // Royal Wishes Form & Feed
  const initialWishItems: WishItem[] =
    data.wishes?.items && data.wishes.items.length > 0
      ? data.wishes.items.map((w) => ({
        name: w.name,
        message: w.message,
        createdAt:
          w.dateLabel ||
          (w.createdAt
            ? new Date(w.createdAt).toLocaleDateString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              timeZone: 'Asia/Jakarta',
            })
            : 'Baru saja'),
      }))
      : isPreview
        ? DEFAULT_WISHES
        : [];

  const [wishes, setWishes] = useState<WishItem[]>(initialWishItems);
  const [formName, setFormName] = useState(data.guest?.name || '');
  const [formMsg, setFormMsg] = useState('');
  const [isSubmittingWish, setIsSubmittingWish] = useState(false);
  const [copyStatus, setCopyStatus] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (data.wishes?.items && data.wishes.items.length > 0) {
      setWishes(
        data.wishes.items.map((w) => ({
          name: w.name,
          message: w.message,
          createdAt:
            w.dateLabel ||
            (w.createdAt
              ? new Date(w.createdAt).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                timeZone: 'Asia/Jakarta',
              })
              : 'Baru saja'),
        })),
      );
    }
  }, [data.wishes?.items]);

  const handleCopyAccount = useCallback(
    (accountNumber: string, idx: number, bankName: string) => {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(accountNumber);
      }
      setCopyStatus((prev) => ({ ...prev, [idx]: true }));
      showToast(`Nomor rekening ${bankName} berhasil disalin!`);
      setTimeout(() => {
        setCopyStatus((prev) => ({ ...prev, [idx]: false }));
      }, 2200);
    },
    [showToast],
  );

  const handleWishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formMsg.trim() || isSubmittingWish) return;

    setIsSubmittingWish(true);
    const cleanName = formName.trim();
    const cleanMsg = formMsg.trim();

    try {
      if (uniqueCode) {
        await fetch(
          `/api-proxy/invitations/public/${encodeURIComponent(uniqueCode)}/wishes`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: cleanName, message: cleanMsg }),
          },
        );
      } else if (data.event?.slug) {
        await fetch(
          `/api-proxy/events/public/${encodeURIComponent(data.event.slug)}/wishes`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: cleanName, message: cleanMsg }),
          },
        );
      }

      const newWish: WishItem = {
        name: cleanName,
        message: cleanMsg,
        createdAt: 'Baru saja',
      };

      setWishes((prev) => [newWish, ...prev]);
      setFormMsg('');
      showToast('Terima kasih! Untaian doa restu Anda telah terkirim.');
    } catch {
      showToast('Terjadi kesalahan saat mengirim doa restu.');
    } finally {
      setIsSubmittingWish(false);
    }
  };

  // Active Bottom Nav Tracker
  const [activeNav, setActiveNav] = useState('sec-cover');

  const scrollToSection = (id: string) => {
    setActiveNav(id);
    if (id === 'sec-cover') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const formatTanggalIndo = (isoStr: string) => formatCeremonyDate(isoStr, content.timeZone) || isoStr;

  const formatJamIndo = (isoStr: string) => {
    const time = formatCeremonyTime(isoStr, content.timeZone);
    return time ? `Pukul ${time.replace(':', '.')} – Selesai` : '';
  };

  return (
    <div
      className={`${styles.invitationRoot} ${!isOpen ? styles.isLocked : styles.isUnlocked}`}
    >
      {/* Background Audio */}
      {media.bgMusicUrl && (
        <audio
          ref={audioRef}
          src={media.bgMusicUrl}
          loop
          preload="auto"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
        />
      )}

      {/* Floating Particles (12 items, GPU animated, pointer-events: none) */}
      <div className={styles.particleStage} aria-hidden="true">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className={styles.floatingParticle}
            style={
              {
                '--x-start': `${(i / 12) * 92 + 4}vw`,
                '--x-end': `${((i % 2 === 0 ? 1 : -1) * (10 + i * 1.5)) + (i / 12) * 92}vw`,
                '--p-scale': (0.65 + (i % 4) * 0.15).toFixed(2),
                animationDuration: `${(12 + (i % 5) * 2.4).toFixed(1)}s`,
                animationDelay: `${(i * 0.85).toFixed(1)}s`,
              } as React.CSSProperties
            }
          >
            <BaroquePetalSvg variant={i % 2 === 0 ? 1 : 2} />
          </div>
        ))}
      </div>

      {/* Floating Music Controller */}
      <div
        className={`${styles.musicFloatingWrap} ${isOpen ? styles.isActive : ''}`}
      >
        <button
          type="button"
          aria-label="Putar atau jeda musik"
          title="Putar / Jeda Musik"
          className={styles.musicFabBtn}
          onClick={toggleMusic}
        >
          <div
            className={`${styles.gramophoneDisc} ${!isPlaying ? styles.isPaused : ''}`}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="12" cy="12" r="10" />
              <circle cx="12" cy="12" r="3" fill="currentColor" />
              <path d="M12 2A10 10 0 0 1 22 12" />
            </svg>
          </div>
        </button>
      </div>

      {/* Toast Notification */}
      <div
        className={`${styles.royalToast} ${toastMsg ? styles.isShown : ''}`}
        role="alert"
      >
        {toastMsg}
      </div>

      {/* =========================================================================
           OPENING CURTAIN GATE OVERLAY (KONTROL PENUH FULLSCREEN)
           ========================================================================= */}
      <div
        className={`${styles.coverGateOverlay} ${isOpen ? styles.coverGateUnlocked : ''
          }`}
        role="dialog"
        aria-modal="true"
        aria-label="Pintu Masuk Undangan Royal Velvet"
      >
        {/* Background Foto Cover */}
        <div className={styles.heroBgMedia}>
          <img
            src={media.heroPhotoUrl}
            alt={`${content.partnerOneName} & ${content.partnerTwoName}`}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src =
                '/templates/royal-velvet/photo-hero.webp';
            }}
          />
          <div className={styles.heroBgVignette} />
        </div>

        {/* Tirai Teater Beludru Kiri & Kanan */}
        <div className={`${styles.curtainWing} ${styles.curtainLeft}`} />
        <div className={`${styles.curtainWing} ${styles.curtainRight}`} />

        {/* Ornamen Bingkai Emas */}
        <div className={styles.heroOrnateBorder} />

        {/* Center Seal Card: Monogram, Cameo Portrait, Nama Pasangan, & Tombol Buka Undangan */}
        <div className={styles.coverCenterSeal}>
          {/* Top Chandeliers & Monogram */}
          <div className={styles.heroTopChandeliers}>
            <BaroqueCornerSvg className={styles.ornamentCorner} />
            <BaroqueCrestSvg className={styles.ornamentCrest} />
            <BaroqueCornerSvg className={styles.ornamentCorner} flipX />
          </div>

          <div className={styles.cameoPortraitWrap}>
            <div className={styles.cameoMandalaRing}>
              <div className={`${styles.loopSpinSlow} ${styles.mandalaSpin}`}>
                <svg viewBox="0 0 200 200" fill="none" className={styles.mandalaSvg}>
                  <circle cx="100" cy="100" r="94" stroke="currentColor" strokeWidth="1" strokeDasharray="6 4" />
                  <circle cx="100" cy="100" r="88" stroke="currentColor" strokeWidth="0.8" />
                </svg>
              </div>
            </div>
            <div className={styles.cameoOvalFrame}>
              <div className={styles.cameoOvalInner}>
                <img
                  src={media.heroPhotoUrl}
                  alt={`${content.partnerOneName} & ${content.partnerTwoName}`}
                />
              </div>
            </div>
          </div>

          <p className={styles.sectionEyebrow}>The Royal Wedding Celebration</p>

          <h1 className={styles.heroCoupleTitle}>
            <span>{content.partnerOneName}</span>
            <span className={styles.heroAmp}>&amp;</span>
            <span>{content.partnerTwoName}</span>
          </h1>

          <div className={styles.heroDateRibbon}>
            <span>{formatTanggalIndo(primaryCeremonyDate)}</span>
          </div>

          {/* Sapaan Tamu Kehormatan & Tombol Buka Undangan */}
          <div className={styles.heroGuestBox}>
            <p className={styles.guestGreetingLabel}>
              Kepada Yth. Bapak / Ibu / Saudara/i
            </p>
            <p className={styles.guestHonoreeName}>{guestName}</p>

            <button
              type="button"
              className={styles.btnRoyalGold}
              onClick={handleOpenInvitation}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <span>Buka Undangan</span>
            </button>
          </div>
        </div>
      </div>

      {/* =========================================================================
           MAIN INVITATION CONTENT (TERKUNCI PENUH SEBELUM DIBUKA)
           ========================================================================= */}
      <main className={styles.mainContainer}>
        {/* SECTION 1: HERO / SAMAPUL UNDANGAN UTAMA (TERBUKA) */}
        <header id="sec-cover" className={styles.mainHeroBanner}>
          <div className={styles.heroBgMedia}>
            <img
              src={media.heroPhotoUrl}
              alt={`${content.partnerOneName} & ${content.partnerTwoName}`}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src =
                  '/templates/royal-velvet/photo-hero.webp';
              }}
            />
            <div className={styles.heroBgVignette} />
          </div>

          <div className={styles.heroOrnateBorder} />

          <div className={styles.heroTopChandeliers}>
            <BaroqueCornerSvg className={styles.ornamentCorner} />
            <BaroqueCrestSvg className={styles.ornamentCrest} />
            <BaroqueCornerSvg className={styles.ornamentCorner} flipX />
          </div>

          <div className={styles.heroCenterPiece}>
            <p className={styles.sectionEyebrow}>The Royal Wedding Celebration</p>

            <h1 className={styles.heroCoupleTitle}>
              <span>{content.partnerOneName}</span>
              <span className={styles.heroAmp}>&amp;</span>
              <span>{content.partnerTwoName}</span>
            </h1>

            <div className={styles.heroDateRibbon}>
              <span>{formatTanggalIndo(primaryCeremonyDate)}</span>
            </div>

            <div className={styles.scrollCueWrap}>
              <div className={styles.scrollCueBadge}>
                <span>Gulir ke Bawah</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={styles.scrollCueArrow}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
              </div>
            </div>
          </div>
        </header>

        {/* =========================================================================
           SECTION 2: AYAT & FALSAFAH SUCI (SURAH AR-RUM / DOAL)
           ========================================================================= */}
        <section id="sec-quote" className={styles.irviteSection}>
          <div className={styles.containerShell} style={{ maxWidth: '680px', textAlign: 'center' }}>
            <div className={`${styles.revealItem} ${styles.isShown}`}>
              <BaroqueDividerSvg className={styles.dividerAbove} />
              {content.openingText && (
                <p className={styles.sectionSubtitle} style={{ marginBottom: '1rem' }}>
                  {content.openingText}
                </p>
              )}
              <p className={styles.quoteText}>
                {content.quote}
              </p>
              <span className={styles.quoteSource}>
                {content.prayerSource}
              </span>
              <BaroqueDividerSvg className={styles.dividerBelow} />
            </div>
          </div>
        </section>

        {/* =========================================================================
           SECTION 3: PROFIL KEDUA MEMPELAI (THE BRIDE & THE GROOM)
           ========================================================================= */}
        <section id="sec-couple" className={styles.irviteSection}>
          <div className={styles.containerShell}>
            <div className={`${styles.revealItem} ${styles.isShown}`}>
              <span className={styles.sectionEyebrow}>The Royal Couple</span>
              <h2 className={styles.sectionHeading}>Mempelai Wanita &amp; Pria</h2>
              <p className={styles.sectionSubtitle}>{content.prayer}</p>
            </div>

            <div className={styles.coupleGrid}>
              {/* The Bride */}
              <article className={`${styles.baroqueCard} ${styles.textCenter}`}>
                <div className={styles.royalDomeFrame}>
                  <div className={styles.royalDomeInner}>
                    <img
                      src={media.bridePhotoUrl}
                      alt={content.partnerOneFullName}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          '/templates/royal-velvet/photo-bride.webp';
                      }}
                    />
                  </div>
                </div>

                <span className={styles.sectionEyebrow}>The Bride</span>
                <h3 className={styles.coupleNicknameHighlight}>
                  {content.partnerOneName}
                </h3>
                <p className={styles.coupleFullnameTitle}>
                  {content.partnerOneFullName}
                </p>
                {content.partnerOneFamily && (
                  <>
                    <div className={styles.goldDividerLine} />
                    <p className={styles.mutedText}>
                      {content.partnerOneFamily}
                    </p>
                  </>
                )}
              </article>

              {/* The Groom */}
              <article className={`${styles.baroqueCard} ${styles.textCenter}`}>
                <div className={styles.royalDomeFrame}>
                  <div className={styles.royalDomeInner}>
                    <img
                      src={media.groomPhotoUrl}
                      alt={content.partnerTwoFullName}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          '/templates/royal-velvet/photo-groom.webp';
                      }}
                    />
                  </div>
                </div>

                <span className={styles.sectionEyebrow}>The Groom</span>
                <h3 className={styles.coupleNicknameHighlight}>
                  {content.partnerTwoName}
                </h3>
                <p className={styles.coupleFullnameTitle}>
                  {content.partnerTwoFullName}
                </p>
                {content.partnerTwoFamily && (
                  <>
                    <div className={styles.goldDividerLine} />
                    <p className={styles.mutedText}>
                      {content.partnerTwoFamily}
                    </p>
                  </>
                )}
              </article>
            </div>
          </div>
        </section>

        {/* =========================================================================
           SECTION 4: KISAH CINTA (LOVE STORY TIMELINE)
           ========================================================================= */}
        {content.stories.length > 0 && (
          <section id="sec-story" className={styles.irviteSection}>
            <div className={styles.containerShell}>
              <div className={`${styles.revealItem} ${styles.isShown}`}>
                <span className={styles.sectionEyebrow}>Our Journey</span>
                <h2 className={styles.sectionHeading}>Simfoni Kisah Kasih</h2>
                <p className={styles.sectionSubtitle}>
                  Untaian babak perjalanan yang merajut dua jiwa dalam ikatan suci
                  penuh restu.
                </p>
              </div>

              <div className={styles.storyLayout}>
                {/* Kolom Kiri: Foto Kisah Kasih */}
                <div className={styles.cameoPortraitWrap} style={{ width: '100%', maxWidth: '280px', height: '360px' }}>
                  <div className={styles.cameoOvalFrame}>
                    <div className={styles.cameoOvalInner}>
                      <img
                        src={media.storyPhotoUrl}
                        alt="Kisah Kasih Mempelai"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src =
                            '/templates/royal-velvet/photo-story.webp';
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Kolom Kanan: Linimasa Babak Kisah */}
                <div className={styles.storyTimelineList}>
                  {content.stories.map((item, idx) => (
                    <article key={idx} className={styles.storyStepCard}>
                      <span className={styles.storyYearPill}>{item.year}</span>
                      <h3 className={styles.storyStepTitle}>
                        {item.title}
                      </h3>
                      <p className={styles.mutedText}>
                        {item.description}
                      </p>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* =========================================================================
           SECTION 5: RANGKAIAN ACARA & COUNTDOWN TIMER
           ========================================================================= */}
        <section id="sec-event" className={styles.irviteSection}>
          <div className={styles.containerShell}>
            <div className={`${styles.revealItem} ${styles.isShown}`}>
              <span className={styles.sectionEyebrow}>Save The Date</span>
              <h2 className={styles.sectionHeading}>Rangkaian Acara Bahagia</h2>
              <p className={styles.sectionSubtitle}>
                Kami menantikan kehadiran serta doa restu Bapak/Ibu/Saudara/i pada
                hari istimewa kami:
              </p>
            </div>

            {/* Countdown Timer (Hari, Jam, Menit, Detik) */}
            <CountdownSection
              epoch={parseTargetEpoch(primaryCeremonyDate, content.timeZone)}
              className={styles.countdownGrid}
              itemClassName={styles.countdownBox}
              numberClassName={styles.countdownNum}
              labelClassName={styles.countdownUnit}
            />

            {/* Kartu Sesi Acara (Akad & Resepsi) */}
            <div className={styles.coupleGrid}>
              {content.ceremonies.map((cer, idx) => (
                <article key={idx} className={`${styles.baroqueCard} ${styles.ceremonyCard}`}>
                  <div>
                    <span className={styles.sectionEyebrow}>
                      {content.ceremonies.length === 1
                        ? 'Rangkaian Acara'
                        : `Acara ${String(idx + 1).padStart(2, '0')}`}
                    </span>
                    <h3 className={styles.ceremonyTitle}>
                      {cer.title}
                    </h3>
                    <div className={styles.goldDividerLine} />
                    <p className={styles.ceremonyDate}>
                      {formatTanggalIndo(cer.startDateTime)}
                    </p>
                    <p className={styles.ceremonyTime}>
                      {cer.dateOnly ? '' : formatJamIndo(cer.startDateTime)}
                    </p>

                    {(cer.venue || cer.address) && (
                      <div className={styles.venueBox}>
                        <p className={styles.venueName}>
                          {cer.venue}
                        </p>
                        {cer.address && (
                          <p className={styles.venueAddress}>
                            {cer.address}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={styles.ceremonyActions}>
                    {cer.mapsUrl && (
                      <a
                        href={cer.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.btnRoyalGold}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        <span>Buka Google Maps</span>
                      </a>
                    )}
                    {!cer.dateOnly && (
                      <AddToCalendarButton
                        event={{
                          title: `${cer.title} - ${content.partnerOneName} & ${content.partnerTwoName}`,
                          startDateTime: cer.startDateTime,
                          endDateTime: cer.endDateTime,
                          venue: cer.venue,
                          address: cer.address,
                          description: `Pernikahan ${content.partnerOneName} & ${content.partnerTwoName}. Merupakan kehormatan bagi kami atas kehadiran dan doa restu Anda.`,
                          url: canonicalUrl || undefined,
                          timeZone: content.timeZone,
                        }}
                        theme="royal-velvet"
                      />
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* =========================================================================
           SECTION 6: GALERI FOTO MOMEN BAHAGIA
           ========================================================================= */}
        {media.galleryPhotos.length > 0 && (
          <section id="sec-gallery" className={styles.irviteSection}>
            <div className={styles.containerShell}>
              <div className={`${styles.revealItem} ${styles.isShown}`}>
                <span className={styles.sectionEyebrow}>Captured Moments</span>
                <h2 className={styles.sectionHeading}>Galeri Kenangan Indah</h2>
                <p className={styles.sectionSubtitle}>
                  Sentuhan potret kebahagiaan dalam balutan keanggunan klasik abadi.
                </p>
              </div>

              <div className={styles.galleryGrid}>
                {media.galleryPhotos.map((photoUrl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={styles.galleryThumbBtn}
                    onClick={() =>
                      setLightboxData({
                        src: photoUrl,
                        caption: `Momen Bahagia ${idx + 1}`,
                      })
                    }
                  >
                    <img
                      src={photoUrl}
                      alt={`Galeri Momen ${idx + 1}`}
                      loading="lazy"
                    />
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* =========================================================================
           SECTION 7: TANDA KASIH DIGITAL / REKENING BANK
           ========================================================================= */}
        {(content.giftAccounts.length > 0 || Boolean(media.qrisUrl)) && (
          <section id="sec-gift" className={styles.irviteSection}>
            <div className={styles.containerShell} style={{ maxWidth: '680px', textAlign: 'center' }}>
              <div className={`${styles.revealItem} ${styles.isShown}`}>
                <span className={styles.sectionEyebrow}>Wedding Gift</span>
                <h2 className={styles.sectionHeading}>{content.giftTitle}</h2>
                <p className={styles.sectionSubtitle}>{content.giftMessage}</p>
              </div>

              {content.giftAccounts.length > 0 && (
                <div
                  className={styles.coupleGrid}
                  style={
                    content.giftAccounts.length === 1
                      ? { maxWidth: '440px', margin: '0 auto' }
                      : undefined
                  }
                >
                  {content.giftAccounts.map((acc, idx) => (
                    <article key={idx} className={`${styles.baroqueCard} ${styles.accountCard}`}>
                      <div>
                        <span className={styles.bankBadge}>
                          {acc.bankName}
                        </span>
                        <p className={styles.accountLabel}>
                          Nomor Rekening
                        </p>
                        <p className={styles.accountNumber}>
                          {acc.accountNumber}
                        </p>
                        <p className={styles.accountHolder}>
                          a.n. {acc.accountHolder}
                        </p>
                      </div>

                      <button
                        type="button"
                        className={styles.btnRoyalOutline}
                        onClick={() =>
                          handleCopyAccount(acc.accountNumber, idx, acc.bankName)
                        }
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                        <span>
                          {copyStatus[idx] ? 'Nomor Tersalin ✓' : 'Salin Nomor Rekening'}
                        </span>
                      </button>
                    </article>
                  ))}
                </div>
              )}

              <QrisGiftCard
                qrisUrl={media.qrisUrl}
                coupleName={`${content.partnerOneName} & ${content.partnerTwoName}`}
                theme="royal-velvet"
              />
            </div>
          </section>
        )}

        {/* =========================================================================
           SECTION 8: UNTAIAN DOA & PESAN RESTU (ROYAL GUESTBOOK)
           ========================================================================= */}
        <section id="sec-wishes" className={styles.irviteSection}>
          <div className={styles.containerShell} style={{ maxWidth: '680px' }}>
            <div className={`${styles.revealItem} ${styles.isShown} ${styles.textCenter}`}>
              <span className={styles.sectionEyebrow}>Royal Wishes &amp; Blessings</span>
              <h2 className={styles.sectionHeading}>Untaian Doa &amp; Pesan Restu</h2>
              <p className={styles.sectionSubtitle}>
                Tuliskan doa tulus dan ucapan selamat penuh berkah untuk mengiringi
                langkah mulia kedua mempelai.
              </p>
              <div className={styles.wishesCount}>
                <span>{wishes.length} Doa Restu Masuk</span>
              </div>
            </div>

            {/* Form Kirim Doa Restu */}
            <form
              onSubmit={handleWishSubmit}
              className={`${styles.baroqueCard} ${styles.wishesFormCard}`}
            >
              <div className={styles.formFieldGroup}>
                <div className={styles.formFieldHeader}>
                  <label className={styles.formLabel}>Nama Anda / Tamu Kehormatan</label>
                  <span className={styles.formCounter}>{formName.length}/120</span>
                </div>
                <input
                  type="text"
                  className={styles.formControl}
                  maxLength={120}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Tuliskan nama Anda..."
                  required
                />
              </div>

              <div className={styles.formFieldGroup}>
                <div className={styles.formFieldHeader}>
                  <label className={styles.formLabel}>Untaian Doa &amp; Pesan Restu</label>
                  <span className={styles.formCounter}>{formMsg.length}/500</span>
                </div>
                <textarea
                  className={styles.formControl}
                  rows={3}
                  maxLength={500}
                  value={formMsg}
                  onChange={(e) => setFormMsg(e.target.value)}
                  placeholder="Tuliskan ucapan selamat dan doa tulus untuk kedua mempelai..."
                  required
                />
              </div>

              <button
                type="submit"
                className={styles.btnRoyalGold}
                disabled={isSubmittingWish}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
                <span>{isSubmittingWish ? 'Mengirimkan…' : 'Kirim Untaian Doa'}</span>
              </button>
            </form>

            {/* Feed Doa Restu */}
            <div className={styles.wishesFeed}>
              {wishes.length > 0 ? (
                wishes.map((w, idx) => (
                  <div key={idx} className={styles.wishEntry}>
                    <div className={styles.wishHeader}>
                      <div className={styles.wishAvatar}>
                        <span>{w.name.charAt(0).toUpperCase()}</span>
                      </div>
                      <div className={styles.wishIdentity}>
                        <strong className={styles.wishName}>
                          {w.name}
                        </strong>
                        <span className={styles.wishTime}>{w.createdAt}</span>
                      </div>
                    </div>
                    <p className={styles.wishMessage}>
                      {w.message}
                    </p>
                  </div>
                ))
              ) : (
                <div className={styles.wishesEmpty}>
                  <strong className={styles.wishesEmptyTitle}>Belum Ada Untaian Doa</strong>
                  <p className={styles.wishesEmptyText}>Jadilah yang pertama menitipkan doa dan ucapan restu bagi kedua mempelai.</p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* =========================================================================
           SECTION 9: KONFIRMASI KEHADIRAN & AKSES MASUK (RSVP & DIGITAL PASS)
           ========================================================================= */}
        {showRsvpAndQr && (
          <section id="sec-rsvp" className={styles.irviteSection}>
            <div className={styles.containerShell} style={{ maxWidth: '820px' }}>
              <div className={`${styles.revealItem} ${styles.isShown} ${styles.textCenter}`}>
                <span className={styles.sectionEyebrow}>Guest Attendance &amp; Check-in</span>
                <h2 className={styles.sectionHeading}>Konfirmasi Kehadiran &amp; QR Akses</h2>
                <p className={styles.sectionSubtitle}>
                  Kehadiran Bapak/Ibu/Saudara/i merupakan kehormatan istimewa bagi kami.
                  Mohon konfirmasikan kehadiran Anda dan simpan kode QR registrasi untuk pemindaian di lokasi acara.
                </p>
              </div>

              <div className={styles.rsvpGridContainer}>
                <div className={styles.rsvpSectionSlot}>
                  <RsvpForm
                    key={uniqueCode || 'preview-rsvp'}
                    uniqueCode={uniqueCode || 'simulasi-tamu'}
                    maxPax={data?.guest?.maxPax || 2}
                    initialRsvp={
                      data?.rsvp || {
                        canRespond: true,
                        response: 'PENDING',
                        pax: 1,
                      }
                    }
                    variant="royal-velvet"
                  />
                </div>
                {showCheckInQr && (
                  <div className={styles.rsvpSectionSlot}>
                    <QRDisplay
                      canonicalUrl={
                        canonicalUrl ||
                        (uniqueCode ? getCanonicalInvitationUrl(uniqueCode) : null) ||
                        'https://irvite.id/i/SIMULASI-TAMU'
                      }
                      guestName={guestName}
                      maxPax={data?.guest?.maxPax || 2}
                      tableNumber={data?.guest?.tableNumber}
                      eventTitle={data?.event?.title}
                      variant="royal-velvet"
                    />
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* =========================================================================
           SECTION 10: PENUTUP & SALAM HORMAT
           ========================================================================= */}
        <footer id="sec-closing" className={styles.irviteSection} style={{ paddingBottom: '128px', textAlign: 'center' }}>
          <div className={styles.containerShell} style={{ maxWidth: '580px' }}>
            <div className={styles.royalDomeFrame} style={{ width: '180px', height: '240px' }}>
              <div className={styles.royalDomeInner}>
                <img
                  src={media.heroPhotoUrl}
                  alt={`${content.partnerOneName} & ${content.partnerTwoName}`}
                />
              </div>
            </div>

            <p className={styles.closingMessage}>
              {content.closingMessage}
            </p>

            <span className={styles.sectionEyebrow}>Kami Yang Berbahagia</span>
            <h2 className={styles.closingNames}>
              {content.partnerOneName} &amp; {content.partnerTwoName}
            </h2>
            <p className={styles.closingFamily}>
              Beserta Keluarga Besar Kedua Mempelai
            </p>
          </div>
        </footer>
      </main>

      {/* =========================================================================
           FLOATING BOTTOM NAVIGATION BAR
           ========================================================================= */}
      <nav
        id="floating-bottom-nav"
        aria-label="Navigasi Menu Undangan"
        className={`${styles.floatingBottomNav} ${!isOpen ? styles.bottomNavHidden : styles.bottomNavShown}`}
      >
        <div className={styles.bottomNavGrid}>
          <button
            type="button"
            className={`${styles.bottomNavBtn} ${activeNav === 'sec-cover' ? styles.isActive : ''}`}
            onClick={() => scrollToSection('sec-cover')}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={styles.bottomNavIcon}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l9-9 9 9M5 10v10a1 1 0 001 1h12a1 1 0 001-1V10" />
            </svg>
            <span>Cover</span>
          </button>

          <button
            type="button"
            className={`${styles.bottomNavBtn} ${activeNav === 'sec-couple' ? styles.isActive : ''}`}
            onClick={() => scrollToSection('sec-couple')}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={styles.bottomNavIcon}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
            <span>Mempelai</span>
          </button>

          <button
            type="button"
            className={`${styles.bottomNavBtn} ${activeNav === 'sec-event' ? styles.isActive : ''}`}
            onClick={() => scrollToSection('sec-event')}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={styles.bottomNavIcon}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <span>Acara</span>
          </button>

          {media.galleryPhotos.length > 0 && (
            <button
              type="button"
              className={`${styles.bottomNavBtn} ${activeNav === 'sec-gallery' ? styles.isActive : ''}`}
              onClick={() => scrollToSection('sec-gallery')}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={styles.bottomNavIcon}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span>Galeri</span>
            </button>
          )}

          <button
            type="button"
            className={`${styles.bottomNavBtn} ${activeNav === 'sec-wishes' ? styles.isActive : ''}`}
            onClick={() => scrollToSection('sec-wishes')}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={styles.bottomNavIcon}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
            </svg>
            <span>Doa Restu</span>
          </button>

          {showRsvpAndQr && (
            <button
              type="button"
              className={`${styles.bottomNavBtn} ${activeNav === 'sec-rsvp' ? styles.isActive : ''}`}
              onClick={() => scrollToSection('sec-rsvp')}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={styles.bottomNavIcon}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>RSVP</span>
            </button>
          )}
        </div>
      </nav>

      {/* Lightbox Modal */}
      {lightboxData && (
        <div
          className={styles.lightboxOverlay}
          onClick={() => setLightboxData(null)}
        >
          <div
            className={styles.lightboxDialog}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxData.src}
              alt={lightboxData.caption}
              className={styles.lightboxPhoto}
            />
            <div className={styles.lightboxBar}>
              <span className={styles.lightboxCaption}>
                {lightboxData.caption}
              </span>
              <button
                type="button"
                className={styles.lightboxClose}
                onClick={() => setLightboxData(null)}
              >
                Tutup ✕
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default RoyalVelvetRenderer;

