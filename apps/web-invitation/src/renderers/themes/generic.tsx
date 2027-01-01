'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import type { PublicInvitationResponse } from '../../types/public-invitation';
import {
  normalizeConfig,
  popupBlockIds,
  type CoverTransitionId,
  type MusicMode,
  type NormalizedAnimatedLayerConfig,
  type NormalizedBlockElement,
  type NormalizedCanvasElement,
  type NormalizedInteraction,
  type NormalizedWidgetStyle,
} from '../../utils/config-normalizer';
import { InteractiveLayerBox } from './InteractiveLayerBox';
import { InteractiveCanvasElementBox } from './InteractiveCanvasElementBox';
import { FONT_MAP, collectConfigDynamicFontKeys } from '../fonts';
import { buildDynamicFontCss, loadGoogleFontsInDocument } from 'studio/utils/studio-fonts';
import {
  resolveEffectiveMode,
  shouldRenderGuestPersonalization,
  shouldRenderRsvp,
  shouldRenderGuestQr,
  shouldRenderRsvpAndQr,
  shouldRenderCheckInQr,
  resolveCoverGuestName,
  shouldRenderGiftSection,
} from '../mode-gating';
import { useEffectiveDisplayGuest } from '../use-effective-guest';
import MediaGallery from '../../components/media-gallery';
import { RsvpForm, type RsvpVariant } from '../../components/rsvp-form';
import QRDisplay from '../../components/QRDisplay';
import { QrisGiftCard } from '../../components/qris';
import { WishesSection } from '../../components/wishes/WishesSection';
import { cleanInvitationEventTitle } from '../adapter-utils';
import { resolveTemplateAssetSrc } from '../blocks/template-asset-src';
import { eventDatePart, formatCeremonyTime, parseTargetEpoch } from '../datetime-formatter';
import { MULTILINE_BINDINGS, contentBindings, resolveBindingText as resolveBoundText } from '../blocks/bindings';
import { readSchedule, readStory } from '../blocks/event-lists';
import { EMPTY_DATA_LABEL, EmptyWidget, ScheduleList, StoryList, type ListColors } from '../blocks/EventLists';
import {
  BlocksRenderer,
  type ElementTransformEntry,
  type ElementTransformPatch,
  type SelectLayerOptions,
} from '../blocks/BlocksRenderer';
import { InteractiveBlockElementBox } from '../blocks/InteractiveBlockElementBox';
import { resolvePhotoFrameSrc } from '../blocks/photo-frame';
import { ornamentLibraryItem, ornamentMaskStyle } from '../blocks/ornament-library';
import { PhotoFrame } from '../blocks/PhotoFrame';
import { scrollToBlockForAction } from '../blocks/button-actions';
import { Gallery, type GalleryProps } from '../blocks/Gallery';
import { GalleryLightbox } from '../blocks/GalleryLightbox';
import {
  copyToClipboard,
  downloadTextFile,
  interactionEventDates,
  openPopupState,
  keepValidOpenPopup,
  openUrlInNewTab,
  prefersReducedMotion,
  runInteraction,
  scrollToBlock,
  toggleElementIds,
  type InteractionEventInfo,
  type OpenPopup,
} from '../blocks/interaction-handlers';
import { FOCUSABLE_SELECTOR, focusAfterToggle } from '../blocks/popup-sheet';
import { defaultGalleryMedia, galleryMediaPhotos, galleryPhotosFor, gallerySettings, heroPhotoOf } from '../blocks/gallery-model';
import { readGiftAccounts } from '../blocks/gift-accounts';
import { LazyVideo } from '../blocks/LazyVideo';
import { fontWeightCss, textStyleCss } from '../blocks/text-style';
import { resolveWidgetStyle, widgetStyleProps, type WidgetStyleContext } from '../blocks/widget-style';
import { MusicGlyph, MusicToggle } from '../blocks/MusicToggle';
import { hasShownMusicToggle, resolveNavMenu } from '../blocks/nav-model';
import { needsEarlyAudio, runMusicMode, shouldAutoplayMusic, useBackgroundMusic, type BackgroundMusic } from '../blocks/use-background-music';
import {
  INITIAL_VIDEO_SOUND,
  lazyVideoKey,
  pauseSoundingCoverVideos,
  videoBoxStyle,
  videoSoundReducer,
  type VideoSoundEvent,
} from '../blocks/video-model';
import './generic-theme.css';
import '../blocks/widget-style.css';

// ── Types ──────────────────────────────────────────────────────────────────────

interface RsvpSectionProps {
  uniqueCode: string;
  isPreview: boolean;
  maxPax: number;
  initialRsvp: PublicInvitationResponse['rsvp'];
  variant?: RsvpVariant;
}

interface GiftEntry {
  type: 'bank' | 'qris';
  bankName: string;
  accountNumber: string;
  accountName: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

/** The day at the event, so a time before 07:00 does not show the UTC day before it. */
function formatEventDate(
  eventDate: string,
  timeZone: string | null,
  options: Intl.DateTimeFormatOptions = { weekday: 'long' },
): string {
  return new Date(eventDatePart(eventDate, timeZone) || eventDate).toLocaleDateString('id-ID', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...options,
  });
}

// ── Preview-safe RSVP ──────────────────────────────────────────────────────────

export function RsvpSection({ uniqueCode, isPreview, maxPax, initialRsvp, variant = 'light' }: RsvpSectionProps) {
  if (isPreview) {
    return (
      <div className="gt-rsvp gt-rsvp--preview" aria-label="RSVP preview placeholder">
        <div className="gt-rsvp__heading">Konfirmasi Kehadiran</div>
        <div className="gt-rsvp__preview-note">RSVP form will appear here for guests.</div>
        <div className="gt-rsvp__buttons">
          <div className="gt-rsvp__btn gt-rsvp__btn--yes">Ya, saya hadir</div>
          <div className="gt-rsvp__btn gt-rsvp__btn--no">Maaf, tidak bisa</div>
        </div>
        <div className="gt-rsvp__submit">Simpan RSVP</div>
      </div>
    );
  }
  return <RsvpForm uniqueCode={uniqueCode} maxPax={maxPax} initialRsvp={initialRsvp} variant={variant} />;
}

// ── QR Placeholder ─────────────────────────────────────────────────────────────

export function QrPlaceholder() {
  return (
    <div className="gt-qr-placeholder" aria-label="Guest QR placeholder">
      <div className="gt-qr-placeholder__box" aria-hidden="true">
        <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect x="8" y="8" width="34" height="34" rx="4" stroke="currentColor" strokeWidth="4" fill="none" />
          <rect x="18" y="18" width="14" height="14" fill="currentColor" />
          <rect x="58" y="8" width="34" height="34" rx="4" stroke="currentColor" strokeWidth="4" fill="none" />
          <rect x="68" y="18" width="14" height="14" fill="currentColor" />
          <rect x="8" y="58" width="34" height="34" rx="4" stroke="currentColor" strokeWidth="4" fill="none" />
          <rect x="18" y="68" width="14" height="14" fill="currentColor" />
          <rect x="58" y="58" width="10" height="10" fill="currentColor" />
          <rect x="74" y="58" width="10" height="10" fill="currentColor" />
          <rect x="58" y="74" width="10" height="10" fill="currentColor" />
          <rect x="74" y="74" width="10" height="10" fill="currentColor" />
        </svg>
      </div>
      <p className="gt-qr-placeholder__label">Guest QR Code</p>
      <p className="gt-qr-placeholder__sub">Your unique QR will appear here</p>
    </div>
  );
}

// ── Layout Gallery (with fullscreen viewer) ────────────────────────────────────

/** One gallery and its own fullscreen viewer state. Never opens while the studio is editing. */
function LayoutGallery(props: Omit<GalleryProps, 'onOpenPhoto'>) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const canOpen = !props.editing && !props.isPlaceholder;
  // Forget a photo opened before the gate closed, so the viewer can't reappear on its own.
  if (!canOpen && openIndex !== null) setOpenIndex(null);
  return (
    <>
      <Gallery {...props} onOpenPhoto={setOpenIndex} />
      {openIndex !== null && canOpen && (
        <GalleryLightbox photos={props.photos} startIndex={openIndex} onClose={() => setOpenIndex(null)} />
      )}
    </>
  );
}

// ── Gallery Placeholder ────────────────────────────────────────────────────────

function GalleryPlaceholder() {
  return (
    <div className="gt-gallery-placeholder" aria-label="Gallery placeholder">
      {[0, 1, 2].map((i) => (
        <div key={i} className="gt-gallery-placeholder__cell" aria-hidden="true">
          <svg viewBox="0 0 80 60" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="80" height="60" rx="6" fill="currentColor" opacity="0.06" />
            <circle cx="30" cy="24" r="8" fill="currentColor" opacity="0.15" />
            <path d="M4 52 L24 30 L40 46 L56 34 L76 52 Z" fill="currentColor" opacity="0.12" />
          </svg>
        </div>
      ))}
    </div>
  );
}

// ── Countdown ──────────────────────────────────────────────────────────────────

function CountdownPlaceholder({ eventDate }: { eventDate: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const date = new Date(eventDate);
  const diffMs = Math.max(0, date.getTime() - (now ?? Date.now()));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffHours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  return (
    // The browser may hydrate in a later minute than the server rendered: keep the server's numbers
    // for that first paint, then draw the boxes anew (the key) with the clock of the browser.
    <div key={now === null ? 'server' : 'live'} className="gt-countdown" aria-label="Countdown">
      <div className="gt-countdown__box">
        <span className="gt-countdown__value" suppressHydrationWarning>{diffDays}</span>
        <span className="gt-countdown__label">Hari</span>
      </div>
      <div className="gt-countdown__box">
        <span className="gt-countdown__value" suppressHydrationWarning>{diffHours}</span>
        <span className="gt-countdown__label">Jam</span>
      </div>
      <div className="gt-countdown__box">
        <span className="gt-countdown__value" suppressHydrationWarning>{diffMins}</span>
        <span className="gt-countdown__label">Menit</span>
      </div>
    </div>
  );
}

// ── Ornament ───────────────────────────────────────────────────────────────────

function Ornament({ color }: { color: string }) {
  return (
    <div className="gt-ornament" aria-hidden="true">
      <svg viewBox="0 0 120 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <line x1="0" y1="8" x2="44" y2="8" stroke={color} strokeWidth="0.8" strokeOpacity="0.3" />
        <path d="M52 8 C54 4, 58 4, 60 8 C62 12, 66 12, 68 8" stroke={color} strokeWidth="1.2" strokeOpacity="0.5" fill="none" />
        <circle cx="60" cy="8" r="2.5" fill={color} fillOpacity="0.4" />
        <line x1="76" y1="8" x2="120" y2="8" stroke={color} strokeWidth="0.8" strokeOpacity="0.3" />
      </svg>
    </div>
  );
}

// ── Closing Section ────────────────────────────────────────────────────────────

function ClosingSection({
  primaryColor,
  closingText,
  signatureText,
}: {
  primaryColor: string;
  closingText?: string;
  signatureText?: string;
}) {
  return (
    <footer className="gt-closing" id="closing">
      <Ornament color={primaryColor} />
      <p className="gt-closing__text">
        {closingText || 'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir dan memberikan doa restu.'}
      </p>
      <p className="gt-closing__signature">
        {signatureText || 'Kami yang berbahagia • IRVITE'}
      </p>
    </footer>
  );
}

// ── Scroll Reveal Wrapper ──────────────────────────────────────────────────────

function Reveal({ children, index }: { children: React.ReactNode; index: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      el.style.opacity = '1';
      el.style.transform = 'none';
      return;
    }

    el.style.opacity = '0';
    el.style.transform = 'translateY(32px)';
    el.style.transition = `opacity 0.6s cubic-bezier(0.22,1,0.36,1) ${index * 0.07}s, transform 0.6s cubic-bezier(0.22,1,0.36,1) ${index * 0.07}s`;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.style.opacity = '1';
            el.style.transform = 'translateY(0)';
            observer.disconnect();
          }
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -40px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [index]);

  return (
    <div ref={ref} className="gt-reveal">
      {children}
    </div>
  );
}

// ── Toast ──────────────────────────────────────────────────────────────────────

export interface ToastProps {
  message: string;
  visible: boolean;
  /** `error` drops the success checkmark (e.g. "Tidak dapat menyalin"). */
  tone?: 'success' | 'error';
  /** Keep the `role="status"` live region mounted while hidden, so screen readers catch each message. */
  persistent?: boolean;
}

export function Toast({ message, visible, tone = 'success', persistent = false }: ToastProps) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [isExiting, setIsExiting] = useState(false);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      setIsExiting(true);
    }
  }

  useEffect(() => {
    if (isExiting) {
      const t = setTimeout(() => setIsExiting(false), 300);
      return () => clearTimeout(t);
    }
  }, [isExiting]);

  const shown = visible || isExiting;
  if (!shown && !persistent) return null;

  const toast = shown ? (
    <div
      className={`gt-toast${tone === 'error' ? ' gt-toast--error' : ''}${isExiting ? ' gt-toast--out' : ''}`}
      {...(persistent ? {} : { role: 'status', 'aria-live': 'polite' as const })}
    >
      <svg className="gt-toast__icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
        {tone === 'error' ? (
          <path d="M8 4.5v4.5M8 11.25v.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        ) : (
          <path d="M5 8l2 2 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
      {message}
    </div>
  ) : null;

  if (!persistent) return toast;
  return (
    <div className="gt-toast-live" role="status" aria-live="polite">
      {toast}
    </div>
  );
}

// ── Copy Gift Card Button ──────────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [text]);

  return (
    <button
      className={`gt-gift__copy-btn${copied ? ' gt-gift__copy-btn--copied' : ''}`}
      onClick={handleCopy}
      aria-label={copied ? 'Disalin!' : 'Salin nomor rekening'}
      type="button"
    >
      {copied ? (
        <>
          <svg viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M2 7l3.5 3.5L12 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Disalin!
        </>
      ) : (
        <>
          <svg viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="4" y="4" width="8" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
            <path d="M10 4V3C10 2.448 9.552 2 9 2H3C2.448 2 2 2.448 2 3v8c0 .552.448 1 1 1h1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          Salin
        </>
      )}
    </button>
  );
}

// ── Digital Gift / Amplop Digital ─────────────────────────────────────────────

interface CustomBankItem {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

function GiftSection({
  primaryColor,
  headingFontClass,
  accounts = [],
  qrisUrl,
  coupleName,
}: {
  primaryColor: string;
  headingFontClass: string;
  accounts?: CustomBankItem[];
  qrisUrl?: string | null;
  coupleName?: string;
}) {
  return (
    <section id="gift" className="gt-gift-wrapper">
      <h2 className={`gt-section-title ${headingFontClass}`} style={{ color: primaryColor }}>
        Amplop Digital
      </h2>
      <p className="gt-gift__description">
        Bagi Bapak/Ibu/Saudara/i yang ingin memberikan tanda kasih, berikut informasi nomor rekening dan QRIS kami.
        Doa dan kehadiran Anda merupakan kado terindah bagi kami.
      </p>
      <div className="gt-gift__cards">
        {accounts.map((gift, i) => (
          <div key={i} className="gt-gift__card" role="region" aria-label={`Rekening ${gift.bankName}`}>
            <div className="gt-gift__card-header">
              <div className="gt-gift__card-logo gt-gift__card-logo--bank" aria-hidden="true">
                {(gift.bankName || 'BANK').slice(0, 4).toUpperCase()}
              </div>
              <span className="gt-gift__card-bank-name">{gift.bankName}</span>
              <span className="gt-gift__card-type-badge">Transfer</span>
            </div>
            <div className="gt-gift__card-body">
              <div className="gt-gift__card-info">
                <div className="gt-gift__card-label">Nomor Rekening</div>
                <div className="gt-gift__card-number">{gift.accountNumber}</div>
                <div className="gt-gift__card-name">a.n. {gift.accountName}</div>
              </div>
              <CopyButton text={gift.accountNumber} />
            </div>
          </div>
        ))}
      </div>
      {qrisUrl && (
        <div style={{ marginTop: '1.5rem', width: '100%', maxWidth: '380px' }}>
          <QrisGiftCard
            qrisUrl={qrisUrl}
            coupleName={coupleName}
            theme="royal-velvet"
          />
        </div>
      )}
    </section>
  );
}

// ── Cover Screen / Amplop ──────────────────────────────────────────────────────

function CoverScreen({
  title,
  eventDate,
  timeZone,
  guestName,
  onOpen,
  bgSrc,
  bgIsVideo,
  overlayTone = 'dark',
  overlayOpacity = 0.35,
  coverStyle = 'full',
  coverTransition = 'slide-up',
  primaryColor,
  backgroundColor,
  textColor,
  headingFontClass,
  coverLayers = [],
  coverCanvasElements = [],
  resolveAsset,
  isPreview = false,
  selectedLayerId = null,
  onSelectLayer,
  onTransformLayer,
  renderCanvasNode,
}: {
  title: string;
  eventDate: string;
  timeZone: string | null;
  guestName?: string;
  onOpen: () => void;
  bgSrc?: string;
  bgIsVideo?: boolean;
  overlayTone?: 'dark' | 'light';
  overlayOpacity?: number;
  coverStyle?: 'full' | 'arch' | 'card';
  coverTransition?: CoverTransitionId;
  primaryColor?: string;
  backgroundColor?: string;
  textColor?: string;
  headingFontClass?: string;
  coverLayers?: Array<NormalizedAnimatedLayerConfig & { src?: string }>;
  coverCanvasElements?: NormalizedCanvasElement[];
  resolveAsset?: (src?: string) => string | undefined;
  isPreview?: boolean;
  selectedLayerId?: string | null;
  onSelectLayer?: (layerId: string) => void;
  onTransformLayer?: (layerId: string, patch: { x?: number; y?: number; width?: number }) => void;
  renderCanvasNode?: (el: NormalizedCanvasElement, onOpenCover: () => void) => React.ReactNode;
}) {
  const [exiting, setExiting] = useState(false);
  const formattedDate = formatEventDate(eventDate, timeZone, {});

  const handleOpen = () => {
    setExiting(true);
    setTimeout(onOpen, 680);
  };

  const scrimRgba =
    overlayTone === 'light'
      ? `rgba(255, 255, 255, ${overlayOpacity})`
      : `rgba(10, 15, 22, ${overlayOpacity})`;

  return (
    <div
      className={`gt-cover gt-cover--style-${coverStyle} gt-cover--tx-${coverTransition}${exiting ? ' gt-cover--exiting' : ''}`}
      style={{
        backgroundColor: backgroundColor || undefined,
        color: bgSrc ? '#ffffff' : textColor || undefined,
      }}
      role="dialog"
      aria-label="Undangan Digital"
      aria-modal="true"
    >
      {bgSrc && bgIsVideo ? (
        <video
          className="gt-cover__bg-video"
          src={bgSrc}
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
        />
      ) : bgSrc ? (
        <div
          className="gt-cover__bg-image"
          style={{ backgroundImage: `url(${bgSrc})` }}
          aria-hidden="true"
        />
      ) : (
        <div className="gt-cover__bg-pattern" aria-hidden="true" />
      )}

      {bgSrc && (
        <div
          className="gt-cover__scrim"
          style={{ background: scrimRgba }}
          aria-hidden="true"
        />
      )}

      {coverLayers
        .filter((l) => !l.hidden && l.src)
        .map((layer) => {
          const src = resolveAsset ? resolveAsset(layer.src) : layer.src;
          if (!src) return null;
          return (
            <InteractiveLayerBox
              key={layer.id}
              layer={layer}
              src={src}
              isPreview={isPreview}
              isSelected={Boolean(isPreview && selectedLayerId === layer.id)}
              onSelect={onSelectLayer}
              onTransform={onTransformLayer}
            />
          );
        })}

      {coverCanvasElements.length > 0 && renderCanvasNode ? (
        <div className="gt-cover__freeform-stage">
          {coverCanvasElements
            .filter((el) => !el.hidden)
            .map((el) => (
              <InteractiveCanvasElementBox
                key={el.id}
                element={el}
                isPreview={isPreview}
                isSelected={Boolean(isPreview && selectedLayerId === el.id)}
                onSelect={onSelectLayer}
                onTransform={onTransformLayer}
              >
                {renderCanvasNode(el, handleOpen)}
              </InteractiveCanvasElementBox>
            ))}
        </div>
      ) : (
        <div className="gt-cover__content">
          <p className="gt-cover__eyebrow">Undangan Pernikahan</p>

          <div className={`gt-cover__names ${headingFontClass || ''}`} aria-label={`Pasangan: ${title}`}>
            <em>{title}</em>
          </div>

          <div className="gt-cover__divider" aria-hidden="true">
            <span className="gt-cover__divider-icon">✦</span>
          </div>

          <p className="gt-cover__date">{formattedDate}</p>

          <button
            id="gt-open-invitation-btn"
            className="gt-cover__cta"
            style={primaryColor ? { backgroundColor: primaryColor, color: '#ffffff' } : undefined}
            onClick={handleOpen}
            type="button"
            aria-label="Buka undangan"
          >
            <span className="gt-cover__cta-ring" aria-hidden="true" />
            <svg className="gt-cover__cta-icon" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M2 9l6-6v3.5C10 6.5 16 7 16 13c-2-3-6-3.5-8-3.5V13L2 9z" fill="currentColor" />
            </svg>
            Buka Undangan
          </button>

          {guestName && (
            <p className="gt-cover__guest-hint">Kepada Yth. {guestName}</p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Floating Music FAB ─────────────────────────────────────────────────────────

/** Lets a `tap` video with sound pause the background music and resume it afterwards. */
interface MusicControl {
  isPlaying(): boolean;
  pause(): void;
  resume(): void;
}

/** The background music element. One per page: in `MusicFab`, or earlier in the tree (`needsEarlyAudio`). */
function MusicAudio({ src, attach }: { src: string; attach: BackgroundMusic['audioRef'] }) {
  return <audio ref={attach} src={src} loop preload="none" aria-hidden="true" />;
}

function MusicFab({
  audioSrc,
  music,
  renderAudio = true,
  onUserToggle,
}: {
  audioSrc?: string;
  music: BackgroundMusic;
  /** False when the page already holds the `<audio>` (see `needsEarlyAudio`). */
  renderAudio?: boolean;
  /** The user pressed the button: their choice wins over a resume after a video. */
  onUserToggle?: () => void;
}) {
  const { playing, toggle: toggleMusic } = music;
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    setTimeout(() => setToastVisible(false), 2200);
  }, []);

  const toggle = useCallback(() => {
    onUserToggle?.();
    void toggleMusic().then((result) => {
      if (result === 'paused') showToast('Musik dijeda');
      else if (result === 'playing') showToast('Memutar musik...');
      else if (result === 'failed') showToast('Tidak dapat memutar musik');
    });
  }, [toggleMusic, showToast, onUserToggle]);

  if (!audioSrc) return null;

  return (
    <>
      {renderAudio && <MusicAudio src={audioSrc} attach={music.audioRef} />}
      <Toast message={toastMsg} visible={toastVisible} />
      <button
        id="gt-music-fab"
        className={`gt-fab${playing ? ' gt-fab--playing' : ''}`}
        onClick={toggle}
        type="button"
        aria-label={playing ? 'Jeda musik' : 'Putar musik'}
        title={playing ? 'Jeda musik' : 'Putar musik'}
      >
        <MusicGlyph playing={playing} className="gt-fab__icon" />
      </button>
    </>
  );
}

// ── Arch Hero Decoration ───────────────────────────────────────────────────────

function HeroArch({ heroImageSrc, primaryColor }: { heroImageSrc?: string; primaryColor: string }) {
  return (
    <div className="gt-hero__arch" aria-hidden="true">
      {heroImageSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={heroImageSrc} alt="" />
      ) : (
        <svg className="gt-hero__arch-icon" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M32 8C32 8 14 20 14 36C14 45.941 22.059 54 32 54C41.941 54 50 45.941 50 36C50 20 32 8 32 8Z"
            fill={primaryColor}
            fillOpacity="0.6"
          />
          <path
            d="M24 30C24 30 26 36 32 38C38 40 40 34 40 34"
            stroke="white"
            strokeWidth="1.5"
            strokeLinecap="round"
            fill="none"
            opacity="0.6"
          />
        </svg>
      )}
    </div>
  );
}

// ── Main GenericTheme ──────────────────────────────────────────────────────────

export default function GenericTheme({
  data,
  uniqueCode = '',
  canonicalUrl,
  isPreview = false,
  realData = false,
  previewFocus,
  mode,
  selectedLayerId = null,
  selectedLayerIds,
  layoutLocked = false,
  scrollToSectionId = null,
  onSelectLayer,
  onMultiSelect,
  onTransformLayer,
  selectedBlockId = null,
  scrollToBlockId = null,
  scenePoint = null,
  onSelectBlock,
  onTransformElement,
  onTransformElements,
  interactionsLive = false,
  onMaterializeDefaultOpener,
}: {
  data: Partial<PublicInvitationResponse> & {
    event: PublicInvitationResponse['event'];
    template?: PublicInvitationResponse['template'];
    media?: PublicInvitationResponse['media'];
    mediaBySlot?: Record<string, import('../../types/public-invitation').PublicMediaDescriptor[]>;
    guest?: PublicInvitationResponse['guest'] | null;
    invitation?: PublicInvitationResponse['invitation'] | null;
    rsvp?: PublicInvitationResponse['rsvp'] | null;
  };
  uniqueCode?: string;
  canonicalUrl?: string | null;
  isPreview?: boolean;
  /** Preview of one event's design: `data` is that event, so nothing falls back to sample content. */
  realData?: boolean;
  previewFocus?: 'cover' | 'page';
  mode?: 'PUBLIC' | 'PERSONAL' | 'PERSONALIZED';
  selectedLayerId?: string | null;
  selectedLayerIds?: string[];
  layoutLocked?: boolean;
  scrollToSectionId?: string | null;
  onSelectLayer?: (layerId: string, opts?: SelectLayerOptions) => void;
  onMultiSelect?: (blockId: string, elementIds: string[]) => void;
  onTransformLayer?: (layerId: string, patch: { x?: number; y?: number; width?: number }) => void;
  selectedBlockId?: string | null;
  scrollToBlockId?: string | null;
  /** Studio edit mode: where the timeline of a Panggung 3D block stands. */
  scenePoint?: { blockId: string; at: number } | null;
  onSelectBlock?: (blockId: string) => void;
  onTransformElement?: (blockId: string, elementId: string, patch: ElementTransformPatch) => void;
  onTransformElements?: (blockId: string, transforms: ElementTransformEntry[]) => void;
  /** Studio "Coba" mode, or a preview without the studio: interactions run, nothing is selectable or draggable. */
  interactionsLive?: boolean;
  /** Studio edit mode: converts the fallback cover opener into a real editable button element. */
  onMaterializeDefaultOpener?: () => void;
}) {
  const { event, guest, invitation, template, media, mediaBySlot, rsvp } = data;
  const effectiveMode = resolveEffectiveMode(mode === 'PERSONALIZED' ? 'PERSONAL' : mode);
  const effectiveDisplayGuest = useEffectiveDisplayGuest(mode, guest);
  const config = normalizeConfig(template?.config || null);
  const [isOpened, setIsOpened] = useState(
    previewFocus === 'cover' ? false : previewFocus === 'page' ? true : isPreview,
  );
  const cobaMode = isPreview && interactionsLive;
  // "Buka undangan" tried in Coba opens the cover for real; leaving Coba restores the studio view.
  const [cobaOpened, setCobaOpened] = useState(false);
  if (!cobaMode && cobaOpened) setCobaOpened(false);
  const effectiveIsOpened = cobaOpened
    ? true
    : isPreview
    ? scrollToSectionId
      ? scrollToSectionId !== 'cover'
      : previewFocus
        ? previewFocus === 'page'
        : isOpened
    : isOpened;

  useEffect(() => {
    if (!scrollToSectionId || scrollToSectionId === 'cover') return;
    const timer = setTimeout(() => {
      const target = document.querySelector(`[data-section-id="${scrollToSectionId}"]`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => clearTimeout(timer);
  }, [scrollToSectionId]);

  const resolveMediaSrc = (src?: string) => {
    if (!src) return undefined;
    if (
      src.startsWith('blob:') ||
      src.startsWith('data:') ||
      src.startsWith('http://') ||
      src.startsWith('https://') ||
      src.startsWith('/templates/') ||
      src.startsWith('/api/client/') ||
      src.startsWith('/api-proxy')
    ) {
      return src;
    }
    return `/api-proxy${src}`;
  };

  const rawContent = (event.content || {}) as Record<string, unknown>;
  const eventTimeZone = typeof rawContent.timeZone === 'string' ? rawContent.timeZone : null;
  const customGiftAccounts = readGiftAccounts(rawContent.giftAccounts);
  const qrisDescSlot = mediaBySlot?.qris?.[0] || media?.find((m) => m.slot === 'qris');
  const qrisGiftUrl = resolveMediaSrc(qrisDescSlot?.src);
  const partnerOneName = typeof rawContent.partnerOneName === 'string' ? rawContent.partnerOneName.trim() : '';
  const partnerTwoName = typeof rawContent.partnerTwoName === 'string' ? rawContent.partnerTwoName.trim() : '';
  const cleanedEventTitle = cleanInvitationEventTitle(event.title, event.title);
  const sampleData = isPreview && !realData ? config.sampleData : undefined;
  const displayCoupleTitle =
    partnerOneName && partnerTwoName
      ? `${partnerOneName} & ${partnerTwoName}`
      : sampleData?.partnerOneName && sampleData?.partnerTwoName
        ? `${sampleData.partnerOneName} & ${sampleData.partnerTwoName}`
        : cleanedEventTitle;
  const customIntro =
    (typeof rawContent.intro === 'string' && rawContent.intro.trim()) ||
    (typeof rawContent.openingText === 'string' && rawContent.openingText.trim()) ||
    sampleData?.introText ||
    event.description ||
    '';
  const customClosingText =
    (typeof rawContent.closingMessage === 'string' && rawContent.closingMessage.trim()) ||
    (typeof rawContent.closing === 'string' && rawContent.closing.trim()) ||
    sampleData?.closingText ||
    undefined;

  const dateString = sampleData?.eventDateLabel?.trim() || formatEventDate(event.eventDate, eventTimeZone);

  const headingFontClass = FONT_MAP[config.typography.headingFont] || '';
  const bodyFontClass = FONT_MAP[config.typography.bodyFont] || '';
  const dynamicFontKeys = collectConfigDynamicFontKeys(config);
  const dynamicFontKeySig = dynamicFontKeys.join(',');
  const dynamicFontCss = dynamicFontKeys.length > 0 ? buildDynamicFontCss(dynamicFontKeys) : '';

  useEffect(() => {
    if (!dynamicFontKeySig) return;
    loadGoogleFontsInDocument(dynamicFontKeySig.split(','));
  }, [dynamicFontKeySig]);

  const { primaryColor, secondaryColor, backgroundColor, textColor } = config.theme;

  const isDarkColor = (color?: string) => {
    if (!color) return false;
    const clean = color.replace('#', '');
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16);
      const g = parseInt(clean[1] + clean[1], 16);
      const b = parseInt(clean[2] + clean[2], 16);
      return 0.299 * r + 0.587 * g + 0.114 * b < 140;
    }
    if (clean.length === 6) {
      const r = parseInt(clean.substring(0, 2), 16);
      const g = parseInt(clean.substring(2, 4), 16);
      const b = parseInt(clean.substring(4, 6), 16);
      return 0.299 * r + 0.587 * g + 0.114 * b < 140;
    }
    return false;
  };
  const themeVariant: RsvpVariant = isDarkColor(backgroundColor) ? 'dark' : 'light';
  /** Where a styled widget sits; lets widgetStyleProps complete a lone text or background colour (Fase E2). */
  const widgetStyleContext: WidgetStyleContext = { dark: themeVariant === 'dark', pageBackground: backgroundColor };
  /** The widget style as rendered: revision 2 only, with the missing half of a text/background pair filled in. */
  const resolvedWidgetStyle = (el: NormalizedCanvasElement): NormalizedWidgetStyle | undefined =>
    config.renderRevision === 2 && el.widgetStyle ? resolveWidgetStyle(el.widgetStyle, widgetStyleContext) : undefined;
  /** Colour of headings and icons inside a styled card: the accent, else the card's text when the card has its own background. */
  const cardInk = (ws: NormalizedWidgetStyle | undefined, themeColor: string) =>
    ws?.accentColor ?? (ws?.backgroundColor !== undefined ? ws.textColor : undefined) ?? themeColor;

  // Extract audio and hero photo from media list / slots
  const audioMedia = media?.find((m) => m.type === 'AUDIO');
  const heroSlotPhoto = heroPhotoOf(media, mediaBySlot);
  const templateAssets = template?.assets ?? [];
  const templateBackground = templateAssets.find((asset) => asset.slot === 'background');
  const templateMusic = templateAssets.find((asset) => asset.slot === 'music');
  const musicSrc = resolveMediaSrc(audioMedia?.src) || resolveTemplateAssetSrc(templateMusic?.src) || '';
  const templateOrnaments = templateAssets.filter((asset) => asset.slot === 'ornament');
  const templateImages = templateAssets.filter((asset) => asset.slot === 'image');
  const resolveTemplateAsset = resolveTemplateAssetSrc;
  const resolveImageAsset = (order: number) =>
    resolveTemplateAsset(templateImages.find((asset) => asset.order === order)?.src);
  const resolveVideoAsset = (order: number) => {
    const asset = templateAssets.find((a) => a.slot === 'video' && a.order === order);
    const src = resolveTemplateAsset(asset?.src);
    return src ? { src, mimeType: asset?.mimeType } : undefined;
  };
  const resolveVideoPoster = (order: number) =>
    resolveTemplateAsset(templateAssets.find((a) => a.slot === 'videoPoster' && a.order === order)?.src);
  // The studio is editing when it can select layers: a `tap` video never plays then.
  // Coba mode is not editing: the canvas behaves like the published page.
  const editing = isPreview && Boolean(onSelectLayer) && !cobaMode;

  // Handle cover open — also unlocks audio via user gesture
  const handleOpen = useCallback(() => {
    setIsOpened(true);
    if (cobaMode) setCobaOpened(true);
  }, [cobaMode]);

  // Page-wide toast for element interactions (the music button keeps its own).
  const [pageToast, setPageToast] = useState<{ message: string; visible: boolean; tone: 'success' | 'error' }>({
    message: '',
    visible: false,
    tone: 'success',
  });
  const pageToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showPageToast = useCallback((message: string, tone: 'success' | 'error') => {
    if (pageToastTimer.current) clearTimeout(pageToastTimer.current);
    setPageToast({ message, visible: true, tone });
    pageToastTimer.current = setTimeout(() => setPageToast((t) => ({ ...t, visible: false })), 2200);
  }, []);
  useEffect(() => () => {
    if (pageToastTimer.current) clearTimeout(pageToastTimer.current);
  }, []);
  // Fase D2 (revision 2 blocks): popup sheet and start-hidden / toggled elements. The studio outside Coba
  // shows every element and no sheet, so leaving Coba resets both.
  const runtimeLive = !isPreview || cobaMode;
  const d2Blocks = config.renderRevision === 2 && config.layoutMode === 'blocks' ? config.blocks ?? [] : [];
  const [openPopup, setOpenPopup] = useState<OpenPopup | null>(null);
  // Ids flipped by `toggleElements`; hidden = startHidden XOR flipped, so studio edits to startHidden apply live.
  const [flippedIds, setFlippedIds] = useState<ReadonlySet<string>>(() => new Set());
  if (!runtimeLive && openPopup !== null) setOpenPopup(null);
  if (!runtimeLive && flippedIds.size > 0) setFlippedIds(new Set());
  // What had focus when a toggle ran and which ids it flipped; read once the hidden attributes are on.
  const pendingToggleFocus = useRef<{ focused: HTMLElement | null; ids: readonly string[] } | null>(null);
  useEffect(() => {
    const pending = pendingToggleFocus.current;
    pendingToggleFocus.current = null;
    if (!pending) return;
    const isHidden = (n: HTMLElement) => !n.isConnected || n.closest('[hidden]') !== null;
    const targets = pending.ids
      .map((id) => document.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(id)}"]`))
      .filter((n): n is HTMLElement => n !== null);
    const next = focusAfterToggle<HTMLElement>({
      focused: pending.focused,
      targets,
      isHidden,
      focusableIn: (n) =>
        n.matches(FOCUSABLE_SELECTOR)
          ? n
          : Array.from(n.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).find((f) => !isHidden(f)) ?? null,
      visibleAncestor: (n) => {
        let cur = n.parentElement;
        while (cur && isHidden(cur)) cur = cur.parentElement;
        return cur && cur !== document.body ? cur : null;
      },
    });
    if (!next) return;
    // A container (block, column) is not focusable by itself: make it programmatically focusable only.
    if (!next.matches(FOCUSABLE_SELECTOR) && !next.hasAttribute('tabindex')) next.setAttribute('tabindex', '-1');
    next.focus({ preventScroll: true });
  }, [flippedIds]);
  const hiddenElementIds = new Set<string>();
  const knownElementIds = new Set<string>();
  for (const b of d2Blocks) {
    for (const el of b.elements) {
      if (el.hidden) continue;
      knownElementIds.add(el.id);
      if (runtimeLive && Boolean(el.startHidden) !== flippedIds.has(el.id)) hiddenElementIds.add(el.id);
    }
  }
  const validPopupIds = popupBlockIds(d2Blocks);
  // A popup deleted, hidden or turned into another kind while open closes instead of lingering as stale state.
  // Guarded derived-state reset during render (React's "adjusting state when a prop changes"): it runs once, then the guard is false.
  if (openPopup !== null && keepValidOpenPopup(openPopup, validPopupIds) === null) setOpenPopup(null);

  // `zoomPhoto`: one photo in the shared fullscreen viewer.
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  if (isPreview && !cobaMode && zoomSrc !== null) setZoomSrc(null);

  // `tap` videos with sound pause the music; the last one to stop resumes it, only if a video
  // paused it and the user has not toggled the music since (see videoSoundReducer).
  const musicControlRef = useRef<MusicControl | null>(null);
  const music = useBackgroundMusic(musicSrc);
  const { play: playMusic, pause: pauseMusic, isPlaying: isMusicPlaying } = music;
  useEffect(() => {
    musicControlRef.current = { isPlaying: isMusicPlaying, pause: pauseMusic, resume: () => void playMusic() };
    return () => {
      musicControlRef.current = null;
    };
  }, [isMusicPlaying, pauseMusic, playMusic]);
  const videoSoundRef = useRef(INITIAL_VIDEO_SOUND);
  const dispatchVideoSound = useCallback((event: VideoSoundEvent) => {
    const out = videoSoundReducer(videoSoundRef.current, event);
    videoSoundRef.current = out.state;
    if (out.music === 'pause') musicControlRef.current?.pause();
    else if (out.music === 'resume') musicControlRef.current?.resume();
  }, []);
  const handleMusicUserToggle = useCallback(() => dispatchVideoSound({ type: 'musicToggledByUser' }), [dispatchVideoSound]);
  // The guest paused the music with a control on the cover: opening the invitation must not start it again.
  const userPausedMusicRef = useRef(false);
  // Leaving Coba stops the music, and a video that stops with it must not start it again.
  useEffect(() => {
    if (!cobaMode) return;
    return () => {
      handleMusicUserToggle();
      pauseMusic();
      userPausedMusicRef.current = false;
    };
  }, [cobaMode, handleMusicUserToggle, pauseMusic]);

  // Fase D3: autoplay is silent either way; a browser that refuses leaves the music paused.
  const autoplayOnOpen = Boolean(config.music?.autoplayOnOpen) && !editing;
  const handleOpenStart = useCallback(() => {
    // A cover video playing with sound hands over to the music: the two never overlap during the exit.
    if (typeof document !== 'undefined') pauseSoundingCoverVideos(document);
    if (shouldAutoplayMusic({ autoplayOnOpen, userPaused: userPausedMusicRef.current, alreadyPlaying: isMusicPlaying() })) {
      void playMusic();
    }
  }, [autoplayOnOpen, isMusicPlaying, playMusic]);
  const requestMusic = async (musicMode: MusicMode) => {
    if (!musicSrc) return;
    await runMusicMode(musicMode, music, { onUserChoice: handleMusicUserToggle, toast: showPageToast });
    userPausedMusicRef.current = !isMusicPlaying();
  };
  const earlyAudio = Boolean(musicSrc) && needsEarlyAudio(config);

  const resolvedQrUrl =
    canonicalUrl ||
    (uniqueCode
      ? `https://irvite.id/i/${uniqueCode}`
      : 'https://irvite.id/i/preview-tamu');

  const showUnifiedRsvpAndQr =
    shouldRenderRsvpAndQr(effectiveMode, uniqueCode, isPreview) &&
    ((shouldRenderRsvp(effectiveMode, !!guest, !!rsvp) && Boolean(guest && rsvp)) ||
      shouldRenderGuestQr(effectiveMode, isPreview) ||
      isPreview);
  const showCheckInQr = shouldRenderCheckInQr(
    effectiveMode,
    uniqueCode,
    isPreview,
    event?.qrCheckInEnabled ?? data.event?.qrCheckInEnabled,
  );

  const coverGuestName =
    resolveCoverGuestName(effectiveMode, guest?.name) || effectiveDisplayGuest?.name;

  const isBlocksLayout = config.layoutMode === 'blocks';
  const firstCeremony = (
    Array.isArray(rawContent.ceremonies) && rawContent.ceremonies[0] && typeof rawContent.ceremonies[0] === 'object'
      ? rawContent.ceremonies[0]
      : {}
  ) as Record<string, unknown>;
  const ceremonyText = (key: string) =>
    typeof firstCeremony[key] === 'string' ? (firstCeremony[key] as string).trim() : '';
  const bindingContext = {
    coupleTitle: displayCoupleTitle,
    partnerOneName: partnerOneName || sampleData?.partnerOneName || '',
    partnerTwoName: partnerTwoName || sampleData?.partnerTwoName || '',
    eventDate: dateString,
    eventTime: formatCeremonyTime(
      ceremonyText('startDateTime') || null,
      eventTimeZone,
    ),
    locationName: ceremonyText('venue') || sampleData?.locationLabel || '',
    locationAddress: ceremonyText('address') || event.locationDetails || '',
    guestName: coverGuestName,
    introText: customIntro,
    closingText: customClosingText,
    ...contentBindings(rawContent, eventTimeZone, event.eventDate),
  };
  const resolveBindingText = (el: NormalizedCanvasElement): string => resolveBoundText(el, bindingContext);

  const resolveFramePhoto = (el: NormalizedCanvasElement) =>
    resolvePhotoFrameSrc(el, {
      resolveImageAsset,
      resolveOrnament: (order) =>
        resolveTemplateAsset(templateOrnaments.find((o) => o.order === order)?.src),
      fallback: () => resolveMediaSrc(heroSlotPhoto?.src) || resolveTemplateAsset(templateBackground?.src),
    });

  const ceremonyStartEpoch = parseTargetEpoch(ceremonyText('startDateTime') || null, eventTimeZone);
  const ceremonyEndEpoch = parseTargetEpoch(ceremonyText('endDateTime') || null, eventTimeZone);
  const interactionEvent: InteractionEventInfo = {
    title: displayCoupleTitle,
    ...interactionEventDates(ceremonyStartEpoch, ceremonyEndEpoch, eventDatePart(event.eventDate, eventTimeZone) || event.eventDate),
    location: [bindingContext.locationName, bindingContext.locationAddress].filter(Boolean).join(', '),
  };

  const handleInteraction = (
    el: NormalizedBlockElement,
    interaction: NormalizedInteraction,
    ctx: { openCover: () => void; coverClosed: boolean; trigger: HTMLElement | null },
  ) => {
    // The studio canvas is inert unless Coba is on (BlocksRenderer also never triggers then).
    if (isPreview && !cobaMode) return;
    // Leaving the popup for the page (open the cover, jump to a section) closes it first.
    if (interaction.action === 'openInvitation' || interaction.action === 'jumpToBlock') setOpenPopup(null);
    void runInteraction(interaction, {
      openCover: ctx.openCover,
      openPopup: (id, trigger) => setOpenPopup((cur) => openPopupState(cur, id, trigger, validPopupIds)),
      toggleElements: (ids) => {
        const active = document.activeElement;
        pendingToggleFocus.current = { focused: active instanceof HTMLElement && active !== document.body ? active : ctx.trigger, ids };
        setFlippedIds((cur) => toggleElementIds(cur, ids, knownElementIds));
      },
      trigger: ctx.trigger,
      toast: showPageToast,
      zoomPhoto: () => {
        const src = el.kind === 'photoFrame' ? resolveFramePhoto(el) : undefined;
        if (src) setZoomSrc(src);
      },
      openUrl: openUrlInNewTab,
      jumpToBlock: (blockId) => {
        // From inside a popup: scroll once the sheet has closed and the page scroll lock is gone.
        const jump = () =>
          scrollToBlock(blockId, document, { reducedMotion: el.kind === 'navMenu' && prefersReducedMotion() });
        if (openPopup) window.setTimeout(jump, 0);
        else jump();
      },
      music: requestMusic,
      copyText: copyToClipboard,
      downloadFile: downloadTextFile,
      event: interactionEvent,
      coverClosed: ctx.coverClosed,
    });
  };

  const fontClassFor = (family: NormalizedCanvasElement['fontFamily'] | undefined) =>
    family === 'heading'
      ? headingFontClass
      : family === 'body'
        ? bodyFontClass
        : family && FONT_MAP[family]
          ? FONT_MAP[family]
          : bodyFontClass;

  const renderCanvasNode = (el: NormalizedCanvasElement, onOpenCover: () => void) => {
    const fontClass = fontClassFor(el.fontFamily);

    const textEffect = config.renderRevision === 2 && el.textEffect !== 'none' ? el.textEffect : undefined;

    switch (el.kind) {
      case 'text': {
        const content = resolveBindingText(el);
        // Data the couple has not filled in: nothing for guests, a note in the studio.
        const isEmptyData = el.bindingKey !== 'none' && !content.trim();
        if (isEmptyData && !editing) return null;
        return (
          <div
            className={fontClass}
            data-text-effect={textEffect}
            style={{
              ...(textEffect
                ? { ['--gt-te-color' as string]: el.color || textColor, ['--gt-te-bg' as string]: el.bgColor || undefined }
                : {}),
              fontSize: `${el.fontSizePx}px`,
              fontWeight: fontWeightCss(el.fontWeight, config.renderRevision === 2 ? 2 : 1) as React.CSSProperties['fontWeight'],
              fontStyle: el.fontStyle,
              textAlign: el.textAlign,
              color: el.color || textColor,
              lineHeight: 1.35,
              wordBreak: 'break-word',
              ...(MULTILINE_BINDINGS.has(el.bindingKey) ? { whiteSpace: 'pre-line' as const } : {}),
              ...textStyleCss(el, config.renderRevision === 2 ? 2 : 1),
            }}
          >
            {isEmptyData ? <span className="gt-empty-data">{EMPTY_DATA_LABEL}</span> : content}
          </div>
        );
      }

      case 'photoFrame': {
        const frameImgSrc = resolveFramePhoto(el);
        if (config.renderRevision === 2) {
          return <PhotoFrame src={frameImgSrc} element={el} primaryColor={el.color || primaryColor} />;
        }
        return (
          <HeroArch
            heroImageSrc={frameImgSrc}
            primaryColor={el.color || primaryColor}
          />
        );
      }

      case 'button': {
        const buttonFontClass = el.fontFamily !== 'body' && fontClass ? ` ${fontClass}` : '';
        return (
          <button
            type="button"
            className={`gt-cover__cta${buttonFontClass}`}
            style={{
              width: '100%',
              justifyContent: 'center',
              backgroundColor: el.bgColor || primaryColor,
              color: el.color || '#ffffff',
              fontSize: `${el.fontSizePx}px`,
            }}
            onClick={() => {
              // A revision 2 `interaction` is run by the BlocksRenderer wrapper, never twice.
              if (config.renderRevision === 2 && (el as { interaction?: NormalizedInteraction }).interaction) return;
              if (el.buttonAction === 'open-cover') onOpenCover();
              else if (
                !isPreview &&
                (el.buttonAction === 'scroll-rsvp' || el.buttonAction === 'scroll-map')
              ) {
                scrollToBlockForAction(config.blocks ?? [], el.buttonAction);
              }
            }}
          >
            {el.text || 'Buka Undangan'}
          </button>
        );
      }

      case 'divider':
        return <Ornament color={el.color || secondaryColor || primaryColor} />;

      case 'ornament': {
        if (el.libraryKey !== undefined) {
          // Built-in library ornament; an unknown key draws nothing (never the asset fallback).
          const item = ornamentLibraryItem(el.libraryKey);
          if (!item) return null;
          return (
            <div
              data-ornament-key={item.key}
              aria-hidden="true"
              style={{
                ...ornamentMaskStyle(item, el.color || secondaryColor || primaryColor),
                // A box with its own height: the mask fills it, `contain` keeps the ratio.
                ...(el.heightPx !== undefined ? { height: `${el.heightPx}px` } : {}),
              }}
            />
          );
        }
        const orn = templateOrnaments.find((o) => o.order === (el.assetOrder ?? 0));
        const src = resolveTemplateAsset(orn?.src);
        if (!src) return null;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            draggable={false}
            style={{ display: 'block', width: '100%', height: 'auto' }}
          />
        );
      }

      case 'shape': {
        const size = el.heightPx ?? el.width;
        return (
          <div
            style={{
              width: '100%',
              height: `${size}px`,
              backgroundColor: el.fillColor || primaryColor,
              borderRadius:
                el.shapeKind === 'circle' ? '50%' : el.shapeKind === 'arch' ? '9999px 9999px 0 0' : undefined,
            }}
          />
        );
      }

      case 'gradientOverlay': {
        const g = el.gradient ?? { from: primaryColor, to: backgroundColor, angle: 180 };
        return (
          <div
            style={{
              width: '100%',
              height: `${el.heightPx ?? el.width}px`,
              background: `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`,
            }}
          />
        );
      }

      case 'video': {
        // Blocks layout only: legacy canvas layouts never rendered a video element.
        if (!isBlocksLayout) return null;
        const order = el.videoAssetOrder;
        const video = order !== undefined ? resolveVideoAsset(order) : undefined;
        if (!video || order === undefined) {
          // The studio keeps an empty, selectable box; the public page shows nothing.
          return isPreview ? <div className="gt-video gt-video--empty" style={videoBoxStyle(el)} /> : null;
        }
        return (
          <div style={videoBoxStyle(el)} data-video-frame="">
            <LazyVideo
              key={lazyVideoKey(video.src, el.videoMode ?? 'autoplay')}
              src={video.src}
              mimeType={video.mimeType}
              poster={resolveVideoPoster(order)}
              mode={el.videoMode ?? 'autoplay'}
              fit={el.videoFit ?? 'cover'}
              editing={editing}
              onSoundStart={() =>
                dispatchVideoSound({ type: 'start', id: el.id, musicPlaying: Boolean(musicControlRef.current?.isPlaying()) })
              }
              onSoundStop={() => dispatchVideoSound({ type: 'stop', id: el.id })}
            />
          </div>
        );
      }

      case 'musicToggle': {
        const inert = isPreview && !cobaMode;
        // No song: guests get nothing, the studio a dimmed button.
        if (!musicSrc && !inert) return null;
        return (
          <MusicToggle
            el={el}
            theme={config.theme}
            playing={!inert && music.playing}
            dim={!musicSrc}
            onToggle={inert ? undefined : () => requestMusic('toggle')}
          />
        );
      }

      case 'widget': {
        // Legacy canvas widgets never rendered; keep that output unchanged.
        if (!isBlocksLayout || !el.widgetKey) return null;
        const node = renderWidget(el);
        if (node === null) return null;
        // Fase E2: a styled widget gets one wrapper; no style (or revision 1) leaves the markup untouched.
        const ws = resolvedWidgetStyle(el);
        if (!ws) return node;
        const { className, style } = widgetStyleProps(ws, ws.fontFamily ? fontClassFor(ws.fontFamily) : '', widgetStyleContext);
        return (
          <div className={className} style={style}>
            {node}
          </div>
        );
      }

      default:
        return null;
    }
  };

  // ── Section / widget pieces (shared by legacy sections and block widgets) ──

  const renderEventDetails = (ws?: NormalizedWidgetStyle) => (
    <section className="gt-event-details">
      <h2 className={`gt-section-title ${headingFontClass}`} style={{ color: cardInk(ws, primaryColor) }}>
        Tanggal Pelaksanaan
      </h2>
      <p className="gt-event-details__date" style={{ color: cardInk(ws, primaryColor) }}>
        {dateString}
      </p>
      {customIntro && (
        <p className="gt-event-details__desc" style={{ color: ws?.textColor ?? secondaryColor }}>
          {customIntro}
        </p>
      )}
    </section>
  );

  const renderLocation = (ws?: NormalizedWidgetStyle) =>
    event.locationDetails ? (
      <section className="gt-location">
        <h2 className={`gt-section-title ${headingFontClass}`} style={{ color: ws?.accentColor ?? primaryColor }}>
          Lokasi Acara
        </h2>
        <div className="gt-location__card" style={{ borderColor: ws?.borderColor ?? `${primaryColor}22` }}>
          <div className="gt-location__icon" style={{ color: cardInk(ws, primaryColor) }} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 21c-4.418-4.418-7-8.582-7-12a7 7 0 0 1 14 0c0 3.418-2.582 7.582-7 12z" />
              <circle cx="12" cy="9" r="2.5" />
            </svg>
          </div>
          <p className="gt-location__text" style={{ color: ws?.textColor ?? textColor }}>
            {event.locationDetails}
          </p>
        </div>
      </section>
    ) : null;

  const renderGallery = () => {
    const galleryItems = defaultGalleryMedia(media);
    if (galleryItems.length === 0 && !isPreview) return null;
    return (
      <section className="gt-gallery-wrapper">
        <h2 className={`gt-section-title ${headingFontClass}`} style={{ color: primaryColor }}>
          Galeri
        </h2>
        {galleryItems.length > 0 ? <MediaGallery media={galleryItems} /> : <GalleryPlaceholder />}
      </section>
    );
  };

  /** Gallery widget with a chosen `galleryLayout` (blocks only). */
  const renderLayoutGallery = (el: NormalizedCanvasElement) => {
    const photos = galleryPhotosFor({
      isPreview,
      realData,
      mediaPhotos: galleryMediaPhotos(media, mediaBySlot),
      sampleImageOrders: el.sampleImageOrders,
      resolveImageAsset,
    });
    if (photos.length === 0 && !isPreview) return null;
    const settings = gallerySettings(el);
    return (
      <section className="gt-gallery-wrapper">
        {settings.showTitle && (
          <h2 className={`gt-section-title ${headingFontClass}`} style={{ color: primaryColor }}>
            {settings.title}
          </h2>
        )}
        <LayoutGallery
          settings={settings}
          photos={photos}
          isPlaceholder={photos.length === 0}
          editing={editing}
        />
      </section>
    );
  };

  const renderCountdown = (ws?: NormalizedWidgetStyle) => (
    <section className="gt-countdown-wrapper">
      <h2 className={`gt-section-title ${headingFontClass}`} style={{ color: ws?.accentColor ?? primaryColor }}>
        Hitung Mundur
      </h2>
      <CountdownPlaceholder eventDate={event.eventDate} />
    </section>
  );

  const showGift = customGiftAccounts.length > 0 || Boolean(qrisGiftUrl) || shouldRenderGiftSection();
  const renderGift = (ws?: NormalizedWidgetStyle) => (
    <GiftSection
      primaryColor={ws?.accentColor ?? primaryColor}
      headingFontClass={headingFontClass}
      accounts={customGiftAccounts}
      qrisUrl={qrisGiftUrl}
      coupleName={displayCoupleTitle}
    />
  );

  const renderRsvpForm = () => (
    <RsvpForm
      uniqueCode={uniqueCode || 'preview-tamu'}
      maxPax={guest?.maxPax ?? 2}
      initialRsvp={
        rsvp ?? {
          response: 'PENDING',
          pax: null,
          canRespond: false,
        }
      }
      variant={themeVariant}
    />
  );

  const renderGuestQr = () => (
    <QRDisplay
      canonicalUrl={resolvedQrUrl}
      guestName={guest?.name || 'Tamu Undangan'}
      maxPax={guest?.maxPax ?? 2}
      tableNumber={data.guest?.tableNumber}
      eventTitle={event?.title || data.event?.title}
      variant={themeVariant}
    />
  );

  const renderWishes = () => (
    <WishesSection
      uniqueCode={uniqueCode}
      eventSlug={data.event?.slug}
      defaultName={effectiveDisplayGuest?.name || ''}
      initialWishes={data.wishes?.items}
      title={data.wishes?.title}
      description={data.wishes?.description}
      variant={themeVariant}
    />
  );

  const storyItems = readStory(rawContent.story);
  const scheduleItems = readSchedule(rawContent.ceremonies, eventTimeZone);
  const listColors = (ws?: NormalizedWidgetStyle): ListColors => ({
    heading: ws?.accentColor ?? primaryColor,
    ink: cardInk(ws, primaryColor),
    text: ws?.textColor ?? textColor,
    border: ws?.borderColor ?? `${primaryColor}22`,
  });
  /** A data widget without data: nothing for guests, a note in the studio. */
  const renderEmptyWidget = (title: string, ws?: NormalizedWidgetStyle) =>
    editing ? (
      <EmptyWidget title={title} color={ws?.accentColor ?? primaryColor} headingFontClass={headingFontClass} />
    ) : null;

  /** Block widgets; null when the widget has nothing to show (same gates as legacy). */
  const renderWidget = (el: NormalizedCanvasElement): React.ReactNode | null => {
    const ws = resolvedWidgetStyle(el);
    switch (el.widgetKey) {
      case 'eventDetails':
        return renderEventDetails(ws);
      case 'countdown':
        return renderCountdown(ws);
      case 'gallery':
        // No galleryLayout: today's markup, unchanged (published invitations stay as they are).
        return el.galleryLayout ? renderLayoutGallery(el) : renderGallery();
      case 'map':
        return renderLocation(ws) ?? renderEmptyWidget('Lokasi Acara', ws);
      case 'rsvp':
      case 'rsvpQr':
        return showUnifiedRsvpAndQr ? <div className="gt-rsvp-qr-col">{renderRsvpForm()}</div> : null;
      case 'guestQr':
        return showUnifiedRsvpAndQr && showCheckInQr ? (
          <div className="gt-rsvp-qr-col">{renderGuestQr()}</div>
        ) : null;
      case 'gift':
        return showGift ? renderGift(ws) : renderEmptyWidget('Amplop Digital', ws);
      case 'wishes':
        return renderWishes();
      case 'story':
        return storyItems.length > 0 ? (
          <StoryList items={storyItems} colors={listColors(ws)} headingFontClass={headingFontClass} />
        ) : (
          renderEmptyWidget('Cerita Kami', ws)
        );
      case 'schedule':
        return scheduleItems.length > 0 ? (
          <ScheduleList
            items={scheduleItems}
            colors={listColors(ws)}
            headingFontClass={headingFontClass}
            linksLive={!editing}
          />
        ) : (
          renderEmptyWidget('Susunan Acara', ws)
        );
      default:
        return null;
    }
  };

  let sectionIndex = 0;

  const allCanvasElements = config.canvasElements ?? [];
  const coverCanvasElements = allCanvasElements.filter((e) => e.scope === 'cover');
  const pageCanvasElements = allCanvasElements.filter((e) => e.scope === 'page');

  const renderSection = (section: { id: string; enabled: boolean; order: number; variant: string }) => {
    if (!section.enabled) return null;
    // Unified RSVP + QR and Closing are always rendered in fixed order at the bottom (right above the final slide)
    if (section.id === 'rsvp' || section.id === 'guestQr' || section.id === 'closing') {
      return null;
    }
    const idx = sectionIndex++;

    switch (section.id) {
      case 'hero':
        return (
          <Reveal key={section.id} index={idx}>
            {pageCanvasElements.length > 0 ? (
              <header className="gt-hero-canvas">
                {pageCanvasElements
                  .filter((el) => !el.hidden)
                  .map((el) => (
                    <InteractiveCanvasElementBox
                      key={el.id}
                      element={el}
                      isPreview={isPreview}
                      isSelected={Boolean(isPreview && selectedLayerId === el.id)}
                      onSelect={onSelectLayer}
                      onTransform={onTransformLayer}
                    >
                      {renderCanvasNode(el, handleOpen)}
                    </InteractiveCanvasElementBox>
                  ))}
              </header>
            ) : (
              <header className="gt-hero">
                <HeroArch
                  heroImageSrc={
                    resolveMediaSrc(heroSlotPhoto?.src) ||
                    resolveTemplateAsset(templateBackground?.src)
                  }
                  primaryColor={primaryColor}
                />
                <p className="gt-hero__subtitle" style={{ color: secondaryColor }}>
                  Bersama keluarga tercinta, kami mengundang Anda
                </p>
                <h1 className={`gt-hero__title ${headingFontClass}`} style={{ color: primaryColor }}>
                  {displayCoupleTitle}
                </h1>
                <Ornament color={primaryColor} />
              </header>
            )}
          </Reveal>
        );

      case 'eventDetails':
        return (
          <Reveal key={section.id} index={idx}>
            {renderEventDetails()}
          </Reveal>
        );

      case 'location': {
        const location = renderLocation();
        return location ? (
          <Reveal key={section.id} index={idx}>
            {location}
          </Reveal>
        ) : null;
      }

      case 'greeting':
        return shouldRenderGuestPersonalization(effectiveMode, !!guest) && guest ? (
          <Reveal key={section.id} index={idx}>
            <section className="gt-greeting">
              <div className="gt-greeting__envelope-icon" aria-hidden="true">
                <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.5" xmlns="http://www.w3.org/2000/svg" style={{ color: primaryColor }}>
                  <rect x="4" y="10" width="32" height="22" rx="3" />
                  <path d="M4 13l16 11 16-11" />
                </svg>
              </div>
              <Ornament color={primaryColor} />
              <h2 className={`gt-greeting__name ${headingFontClass}`} style={{ color: primaryColor }}>
                Kepada Yth. {guest.name},
              </h2>
              {guest.customGreeting && (
                <p className="gt-greeting__custom" style={{ color: secondaryColor }}>
                  {guest.customGreeting}
                </p>
              )}
              {invitation?.customMessage && (
                <p className="gt-greeting__message" style={{ color: textColor }}>
                  {invitation.customMessage}
                </p>
              )}
              <p className="gt-greeting__seats" style={{ color: secondaryColor }}>
                Kursi reservasi:{' '}
                <strong style={{ color: primaryColor }}>{guest.maxPax}</strong>
              </p>
              <Ornament color={primaryColor} />
            </section>
          </Reveal>
        ) : null;

      case 'gallery': {
        const gallery = renderGallery();
        return gallery ? (
          <Reveal key={section.id} index={idx}>
            {gallery}
          </Reveal>
        ) : null;
      }

      case 'countdown':
        return (
          <Reveal key={section.id} index={idx}>
            {renderCountdown()}
          </Reveal>
        );

      default:
        return null;
    }
  };

  const themeCode = template?.themeCode?.toUpperCase() || 'GENERIC';
  const themeClass = `gt-theme--${themeCode.toLowerCase()}`;
  const layoutCfg = config.layout ?? {
    coverStyle: 'full',
    cardStyle: 'solid',
    cornerRadius: 'soft',
    photoFrame: 'arch',
    galleryStyle: 'grid',
    sectionDivider: 'diamond',
    bgOverlayTone: 'dark',
    bgOverlayOpacity: 0.35,
    navbarStyle: 'floating-pill',
  };
  const entranceCfg = config.entrance ?? {
    coverTransition: 'slide-up',
    sectionReveal: 'fade-up',
    speed: 'normal',
  };
  const bgMediaCfg = config.backgroundMedia ?? { type: 'color', scope: 'cover' };
  const bgResolvedSrc = resolveTemplateAsset(templateBackground?.src);
  const bgIsVideo =
    bgMediaCfg.type === 'video' ||
    Boolean(templateBackground?.mimeType?.startsWith('video/'));

  const radiusPx =
    layoutCfg.cornerRadius === 'sharp'
      ? '4px'
      : layoutCfg.cornerRadius === 'rounded'
        ? '24px'
        : '14px';

  const resolvedLayers = (config.animatedLayers ?? []).map((layer) => {
    const orn = templateOrnaments.find((o) => o.order === layer.assetOrder);
    return { ...layer, src: orn?.src };
  });
  const coverLayers = resolvedLayers.filter((l) => l.scope === 'cover');
  const pageLayers = resolvedLayers.filter((l) => l.scope !== 'cover');

  const navItems = config.sections
    .filter((s) => s.enabled && s.id !== 'closing')
    .sort((a, b) => a.order - b.order)
    .slice(0, 5);

  if (isBlocksLayout && config.blocks) {
    const menu = resolveNavMenu(config.blocks, { isPreview, editing: isPreview && !cobaMode });
    const bottomNavClass = menu?.el.navDock === 'bottom' ? ' gt-page-nav-bottom' : '';
    return (
      <>
        {dynamicFontCss && (
          <style data-irvite-dynamic-fonts={dynamicFontKeySig}>{dynamicFontCss}</style>
        )}
        <div
          className={`gt-blocks-page ${bodyFontClass} ${themeClass}${bottomNavClass}`}
          style={{
            backgroundColor,
            color: textColor,
            ['--gt-primary' as string]: primaryColor,
            ['--gt-secondary' as string]: secondaryColor,
            ['--gt-bg' as string]: backgroundColor,
            ['--gt-text' as string]: textColor,
            ['--gt-radius' as string]: radiusPx,
          }}
        >
          {/* First child, so the markup after the last block stays as before; revision 2 only. */}
          {config.renderRevision === 2 && (
            <Toast message={pageToast.message} visible={pageToast.visible} tone={pageToast.tone} persistent />
          )}
          <BlocksRenderer
            blocks={config.blocks}
            renderRevision={config.renderRevision}
            isOpened={
              !cobaOpened && isPreview && scrollToBlockId && config.blocks[0]?.id === scrollToBlockId
                ? false
                : effectiveIsOpened
            }
            onOpenCover={handleOpen}
            onOpenCoverStart={handleOpenStart}
            renderElement={(el, openCover) => renderCanvasNode(el, openCover)}
            renderWidget={renderWidget}
            resolveImageAsset={resolveImageAsset}
            resolveVideoAsset={resolveVideoAsset}
            resolveVideoPoster={resolveVideoPoster}
            fallbackCoverImage={bgIsVideo ? undefined : bgResolvedSrc}
            themeBackground={backgroundColor}
            isPreview={isPreview}
            selectedLayerId={cobaMode ? null : selectedLayerId}
            selectedLayerIds={cobaMode ? undefined : selectedLayerIds}
            layoutLocked={layoutLocked}
            selectedBlockId={cobaMode ? null : selectedBlockId}
            scrollToBlockId={scrollToBlockId}
            scenePoint={scenePoint}
            coverTransition={entranceCfg.coverTransition}
            onSelectBlock={cobaMode ? undefined : onSelectBlock}
            onSelectLayer={cobaMode ? undefined : onSelectLayer}
            onMultiSelect={cobaMode ? undefined : onMultiSelect}
            onTransformElement={cobaMode ? undefined : onTransformElement}
            onTransformElements={cobaMode ? undefined : onTransformElements}
            onMaterializeDefaultOpener={cobaMode ? undefined : onMaterializeDefaultOpener}
            renderFreeElement={
              isPreview && !cobaMode ? (boxProps) => <InteractiveBlockElementBox {...boxProps} /> : undefined
            }
            interactionsLive={cobaMode}
            onInteraction={handleInteraction}
            navTheme={{ primaryColor, backgroundColor, fontClass: fontClassFor }}
            {...(config.renderRevision === 2
              ? {
                  hiddenElementIds,
                  openPopupId: openPopup?.id ?? null,
                  onClosePopup: () => setOpenPopup(null),
                  popupReturnFocus: openPopup?.trigger ?? null,
                }
              : {})}
          />
        </div>

        {zoomSrc && (
          <GalleryLightbox photos={[{ src: zoomSrc, alt: 'Foto' }]} startIndex={0} onClose={() => setZoomSrc(null)} />
        )}

        {earlyAudio && <MusicAudio src={musicSrc} attach={music.audioRef} />}
        {(audioMedia || templateMusic) && isOpened && !hasShownMusicToggle(config.blocks, hiddenElementIds, isPreview) && (
          <MusicFab
            audioSrc={musicSrc}
            music={music}
            renderAudio={!earlyAudio}
            onUserToggle={handleMusicUserToggle}
          />
        )}
      </>
    );
  }

  return (
    <>
      {dynamicFontCss && (
        <style data-irvite-dynamic-fonts={dynamicFontKeySig}>{dynamicFontCss}</style>
      )}
      {/* Cover Screen — hidden after open */}
      {!effectiveIsOpened && (
        <CoverScreen
          title={displayCoupleTitle}
          eventDate={event.eventDate}
          timeZone={eventTimeZone}
          guestName={resolveCoverGuestName(effectiveMode, guest?.name) || effectiveDisplayGuest?.name}
          onOpen={handleOpen}
          bgSrc={bgResolvedSrc}
          bgIsVideo={bgIsVideo}
          overlayTone={layoutCfg.bgOverlayTone}
          overlayOpacity={layoutCfg.bgOverlayOpacity}
          coverStyle={layoutCfg.coverStyle}
          coverTransition={entranceCfg.coverTransition}
          primaryColor={primaryColor}
          backgroundColor={backgroundColor}
          textColor={textColor}
          headingFontClass={headingFontClass}
          coverLayers={coverLayers}
          coverCanvasElements={coverCanvasElements}
          resolveAsset={resolveTemplateAsset}
          isPreview={isPreview}
          selectedLayerId={selectedLayerId}
          onSelectLayer={onSelectLayer}
          onTransformLayer={onTransformLayer}
          renderCanvasNode={renderCanvasNode}
        />
      )}

      {/* Main invitation */}
      <div
        className={`gt-root ${bodyFontClass} ${themeClass}`}
        data-card-style={layoutCfg.cardStyle}
        data-photo-frame={layoutCfg.photoFrame}
        data-gallery-style={layoutCfg.galleryStyle}
        data-section-reveal={entranceCfg.sectionReveal}
        data-entrance-speed={entranceCfg.speed}
        style={{
          backgroundColor,
          color: textColor,
          ['--gt-primary' as string]: primaryColor,
          ['--gt-secondary' as string]: secondaryColor,
          ['--gt-bg' as string]: backgroundColor,
          ['--gt-text' as string]: textColor,
          ['--gt-radius' as string]: radiusPx,
          backgroundImage:
            bgResolvedSrc && !bgIsVideo && bgMediaCfg.scope === 'page'
              ? `linear-gradient(${backgroundColor}dd, ${backgroundColor}dd), url(${bgResolvedSrc})`
              : templateBackground && !bgIsVideo && !config.backgroundMedia
                ? `linear-gradient(${backgroundColor}dd, ${backgroundColor}dd), url(${bgResolvedSrc})`
                : undefined,
          backgroundSize: bgResolvedSrc ? 'cover' : undefined,
          backgroundAttachment: bgResolvedSrc ? 'scroll' : undefined,
        }}
      >
        {bgResolvedSrc && bgIsVideo && bgMediaCfg.scope === 'page' && (
          <video
            className="gt-page-bg-video"
            src={bgResolvedSrc}
            autoPlay
            muted
            loop
            playsInline
            aria-hidden="true"
          />
        )}

        <article className="gt-card">
          {resolvedLayers.length > 0
            ? pageLayers
              .filter((l) => !l.hidden && l.src)
              .map((layer) => {
                const src = resolveTemplateAsset(layer.src);
                if (!src) return null;
                return (
                  <InteractiveLayerBox
                    key={layer.id}
                    layer={layer}
                    src={src}
                    isPreview={isPreview}
                    isSelected={Boolean(isPreview && selectedLayerId === layer.id)}
                    onSelect={onSelectLayer}
                    onTransform={onTransformLayer}
                  />
                );
              })
            : templateOrnaments.map((asset, index) => (
              // Package asset signatures are validated by the API before storage.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`${asset.src}-${asset.order}`}
                className={`gt-package-ornament gt-package-ornament--${index % 2 === 0 ? 'left' : 'right'}`}
                src={resolveTemplateAsset(asset.src)}
                style={{ top: `${templateOrnaments.length === 1 ? 0 : (index * 90) / (templateOrnaments.length - 1)}%` }}
                alt=""
                aria-hidden="true"
              />
            ))}
          {config.sections
            .slice()
            .sort((a: { order: number }, b: { order: number }) => a.order - b.order)
            .map((section) => {
              const rendered = renderSection(section);
              if (!rendered) return null;
              return (
                <div key={section.id} data-section-id={section.id}>
                  {rendered}
                </div>
              );
            })}

          {/* Digital Gift Section */}
          {showGift && renderGift()}

          {/* Unified RSVP & Guest Check-in QR Pass right above the Closing Slide */}
          {showUnifiedRsvpAndQr && (
            <Reveal index={sectionIndex++}>
              <section id="rsvp" className="gt-rsvp-qr-section">
                <span className="gt-rsvp-qr-section__eyebrow" style={{ color: secondaryColor }}>
                  Kehadiran &amp; Tiket Masuk
                </span>
                <h2 className={`gt-rsvp-qr-section__title ${headingFontClass}`} style={{ color: primaryColor }}>
                  RSVP &amp; Kode QR Registrasi Tamu
                </h2>
                <p className="gt-rsvp-qr-section__lead" style={{ color: secondaryColor }}>
                  Mohon konfirmasi kehadiran Anda melalui formulir di bawah ini, lalu simpan atau tunjukkan Kode QR kepada petugas penerima tamu saat tiba di lokasi acara.
                </p>
                <div className="gt-rsvp-qr-grid">
                  <div className="gt-rsvp-qr-col">
                    {renderRsvpForm()}
                  </div>
                  {showCheckInQr && (
                    <div className="gt-rsvp-qr-col">
                      {renderGuestQr()}
                    </div>
                  )}
                </div>
              </section>
            </Reveal>
          )}

          {/* Section: Doa & Ucapan Tamu */}
          <Reveal index={sectionIndex++}>
            {renderWishes()}
          </Reveal>

          {/* Final Slide: Closing Section */}
          <Reveal index={sectionIndex++}>
            <ClosingSection
              primaryColor={primaryColor}
              closingText={customClosingText}
              signatureText={`${displayCoupleTitle} • IRVITE`}
            />
          </Reveal>
        </article>
      </div>

      {/* Auto-Synced Invitation Navbar */}
      {isOpened && layoutCfg.navbarStyle !== 'none' && navItems.length > 0 && (
        <nav
          className={`gt-auto-nav gt-auto-nav--${layoutCfg.navbarStyle}`}
          style={{
            ['--gt-primary' as string]: primaryColor,
            ['--gt-bg' as string]: backgroundColor,
            ['--gt-text' as string]: textColor,
          }}
          aria-label="Navigasi Undangan"
        >
          {navItems.map((sec) => (
            <button
              key={sec.id}
              type="button"
              className="gt-auto-nav__btn"
              onClick={() => {
                const el = document.querySelector(sec.id === 'rsvp' ? '#rsvp' : `.gt-${sec.id}`);
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              title={sec.id}
            >
              <span className="gt-auto-nav__dot" />
              {layoutCfg.navbarStyle !== 'dots' && (
                <span className="gt-auto-nav__label">
                  {sec.id === 'hero'
                    ? 'Sampul'
                    : sec.id === 'eventDetails'
                      ? 'Acara'
                      : sec.id === 'gallery'
                        ? 'Galeri'
                        : sec.id === 'location'
                          ? 'Lokasi'
                          : sec.id === 'rsvp'
                            ? 'RSVP'
                            : sec.id === 'greeting'
                              ? 'Salam'
                              : sec.id === 'countdown'
                                ? 'Waktu'
                                : sec.id === 'guestQr'
                                  ? 'QR'
                                  : sec.id}
                </span>
              )}
            </button>
          ))}
        </nav>
      )}

      {/* Floating Music FAB */}
      {(audioMedia || templateMusic) && isOpened && (
        <MusicFab audioSrc={musicSrc} music={music} />
      )}
    </>
  );
}
