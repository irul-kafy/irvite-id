import { eventDatePart, withEventOffset } from '../datetime-formatter';
import type { PublicMediaDescriptor } from '../../types/public-invitation';
import type { RendererData } from '../registry';
import {
  cleanInvitationEventTitle,
  extractCoupleNamesFromTitle,
} from '../adapter-utils';
import { BRIDE, CEREMONY_TITLE, GROOM, accountsWithNumber, ceremonyPlace, eventClock } from '../event-facts';
import type { InvitationData, WeddingEvent, GiftAccount } from './types';

const DEFAULT_ASSET_BASE = '/templates/opaline-nocturne';

function resolveMediaUrl(src?: string, isPreview?: boolean): string | undefined {
  if (!src) return undefined;
  if (isPreview && /^blob:https?:\/\//.test(src)) return src;
  if (!src.startsWith('/') || src.startsWith('//') || /[\\\u0000-\u0020]/.test(src)) {
    return undefined;
  }
  return isPreview || src.startsWith('/api-proxy') ? src : `/api-proxy${src}`;
}

export function adaptOpalineNocturneData(
  payload: RendererData,
  isPreview: boolean = false,
): InvitationData {
  const content = (payload.event.content || {}) as Record<string, unknown>;
  const timeZone = (typeof content.timeZone === 'string' && content.timeZone) || 'Asia/Jakarta';
  const extractedCouple = extractCoupleNamesFromTitle(payload.event.title);
  /** Details of the demo couple are for the demo; on a real invitation a guest would take them for facts. */
  const sample = (value: string, real = '') => (isPreview ? value : real);

  const partnerOneName =
    (typeof content.partnerOneName === 'string' && content.partnerOneName.trim()) ||
    extractedCouple?.[0] ||
    sample('Anindya', BRIDE);
  const partnerTwoName =
    (typeof content.partnerTwoName === 'string' && content.partnerTwoName.trim()) ||
    extractedCouple?.[1] ||
    sample('Rafi', GROOM);
  const partnerOneFullName =
    (typeof content.partnerOneFullName === 'string' && content.partnerOneFullName.trim()) ||
    (isPreview && partnerOneName === 'Anindya' ? 'Anindya Kirana' : partnerOneName);
  const partnerTwoFullName =
    (typeof content.partnerTwoFullName === 'string' && content.partnerTwoFullName.trim()) ||
    (isPreview && partnerTwoName === 'Rafi' ? 'Rafi Adhitama' : partnerTwoName);

  const partnerOneFamily = (typeof content.partnerOneFamily === 'string' && content.partnerOneFamily.trim()) || sample('Putri dari Bapak Pratama & Ibu Permatasari');
  const partnerTwoFamily = (typeof content.partnerTwoFamily === 'string' && content.partnerTwoFamily.trim()) || sample('Putra dari Bapak Wijaya & Ibu Kusuma');

  const openingText =
    (typeof content.openingText === 'string' && content.openingText.trim()) ||
    (typeof content.intro === 'string' && content.intro.trim()) ||
    'Di bawah naungan malam yang hening dan kilau bintang, kami mengundang Anda untuk merayakan babak baru kisah kami.';

  const statement =
    (typeof content.statement === 'string' && content.statement.trim()) ||
    (typeof content.quote === 'string' && content.quote.trim()) ||
    'Dua perjalanan, satu tujuan. Di antara gemerisik dedaunan dan temaram malam, kami menemukan rumah.';

  const prayer =
    (typeof content.prayer === 'string' && content.prayer.trim()) ||
    'Ya Allah, jadikanlah cinta ini setenang malam yang damai, seteguh pepohonan rimba, dan seindah cahaya fajar.';

  const prayerSource =
    (typeof content.prayerSource === 'string' && content.prayerSource.trim()) ||
    (typeof content.prayer === 'string' && content.prayer.trim() ? sample('Doa kami untuk awal yang baru') : 'Doa kami untuk awal yang baru');

  const closingMessage =
    (typeof content.closingMessage === 'string' && content.closingMessage.trim()) ||
    (typeof content.closing === 'string' && content.closing.trim()) ||
    'Kehadiran dan doa restu Anda adalah pelita terindah bagi langkah perjalanan kami ke depan.';

  // Ceremonies -> events
  const rawCeremonies = Array.isArray(content.ceremonies) ? content.ceremonies : [];
  const rawEventDateStr =
    typeof payload.event.eventDate === 'string' && payload.event.eventDate.trim()
      ? payload.event.eventDate.trim()
      : '';
  const fallbackDatePart = eventDatePart(rawEventDateStr, timeZone) || '2026-12-20';
  const fallbackLocation =
    typeof payload.event.locationDetails === 'string' &&
    payload.event.locationDetails.trim()
      ? payload.event.locationDetails.trim()
      : '';
  let events: WeddingEvent[] = [];

  if (rawCeremonies.length > 0) {
    events = rawCeremonies.map((c: Record<string, unknown>, idx: number) => ({
      id: `event-${idx + 1}`,
      title: (typeof c.title === 'string' && c.title.trim()) || sample(idx === 0 ? 'Akad Nikah' : 'Resepsi', CEREMONY_TITLE),
      date: (typeof c.startDateTime === 'string' && c.startDateTime.split('T')[0]) || fallbackDatePart,
      startTime: (typeof c.startDateTime === 'string' && c.startDateTime.split('T')[1]?.substring(0, 5)) || sample('16.00'),
      endTime: (typeof c.endDateTime === 'string' && c.endDateTime.split('T')[1]?.substring(0, 5)) || undefined,
      ...(isPreview
        ? {
            venue: (typeof c.venue === 'string' && c.venue.trim()) || fallbackLocation || 'The Enchanted Conservatory',
            address: (typeof c.address === 'string' && c.address.trim()) || fallbackLocation || 'Lembang, Bandung, Jawa Barat',
          }
        : ceremonyPlace(c, idx, fallbackLocation)),
      mapsUrl: typeof c.mapsUrl === 'string' && c.mapsUrl.startsWith('http') ? c.mapsUrl : undefined,
    }));
  } else if (!isPreview) {
    events = [
      {
        id: 'event-1',
        title: CEREMONY_TITLE,
        date: fallbackDatePart,
        startTime: eventClock(rawEventDateStr, timeZone),
        venue: fallbackLocation,
        address: '',
      },
    ];
  } else {
    events = [
      {
        id: 'holy-matrimony',
        title: 'Pemberkatan & Akad',
        date: fallbackDatePart,
        startTime: '16.00 WIB',
        endTime: '17.30 WIB',
        venue: fallbackLocation || 'The Enchanted Glasshouse',
        address: fallbackLocation || 'Jl. Maribaya, Lembang, Bandung, Jawa Barat',
      },
      {
        id: 'nocturne-reception',
        title: 'Nocturne Dinner & Reception',
        date: fallbackDatePart,
        startTime: '18.30 WIB',
        endTime: '21.30 WIB',
        venue: fallbackLocation || 'The Pine Conservatory',
        address: fallbackLocation || 'Jl. Maribaya, Lembang, Bandung, Jawa Barat',
      },
    ];
  }

  // Story
  const rawStory = Array.isArray(content.story) ? content.story : [];
  let story: { year: string; title: string; description: string }[] = [];
  if (rawStory.length > 0) {
    story = rawStory.map((s: Record<string, unknown>, idx: number) => ({
      year: (typeof s.year === 'string' && s.year.trim()) || (typeof s.period === 'string' && s.period.trim()) || sample(`202${idx + 1}`),
      title: (typeof s.title === 'string' && s.title.trim()) || `Kisah ${idx + 1}`,
      description: (typeof s.description === 'string' && s.description.trim()) || (typeof s.body === 'string' && s.body.trim()) || '',
    }));
  } else if (isPreview) {
    story = [
      {
        year: '2021',
        title: 'Di Bawah Langit Temaram',
        description: 'Sebuah pertemuan sederhana menjadi awal percakapan panjang yang tak pernah ingin kami akhiri.',
      },
      {
        year: '2026',
        title: 'Ikrar di Hening Hutan',
        description: 'Setelah menyusuri rute panjang kehidupan, kami memilih untuk melangkah bersama selamanya.',
      },
    ];
  }

  // Media
  const mediaBySlot = payload.mediaBySlot || {};
  const heroDesc: PublicMediaDescriptor | undefined = mediaBySlot['hero']?.[0] || payload.media?.find((m) => m.slot === 'hero' || m.slot === 'cover');
  const closingDesc: PublicMediaDescriptor | undefined = mediaBySlot['closing']?.[0] || payload.media?.find((m) => m.slot === 'closing');
  const galleryDescList: PublicMediaDescriptor[] = mediaBySlot['gallery'] || payload.media?.filter((m) => m.slot === 'gallery') || [];

  const heroUrl = resolveMediaUrl(heroDesc?.src, isPreview) || `${DEFAULT_ASSET_BASE}/images/couple-evening.webp`;
  const closingUrl = resolveMediaUrl(closingDesc?.src, isPreview) || `${DEFAULT_ASSET_BASE}/images/closing.webp`;
  const storyUrl = `${DEFAULT_ASSET_BASE}/images/enchanted-forest.webp`;

  const brideDesc: PublicMediaDescriptor | undefined =
    mediaBySlot['bride']?.[0] ||
    mediaBySlot['couple_1']?.[0] ||
    payload.media?.find((m) => m.slot === 'bride' || m.slot === 'couple_1');
  const groomDesc: PublicMediaDescriptor | undefined =
    mediaBySlot['groom']?.[0] ||
    mediaBySlot['couple_2']?.[0] ||
    payload.media?.find((m) => m.slot === 'groom' || m.slot === 'couple_2');

  const brideUrl = resolveMediaUrl(brideDesc?.src, isPreview) || heroUrl;
  const groomUrl = resolveMediaUrl(groomDesc?.src, isPreview) || heroUrl;

  const defaultGallery = [
    { src: `${DEFAULT_ASSET_BASE}/images/couple-evening.webp`, alt: 'Keanggunan di Balik Malam' },
    { src: `${DEFAULT_ASSET_BASE}/images/enchanted-forest.webp`, alt: 'Hutan Keabadian' },
    { src: `${DEFAULT_ASSET_BASE}/images/nocturne-garden.webp`, alt: 'Taman Opaline' },
    { src: `${DEFAULT_ASSET_BASE}/images/closing.webp`, alt: 'Awal Langkah Abadi' },
  ];

  const uploadedGallery = galleryDescList
    .map((g) => resolveMediaUrl(g.src, isPreview))
    .filter((src): src is string => Boolean(src))
    .map((src, idx) => ({ src, alt: `Galeri Foto ${idx + 1}` }));
  // Only the demo shows sample photos: guests would take them for the couple's own.
  const gallery = uploadedGallery.length > 0 || !isPreview ? uploadedGallery : defaultGallery;

  // Gift Accounts
  const rawAccounts = accountsWithNumber(content.giftAccounts);
  const accounts: GiftAccount[] = rawAccounts.map((a: Record<string, unknown>, idx: number) => ({
    id: `gift-${idx + 1}`,
    kind: 'bank',
    provider: (typeof a.bankName === 'string' && a.bankName.trim()) || sample('BCA', 'Rekening'),
    number: String(a.accountNumber).trim(),
    owner: (typeof a.accountHolder === 'string' && a.accountHolder.trim()) || `${partnerOneName} & ${partnerTwoName}`,
  }));

  const bgMusicDesc = mediaBySlot['bg-music']?.[0] || payload.media?.find((m) => m.slot === 'bg-music');
  const bgMusicUrl = resolveMediaUrl(bgMusicDesc?.src, isPreview);
  const qrisDesc = mediaBySlot['qris']?.[0] || payload.media?.find((m) => m.slot === 'qris');
  const qrisUrl = resolveMediaUrl(qrisDesc?.src, isPreview);

  const firstCeremonyStart =
    rawCeremonies.length > 0 &&
    typeof (rawCeremonies[0] as Record<string, unknown>)?.startDateTime === 'string' &&
    ((rawCeremonies[0] as Record<string, unknown>).startDateTime as string).trim()
      ? ((rawCeremonies[0] as Record<string, unknown>).startDateTime as string).trim()
      : '';

  const eventDate = withEventOffset(
    firstCeremonyStart || payload.event.eventDate || '2026-12-20T16:00:00+07:00',
    timeZone,
  );
  const dateLabel =
    !isNaN(Date.parse(eventDate))
      ? new Date(eventDate)
          .toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone,
          })
          .toUpperCase()
      : '20 DESEMBER 2026';

  return {
    event: {
      title: cleanInvitationEventTitle(
        payload.event.title,
        'The Nocturne Celebration',
      ),
      datetime: eventDate,
      dateLabel,
      locale: 'id-ID',
      timeZone,
      openingText,
      statement,
      prayer,
      prayerSource,
      closingMessage,
    },
    couple: {
      bride: {
        name: partnerOneFullName,
        shortName: partnerOneName,
        parents: partnerOneFamily,
        portrait: { src: brideUrl, alt: `Potret ${partnerOneName}` },
      },
      groom: {
        name: partnerTwoFullName,
        shortName: partnerTwoName,
        parents: partnerTwoFamily,
        portrait: { src: groomUrl, alt: `Potret ${partnerTwoName}` },
      },
    },
    media: {
      cover: { src: heroUrl, alt: 'Cover Undangan' },
      hero: { src: heroUrl, alt: 'Foto Mempelai' },
      closing: { src: closingUrl, alt: 'Foto Penutup' },
      story: { src: storyUrl, alt: 'Foto Kisah' },
    },
    story,
    events,
    gallery,
    rsvp: {
      title: 'Reservasi Kehadiran',
      description: 'Konfirmasi kehadiran Anda di malam penuh keajaiban ini.',
      maxPax: payload.guest?.maxPax || 2,
    },
    wishes: {
      title: payload.wishes?.title || 'Doa & Ucapan',
      description:
        payload.wishes?.description ||
        'Kirimkan untaian doa dan harapan terbaik untuk kami.',
      items: (payload.wishes?.items || []).map((w) => ({
        id: w.id,
        name: w.name,
        message: w.message,
        dateLabel:
          w.dateLabel ||
          (w.createdAt
            ? new Date(w.createdAt).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                timeZone: 'Asia/Jakarta',
              })
            : undefined),
      })),
    },
    gifts: {
      title: 'Tanda Kasih',
      description: 'Doa restu Anda adalah hadiah terindah bagi pernikahan kami.',
      accounts,
      qrisUrl,
      coupleName: `${partnerOneName} & ${partnerTwoName}`,
    },
    music: bgMusicUrl ? { src: bgMusicUrl, title: 'Nocturne Melody' } : undefined,
  };
}
