import { PublicInvitationResponse } from '../types/public-invitation';
import { PublicEventResponse } from '../types/public-event';
import {
  createDefaultMasterPricingConfig,
  normalizeMasterPricingConfig,
  type MasterPricingConfig,
} from 'pricing';

export interface PublicTemplatePackage {
  id: string;
  name: string;
  themeCode: string;
  previewImageUrl: string | null;
  innerPreviewImageUrl?: string | null;
  category?: string | null;
  tagline?: string | null;
}

export function getInternalApiBaseUrl(): string {
  if (process.env.INTERNAL_API_URL && process.env.INTERNAL_API_URL.trim()) {
    return process.env.INTERNAL_API_URL.trim().replace(/\/+$/, '').replace(/\/api\/v1\/?$/, '');
  }
  if (process.env.NEXT_PUBLIC_API_URL && process.env.NEXT_PUBLIC_API_URL.trim()) {
    return process.env.NEXT_PUBLIC_API_URL.trim().replace(/\/+$/, '').replace(/\/api\/v1\/?$/, '');
  }
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    return 'https://irvite-api.vercel.app';
  }
  return 'http://127.0.0.1:3000';
}
export async function fetchPublicTemplatePackages(): Promise<PublicTemplatePackage[]> {
  const isServer = typeof window === 'undefined';
  const url = isServer
    ? `${getInternalApiBaseUrl()}/templates/public/packages`
    : '/api-proxy/templates/public/packages';
  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    return data.filter(
      (item): item is PublicTemplatePackage =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            typeof item.themeCode === 'string' &&
            (item.previewImageUrl === null || typeof item.previewImageUrl === 'string') &&
            (item.innerPreviewImageUrl === undefined ||
              item.innerPreviewImageUrl === null ||
              typeof item.innerPreviewImageUrl === 'string') &&
            (item.category === undefined ||
              item.category === null ||
              typeof item.category === 'string') &&
            (item.tagline === undefined ||
              item.tagline === null ||
              typeof item.tagline === 'string'),
        ),
    );
  } catch {
    return [];
  }
}

export async function fetchPublishedTemplate(id: string): Promise<(NonNullable<PublicInvitationResponse['template']> & { name: string }) | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const baseUrl = getInternalApiBaseUrl();
  const response = await fetch(`${baseUrl}/templates/public/packages/${id}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Template preview could not be loaded');
  return response.json();
}

export async function fetchPublicInvitation(
  uniqueCode: string,
): Promise<PublicInvitationResponse | null> {
  // Use INTERNAL_API_URL or fallback to localhost port 3000
  const baseUrl = getInternalApiBaseUrl();
  const res = await fetch(`${baseUrl}/invitations/public/${uniqueCode}`, {
    // Next.js config to bypass cache for dynamic data
    cache: 'no-store',
  });

  if (!res.ok) {
    if (res.status === 404) {
      return null;
    }
    throw new Error('Failed to fetch invitation');
  }

  const data = await res.json();
  return data as PublicInvitationResponse;
}

export async function fetchPublicEvent(
  slug: string,
): Promise<PublicEventResponse | null> {
  const baseUrl = getInternalApiBaseUrl();
  const res = await fetch(`${baseUrl}/events/public/${slug}`, {
    cache: 'no-store',
  });

  if (!res.ok) {
    if (res.status === 404) {
      return null;
    }
    throw new Error('Failed to fetch public event');
  }

  const data = await res.json();
  return data as PublicEventResponse;
}

export interface PublicTemplateAvailabilityItem {
  themeCode: string;
  status: string;
}

export async function fetchPublicTemplateAvailability(): Promise<
  PublicTemplateAvailabilityItem[] | null
> {
  const isServer = typeof window === 'undefined';
  const url = isServer
    ? getInternalApiBaseUrl() + '/templates/public/availability'
    : '/api-proxy/templates/public/availability';

  try {
    const res = await fetch(url, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return null;
    }
    const data = await res.json();
    if (!Array.isArray(data)) {
      return null;
    }
    return data.filter(
      (item): item is PublicTemplateAvailabilityItem =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof item.themeCode === 'string' &&
            typeof item.status === 'string',
        ),
    );
  } catch {
    return null;
  }
}

/**
 * Fetches live pricing config from the server, returning null on failure so
 * public pricing views never display stale hardcoded fallback prices.
 */
export async function fetchLivePublicPricingConfig(): Promise<MasterPricingConfig | null> {
  const isServer = typeof window === 'undefined';
  const url = isServer
    ? getInternalApiBaseUrl() + '/orders/public/pricing-config'
    : '/api-proxy/orders/public/pricing-config';

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return normalizeMasterPricingConfig(data);
  } catch {
    return null;
  }
}

export async function fetchPublicPricingConfig(): Promise<MasterPricingConfig> {
  const isServer = typeof window === 'undefined';
  const url = isServer
    ? getInternalApiBaseUrl() + '/orders/public/pricing-config'
    : '/api-proxy/orders/public/pricing-config';

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return createDefaultMasterPricingConfig();
    }
    const data = await res.json();
    return normalizeMasterPricingConfig(data);
  } catch {
    return createDefaultMasterPricingConfig();
  }
}

export type ShowcaseEmblemType =
  | 'stars'
  | 'gunungan'
  | 'minang'
  | 'nocturne'
  | 'castle'
  | 'crown'
  | 'floral'
  | 'none';

export interface PublicHeroShowcaseSlide {
  id: string;
  themeCode: string;
  name: string;
  badge: string;
  eyebrow: string;
  coupleNames: string;
  dateStr: string;
  locationStr: string;
  guestLabel: string;
  guestTitle: string;
  guestName: string;
  ctaLabel: string;
  demoUrl: string;
  bgImage: string;
  hasArchPhoto?: string;
  musicTitle: string;
  accentColor: string;
  emblemType: ShowcaseEmblemType;
}

export interface PublicHeroShowcasePhonesConfig {
  front: string;
  left: string;
  right: string;
  rotate: boolean;
}

export interface PublicHeroShowcaseResponse {
  version: number;
  autoSlideMs: number;
  showIndicators: boolean;
  slides: PublicHeroShowcaseSlide[];
  phones?: PublicHeroShowcasePhonesConfig;
  updatedAt?: string;
}

export function normalizePublicShowcasePhones(
  rawPhones: unknown,
  slides: PublicHeroShowcaseSlide[],
): PublicHeroShowcasePhonesConfig {
  const activeIds = slides.map((s) => s.id);
  const activeSet = new Set(activeIds);
  const obj =
    rawPhones && typeof rawPhones === 'object' && !Array.isArray(rawPhones)
      ? (rawPhones as Record<string, unknown>)
      : {};

  const used = new Set<string>();
  const pickSlot = (val: unknown): string => {
    const id = typeof val === 'string' ? val.trim() : '';
    if (id && activeSet.has(id) && !used.has(id)) {
      used.add(id);
      return id;
    }
    const next = activeIds.find((candidate) => !used.has(candidate));
    if (next) {
      used.add(next);
      return next;
    }
    return '';
  };

  return {
    front: pickSlot(obj.front),
    left: pickSlot(obj.left),
    right: pickSlot(obj.right),
    rotate: typeof obj.rotate === 'boolean' ? obj.rotate : true,
  };
}

const INDO_MONTHS = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
] as const;

const ALLOWED_EMBLEMS: ReadonlySet<string> = new Set<ShowcaseEmblemType>([
  'stars',
  'gunungan',
  'minang',
  'nocturne',
  'castle',
  'crown',
  'floral',
  'none',
]);

export function getFutureShowcaseDemoDate(
  targetMonthIdx: number,
  targetDay: number,
  dayName: 'MINGGU' | 'SABTU' = 'SABTU',
): string {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const currentDate = now.getDate();

  const isPast =
    currentMonth > targetMonthIdx ||
    (currentMonth === targetMonthIdx && currentDate >= targetDay);

  const year = isPast ? currentYear + 1 : currentYear;
  return `${dayName} · ${targetDay} ${INDO_MONTHS[targetMonthIdx]} ${year}`;
}

export function createDefaultPublicHeroShowcase(): PublicHeroShowcaseResponse {
  return {
    version: 1,
    autoSlideMs: 3500,
    showIndicators: true,
    slides: [
      {
        id: 'aetheria',
        themeCode: 'AETHERIA',
        name: 'Aetheria',
        badge: 'Celestial Fantasy',
        eyebrow: 'THE FIRST PAGE OF FOREVER',
        coupleNames: 'Rayyan & Kiara',
        dateStr: getFutureShowcaseDemoDate(9, 18, 'MINGGU'),
        locationStr: 'The Glass House, Plataran Hutan Kota',
        guestLabel: 'Kepada Yth.',
        guestTitle: 'Bapak / Ibu / Saudara/i',
        guestName: 'Tamu Undangan',
        ctaLabel: 'Buka Undangan',
        demoUrl: '/templates/aetheria/demo',
        bgImage: '/templates/aetheria/thumbnail.webp',
        hasArchPhoto: '/templates/aetheria/images/couple.webp',
        musicTitle: 'Aetheria Symphony',
        accentColor: '#d8b87e',
        emblemType: 'stars',
      },
      {
        id: 'sekar-kedaton',
        themeCode: 'SEKAR_KEDATON',
        name: 'Sekar Kedaton',
        badge: 'Traditional Javanese',
        eyebrow: 'UNDANGAN PERNIKAHAN ADAT JAWA',
        coupleNames: 'Laras & Bagas',
        dateStr: getFutureShowcaseDemoDate(5, 20, 'SABTU'),
        locationStr: 'Pendopo Agung Royal Ambarrukmo',
        guestLabel: 'Kepada Yth.',
        guestTitle: 'Bapak / Ibu / Saudara/i',
        guestName: 'Tamu Undangan',
        ctaLabel: 'Buka Undangan',
        demoUrl: '/templates/sekar-kedaton/demo',
        bgImage: '/templates/sekar-kedaton/thumbnail.webp',
        musicTitle: 'Gending Sekar Senja',
        accentColor: '#c9a84c',
        emblemType: 'gunungan',
      },
      {
        id: 'ranah-cinta',
        themeCode: 'RANAH_CINTA',
        name: 'Ranah Cinta',
        badge: 'Minang Traditional',
        eyebrow: 'UNDANGAN PERNIKAHAN MINANGKABAU',
        coupleNames: 'Salma & Fadli',
        dateStr: getFutureShowcaseDemoDate(10, 22, 'MINGGU'),
        locationStr: 'Balai Sarwono, Jakarta Selatan',
        guestLabel: 'Kepada Yth.',
        guestTitle: 'Bapak / Ibu / Saudara/i',
        guestName: 'Tamu Undangan',
        ctaLabel: 'Buka Undangan',
        demoUrl: '/templates/ranah-cinta/demo',
        bgImage: '/templates/ranah-cinta/thumbnail.webp',
        musicTitle: 'Saluang Ranah Kasih',
        accentColor: '#e0b84c',
        emblemType: 'minang',
      },
      {
        id: 'opaline-nocturne',
        themeCode: 'OPALINE_NOCTURNE',
        name: 'Opaline Nocturne',
        badge: 'Enchanted Woodland',
        eyebrow: 'THE WEDDING CELEBRATION',
        coupleNames: 'Danis & Althea',
        dateStr: getFutureShowcaseDemoDate(11, 12, 'SABTU'),
        locationStr: 'The Forest Glasshouse, Lembang',
        guestLabel: 'Kepada Yth.',
        guestTitle: 'Bapak / Ibu / Saudara/i',
        guestName: 'Tamu Undangan',
        ctaLabel: 'Buka Undangan',
        demoUrl: '/templates/opaline-nocturne/demo',
        bgImage: '/templates/opaline-nocturne/thumbnail.webp',
        musicTitle: 'Nocturne Romance',
        accentColor: '#e8c48a',
        emblemType: 'nocturne',
      },
    ],
  };
}

function isSafeClientUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (/["'()<>\\\s]/.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    return new URL(trimmed).protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolvePublicShowcaseImageUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/api-proxy')) return trimmed;
  if (/^\/api\/v1(\/templates\/assets\/[0-9a-f-]{36}\/file)$/i.test(trimmed)) {
    return `/api-proxy${trimmed.replace(/^\/api\/v1/i, '')}`;
  }
  if (
    /^\/(showcase|templates)\/assets\/[0-9a-f-]{36}\/file$/i.test(trimmed)
  ) {
    return `/api-proxy${trimmed}`;
  }
  return trimmed;
}

export function normalizePublicHeroShowcase(
  raw: unknown,
): PublicHeroShowcaseResponse {
  const defaults = createDefaultPublicHeroShowcase();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const autoSlideMs = Number.isFinite(Number(obj.autoSlideMs))
    ? Math.max(2000, Math.min(15000, Math.round(Number(obj.autoSlideMs))))
    : defaults.autoSlideMs;
  const showIndicators =
    typeof obj.showIndicators === 'boolean'
      ? obj.showIndicators
      : defaults.showIndicators;
  const version = Number.isFinite(Number(obj.version))
    ? Math.max(1, Math.round(Number(obj.version)))
    : 1;

  if (!Array.isArray(obj.slides) || obj.slides.length === 0) {
    return { ...defaults, version, autoSlideMs, showIndicators };
  }

  const validSlides: PublicHeroShowcaseSlide[] = obj.slides
    .filter(
      (s): s is Record<string, unknown> =>
        Boolean(s && typeof s === 'object' && s.isActive !== false),
    )
    .slice(0, 20)
    .map((s, idx) => {
      const emblem =
        typeof s.emblemType === 'string' && ALLOWED_EMBLEMS.has(s.emblemType)
          ? (s.emblemType as ShowcaseEmblemType)
          : 'stars';
      const color =
        typeof s.accentColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(s.accentColor.trim())
          ? s.accentColor.trim()
          : '#d8b87e';
      const arch =
        typeof s.hasArchPhoto === 'string' && isSafeClientUrl(s.hasArchPhoto)
          ? s.hasArchPhoto.trim()
          : undefined;

      return {
        id:
          typeof s.id === 'string' && s.id.trim()
            ? s.id.trim()
            : `slide-${idx + 1}`,
        themeCode:
          typeof s.themeCode === 'string' && s.themeCode.trim()
            ? s.themeCode.trim()
            : 'CUSTOM',
        name:
          typeof s.name === 'string' && s.name.trim()
            ? s.name.trim()
            : `Template ${idx + 1}`,
        badge:
          typeof s.badge === 'string' && s.badge.trim()
            ? s.badge.trim()
            : 'Exclusive Theme',
        eyebrow:
          typeof s.eyebrow === 'string'
            ? s.eyebrow
            : 'THE WEDDING CELEBRATION',
        coupleNames:
          typeof s.coupleNames === 'string' && s.coupleNames.trim()
            ? s.coupleNames.trim()
            : 'Laras & Bagas',
        dateStr:
          typeof s.dateStr === 'string' && s.dateStr.trim()
            ? s.dateStr.trim()
            : getFutureShowcaseDemoDate(5, 20, 'SABTU'),
        locationStr:
          typeof s.locationStr === 'string'
            ? s.locationStr
            : 'Jakarta, Indonesia',
        guestLabel:
          typeof s.guestLabel === 'string' && s.guestLabel.trim()
            ? s.guestLabel.trim()
            : 'Kepada Yth.',
        guestTitle:
          typeof s.guestTitle === 'string' && s.guestTitle.trim()
            ? s.guestTitle.trim()
            : 'Bapak / Ibu / Saudara/i',
        guestName:
          typeof s.guestName === 'string' && s.guestName.trim()
            ? s.guestName.trim()
            : 'Tamu Undangan',
        ctaLabel:
          typeof s.ctaLabel === 'string' && s.ctaLabel.trim()
            ? s.ctaLabel.trim()
            : 'Buka Undangan',
        demoUrl: isSafeClientUrl(s.demoUrl) ? s.demoUrl.trim() : '/templates',
        bgImage: isSafeClientUrl(s.bgImage)
          ? s.bgImage.trim()
          : '/templates/sekar-kedaton/thumbnail.webp',
        ...(arch ? { hasArchPhoto: arch } : {}),
        musicTitle:
          typeof s.musicTitle === 'string' && s.musicTitle.trim()
            ? s.musicTitle.trim()
            : 'Wedding Instrumental',
        accentColor: color,
        emblemType: emblem,
      };
    });

  if (validSlides.length === 0) {
    return { ...defaults, version, autoSlideMs, showIndicators };
  }

  return {
    version,
    autoSlideMs,
    showIndicators,
    slides: validSlides,
    phones: normalizePublicShowcasePhones(obj.phones, validSlides),
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt
      ? { updatedAt: obj.updatedAt }
      : {}),
  };
}

export async function fetchPublicHeroShowcase(): Promise<PublicHeroShowcaseResponse> {
  const isServer = typeof window === 'undefined';
  const url = isServer
    ? getInternalApiBaseUrl() + '/showcase/public/hero'
    : '/api-proxy/showcase/public/hero';

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return createDefaultPublicHeroShowcase();
    }
    const data = await res.json();
    return normalizePublicHeroShowcase(data);
  } catch {
    return createDefaultPublicHeroShowcase();
  }
}

export interface PublicStoryItem {
  id: string;
  sourceType: 'TESTIMONIAL' | 'CLIENT_REVIEW';
  coupleNames: string;
  subtitle: string;
  quote: string;
  rating: number | null;
  mediaType: 'none' | 'image' | 'video';
  imageUrl?: string | null;
  videoUrl?: string | null;
  posterUrl?: string | null;
  createdAt?: string;
}

export interface PublicStoriesResponse {
  summary: {
    totalCount: number;
    reviewCount: number;
    averageRating: number | null;
  };
  items: PublicStoryItem[];
}

export function createDefaultPublicStories(): PublicStoriesResponse {
  return {
    summary: {
      totalCount: 1,
      reviewCount: 0,
      averageRating: null,
    },
    items: [
      {
        id: 'default-rania-aditya',
        sourceType: 'TESTIMONIAL',
        coupleNames: 'Rania & Aditya',
        subtitle: 'Bandung · 2026',
        quote:
          'Yang kami terima bukan hanya undangan yang cantik. Alurnya rapi, respons timnya cepat, dan semua tamu bisa menggunakannya tanpa bingung.',
        rating: null,
        mediaType: 'none',
      },
    ],
  };
}

export function extractYouTubeVideoId(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v');
        return v && /^[A-Za-z0-9_-]{6,20}$/.test(v) ? v : null;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'shorts' || parts[0] === 'embed') &&
        parts[1] &&
        /^[A-Za-z0-9_-]{6,20}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function deriveCoupleInitials(coupleNames: string): string {
  const words = (coupleNames || '')
    .replace(/&|\bdan\b|\band\b/gi, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z]/g, ''))
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return 'IR';
}

export async function fetchPublicStories(): Promise<PublicStoriesResponse> {
  const isServer = typeof window === 'undefined';
  const url = isServer
    ? getInternalApiBaseUrl() + '/showcase/public/stories'
    : '/api-proxy/showcase/public/stories';

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return createDefaultPublicStories();
    }
    const raw = (await res.json()) as Partial<PublicStoriesResponse>;
    if (!raw || !Array.isArray(raw.items) || raw.items.length === 0) {
      return createDefaultPublicStories();
    }
    return {
      summary: {
        totalCount: Number(raw.summary?.totalCount ?? raw.items.length),
        reviewCount: Number(raw.summary?.reviewCount ?? 0),
        averageRating:
          typeof raw.summary?.averageRating === 'number'
            ? raw.summary.averageRating
            : null,
      },
      items: raw.items,
    };
  } catch {
    return createDefaultPublicStories();
  }
}
