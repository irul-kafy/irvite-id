import { BadRequestException } from '@nestjs/common';

export const ALLOWED_SHOWCASE_EMBLEMS = [
  'stars',
  'gunungan',
  'minang',
  'nocturne',
  'castle',
  'crown',
  'floral',
  'none',
] as const;

export type ShowcaseEmblemType = (typeof ALLOWED_SHOWCASE_EMBLEMS)[number];

export const ALLOWED_SHOWCASE_DAYS = [
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
  'MINGGU',
] as const;

export type ShowcaseDayName = (typeof ALLOWED_SHOWCASE_DAYS)[number];

export const INDO_MONTHS = [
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

export const MAX_SHOWCASE_SLIDES = 20;
export const DEFAULT_AUTO_SLIDE_MS = 3500;
export const MIN_AUTO_SLIDE_MS = 2000;
export const MAX_AUTO_SLIDE_MS = 15000;

export interface HeroShowcaseSlide {
  id: string;
  isActive: boolean;
  order: number;
  themeCode: string;
  name: string;
  badge: string;
  eyebrow: string;
  coupleNames: string;
  dateMode: 'auto' | 'custom';
  autoMonthIdx: number;
  autoDay: number;
  autoDayName: ShowcaseDayName;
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

export interface HeroShowcasePhonesConfig {
  front: string;
  left: string;
  right: string;
  rotate: boolean;
}

export interface HeroShowcaseConfigData {
  version: number;
  autoSlideMs: number;
  showIndicators: boolean;
  slides: HeroShowcaseSlide[];
  phones?: HeroShowcasePhonesConfig;
  updatedAt?: string;
}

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

export interface PublicHeroShowcaseResponse {
  version: number;
  autoSlideMs: number;
  showIndicators: boolean;
  slides: PublicHeroShowcaseSlide[];
  phones?: HeroShowcasePhonesConfig;
  updatedAt?: string;
}

export function getFutureDemoDate(
  targetMonthIdx: number,
  targetDay: number,
  dayName: ShowcaseDayName = 'SABTU',
  now: Date = new Date(),
): string {
  const safeMonth = Math.max(0, Math.min(11, Math.floor(targetMonthIdx || 0)));
  const safeDay = Math.max(1, Math.min(31, Math.floor(targetDay || 1)));
  const safeDayName = ALLOWED_SHOWCASE_DAYS.includes(dayName)
    ? dayName
    : 'SABTU';

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const currentDate = now.getDate();

  const isPast =
    currentMonth > safeMonth ||
    (currentMonth === safeMonth && currentDate >= safeDay);

  const year = isPast ? currentYear + 1 : currentYear;
  return `${safeDayName} · ${safeDay} ${INDO_MONTHS[safeMonth]} ${year}`;
}

export function createDefaultHeroShowcaseSlides(): HeroShowcaseSlide[] {
  return [
    {
      id: 'aetheria',
      isActive: true,
      order: 0,
      themeCode: 'AETHERIA',
      name: 'Aetheria',
      badge: 'Celestial Fantasy',
      eyebrow: 'THE FIRST PAGE OF FOREVER',
      coupleNames: 'Rayyan & Kiara',
      dateMode: 'auto',
      autoMonthIdx: 9,
      autoDay: 18,
      autoDayName: 'MINGGU',
      dateStr: getFutureDemoDate(9, 18, 'MINGGU'),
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
      isActive: true,
      order: 1,
      themeCode: 'SEKAR_KEDATON',
      name: 'Sekar Kedaton',
      badge: 'Traditional Javanese',
      eyebrow: 'UNDANGAN PERNIKAHAN ADAT JAWA',
      coupleNames: 'Laras & Bagas',
      dateMode: 'auto',
      autoMonthIdx: 5,
      autoDay: 20,
      autoDayName: 'SABTU',
      dateStr: getFutureDemoDate(5, 20, 'SABTU'),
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
      isActive: true,
      order: 2,
      themeCode: 'RANAH_CINTA',
      name: 'Ranah Cinta',
      badge: 'Minang Traditional',
      eyebrow: 'UNDANGAN PERNIKAHAN MINANGKABAU',
      coupleNames: 'Salma & Fadli',
      dateMode: 'auto',
      autoMonthIdx: 10,
      autoDay: 22,
      autoDayName: 'MINGGU',
      dateStr: getFutureDemoDate(10, 22, 'MINGGU'),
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
      isActive: true,
      order: 3,
      themeCode: 'OPALINE_NOCTURNE',
      name: 'Opaline Nocturne',
      badge: 'Enchanted Woodland',
      eyebrow: 'THE WEDDING CELEBRATION',
      coupleNames: 'Danis & Althea',
      dateMode: 'auto',
      autoMonthIdx: 11,
      autoDay: 12,
      autoDayName: 'SABTU',
      dateStr: getFutureDemoDate(11, 12, 'SABTU'),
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
  ];
}

export function normalizeHeroShowcasePhones(
  rawPhones: unknown,
  slides: HeroShowcaseSlide[],
): HeroShowcasePhonesConfig {
  const activeIds = slides
    .filter((s) => s.isActive)
    .sort((a, b) => a.order - b.order)
    .map((s) => s.id);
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

export function createDefaultHeroShowcaseConfig(): HeroShowcaseConfigData {
  const slides = createDefaultHeroShowcaseSlides();
  return {
    version: 1,
    autoSlideMs: DEFAULT_AUTO_SLIDE_MS,
    showIndicators: true,
    slides,
    phones: normalizeHeroShowcasePhones(undefined, slides),
  };
}

function hasControlCharacters(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if ((code >= 0 && code <= 31) || code === 127) {
      return true;
    }
  }
  return false;
}

function stripControlCharacters(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if ((code >= 0 && code <= 31) || code === 127) continue;
    out += str[i];
  }
  return out;
}

export function isSafeShowcaseUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (hasControlCharacters(trimmed)) return false;
  if (/["'()<>\\\s]/.test(trimmed)) return false;

  // Relative path starting with single '/' (not protocol-relative '//')
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeHexColor(
  raw: unknown,
  fallback = '#d8b87e',
): { valid: boolean; value: string } {
  if (typeof raw !== 'string') {
    return { valid: false, value: fallback };
  }
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return { valid: true, value: trimmed.toLowerCase() };
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return { valid: true, value: `#${r}${r}${g}${g}${b}${b}`.toLowerCase() };
  }
  return { valid: false, value: fallback };
}

function clampNumber(
  val: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = stripControlCharacters(raw).trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function sanitizeSlugId(raw: unknown, index: number): string {
  if (typeof raw === 'string') {
    const cleaned = raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64);
    if (cleaned) return cleaned;
  }
  return `slide-${index + 1}`;
}

export function normalizeHeroShowcaseSlide(
  raw: unknown,
  index: number,
): HeroShowcaseSlide | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const id = sanitizeSlugId(obj.id, index);
  const name = sanitizeText(obj.name, 80, `Template ${index + 1}`);
  const coupleNames = sanitizeText(obj.coupleNames, 80, 'Nama & Pasangan');
  const demoUrl = isSafeShowcaseUrl(obj.demoUrl)
    ? String(obj.demoUrl).trim()
    : '/templates';
  const bgImage = isSafeShowcaseUrl(obj.bgImage)
    ? String(obj.bgImage).trim()
    : '/templates/sekar-kedaton/thumbnail.webp';

  const rawArch =
    typeof obj.hasArchPhoto === 'string' ? obj.hasArchPhoto.trim() : '';
  const hasArchPhoto =
    rawArch && isSafeShowcaseUrl(rawArch) ? rawArch : undefined;

  const emblemRaw =
    typeof obj.emblemType === 'string' ? obj.emblemType.trim() : '';
  const emblemType: ShowcaseEmblemType = (
    ALLOWED_SHOWCASE_EMBLEMS as readonly string[]
  ).includes(emblemRaw)
    ? (emblemRaw as ShowcaseEmblemType)
    : 'stars';

  const dateMode: 'auto' | 'custom' =
    obj.dateMode === 'custom' ? 'custom' : 'auto';
  const autoMonthIdx = clampNumber(obj.autoMonthIdx, 0, 11, 5);
  const autoDay = clampNumber(obj.autoDay, 1, 31, 20);
  const dayRaw =
    typeof obj.autoDayName === 'string'
      ? obj.autoDayName.trim().toUpperCase()
      : 'SABTU';
  const autoDayName: ShowcaseDayName = (
    ALLOWED_SHOWCASE_DAYS as readonly string[]
  ).includes(dayRaw)
    ? (dayRaw as ShowcaseDayName)
    : 'SABTU';

  const computedAutoDate = getFutureDemoDate(
    autoMonthIdx,
    autoDay,
    autoDayName,
  );
  const dateStr =
    dateMode === 'custom'
      ? sanitizeText(obj.dateStr, 80, computedAutoDate)
      : sanitizeText(obj.dateStr, 80, computedAutoDate);

  const colorRes = normalizeHexColor(obj.accentColor, '#d8b87e');

  return {
    id,
    isActive: typeof obj.isActive === 'boolean' ? obj.isActive : true,
    order: clampNumber(obj.order, 0, 999, index),
    themeCode: sanitizeText(obj.themeCode, 60, 'CUSTOM').toUpperCase(),
    name,
    badge: sanitizeText(obj.badge, 60, 'Exclusive Theme'),
    eyebrow: sanitizeText(obj.eyebrow, 100, 'THE WEDDING CELEBRATION'),
    coupleNames,
    dateMode,
    autoMonthIdx,
    autoDay,
    autoDayName,
    dateStr,
    locationStr: sanitizeText(obj.locationStr, 120, 'Jakarta, Indonesia'),
    guestLabel: sanitizeText(obj.guestLabel, 40, 'Kepada Yth.'),
    guestTitle: sanitizeText(obj.guestTitle, 60, 'Bapak / Ibu / Saudara/i'),
    guestName: sanitizeText(obj.guestName, 60, 'Tamu Undangan'),
    ctaLabel: sanitizeText(obj.ctaLabel, 40, 'Buka Undangan'),
    demoUrl,
    bgImage,
    ...(hasArchPhoto ? { hasArchPhoto } : {}),
    musicTitle: sanitizeText(obj.musicTitle, 80, 'Romantic Instrumental'),
    accentColor: colorRes.value,
    emblemType,
  };
}

export function normalizeHeroShowcaseConfig(
  raw: unknown,
): HeroShowcaseConfigData {
  const defaults = createDefaultHeroShowcaseConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const autoSlideMs = clampNumber(
    obj.autoSlideMs,
    MIN_AUTO_SLIDE_MS,
    MAX_AUTO_SLIDE_MS,
    DEFAULT_AUTO_SLIDE_MS,
  );
  const showIndicators =
    typeof obj.showIndicators === 'boolean' ? obj.showIndicators : true;
  const version = clampNumber(obj.version, 1, 1_000_000, 1);

  if (!Array.isArray(obj.slides) || obj.slides.length === 0) {
    return {
      ...defaults,
      version,
      autoSlideMs,
      showIndicators,
    };
  }

  const seenIds = new Set<string>();
  const normalizedSlides: HeroShowcaseSlide[] = [];

  for (let i = 0; i < Math.min(obj.slides.length, MAX_SHOWCASE_SLIDES); i++) {
    const slide = normalizeHeroShowcaseSlide(obj.slides[i], i);
    if (!slide) continue;
    let uniqueId = slide.id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${slide.id}-${suffix++}`;
    }
    seenIds.add(uniqueId);
    normalizedSlides.push({ ...slide, id: uniqueId });
  }

  if (normalizedSlides.length === 0) {
    return {
      ...defaults,
      version,
      autoSlideMs,
      showIndicators,
    };
  }

  normalizedSlides.sort((a, b) => a.order - b.order);
  const reindexed = normalizedSlides.map((s, idx) => ({ ...s, order: idx }));

  return {
    version,
    autoSlideMs,
    showIndicators,
    slides: reindexed,
    phones: normalizeHeroShowcasePhones(obj.phones, reindexed),
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt
      ? { updatedAt: obj.updatedAt }
      : {}),
  };
}

export function validateAndNormalizeHeroShowcaseConfig(
  raw: unknown,
): HeroShowcaseConfigData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException('Format konfigurasi showcase tidak valid.');
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.slides) || obj.slides.length === 0) {
    throw new BadRequestException(
      'Daftar slide showcase tidak boleh kosong (minimal 1 slide).',
    );
  }

  if (obj.slides.length > MAX_SHOWCASE_SLIDES) {
    throw new BadRequestException(
      `Maksimal jumlah slide showcase adalah ${MAX_SHOWCASE_SLIDES} slide.`,
    );
  }

  if (obj.autoSlideMs !== undefined) {
    const ms = Number(obj.autoSlideMs);
    if (
      !Number.isFinite(ms) ||
      ms < MIN_AUTO_SLIDE_MS ||
      ms > MAX_AUTO_SLIDE_MS
    ) {
      throw new BadRequestException(
        `Durasi auto-slide harus di antara ${MIN_AUTO_SLIDE_MS}ms hingga ${MAX_AUTO_SLIDE_MS}ms.`,
      );
    }
  }

  for (let i = 0; i < obj.slides.length; i++) {
    const item: unknown = obj.slides[i];
    const labelIdx = `Slide #${i + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new BadRequestException(
        `${labelIdx} memiliki format objek tidak valid.`,
      );
    }
    const s = item as Record<string, unknown>;

    if (typeof s.name !== 'string' || !s.name.trim()) {
      throw new BadRequestException(`${labelIdx}: Nama template wajib diisi.`);
    }
    if (typeof s.coupleNames !== 'string' || !s.coupleNames.trim()) {
      throw new BadRequestException(`${labelIdx}: Nama mempelai wajib diisi.`);
    }
    if (!isSafeShowcaseUrl(s.demoUrl)) {
      throw new BadRequestException(
        `${labelIdx}: Link demo tidak valid. Gunakan path relatif (/templates/...) atau URL https://.`,
      );
    }
    if (!isSafeShowcaseUrl(s.bgImage)) {
      throw new BadRequestException(
        `${labelIdx}: URL gambar background tidak valid. Gunakan path relatif (/...) atau URL https://.`,
      );
    }
    if (
      typeof s.hasArchPhoto === 'string' &&
      s.hasArchPhoto.trim() !== '' &&
      !isSafeShowcaseUrl(s.hasArchPhoto)
    ) {
      throw new BadRequestException(
        `${labelIdx}: URL foto bingkai lengkung (arch photo) tidak valid.`,
      );
    }
    if (s.accentColor !== undefined) {
      const hex = normalizeHexColor(s.accentColor);
      if (!hex.valid) {
        throw new BadRequestException(
          `${labelIdx}: Warna aksen harus berupa kode hex yang valid (contoh: #d8b87e).`,
        );
      }
    }
    if (
      s.emblemType !== undefined &&
      (typeof s.emblemType !== 'string' ||
        !(ALLOWED_SHOWCASE_EMBLEMS as readonly string[]).includes(s.emblemType))
    ) {
      const badVal =
        typeof s.emblemType === 'string' ? s.emblemType : 'invalid';
      throw new BadRequestException(
        `${labelIdx}: Tipe emblem "${badVal}" tidak dikenali.`,
      );
    }
    if (
      s.dateMode === 'custom' &&
      (typeof s.dateStr !== 'string' || !s.dateStr.trim())
    ) {
      throw new BadRequestException(
        `${labelIdx}: Teks tanggal wajib diisi jika menggunakan mode tanggal custom.`,
      );
    }
  }

  if (obj.phones !== undefined) {
    if (
      !obj.phones ||
      typeof obj.phones !== 'object' ||
      Array.isArray(obj.phones)
    ) {
      throw new BadRequestException('Format pengaturan 3 HP tidak valid.');
    }
    const p = obj.phones as Record<string, unknown>;
    const rawSlots = [p.front, p.left, p.right]
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
    const seenSlots = new Set<string>();
    for (const slotId of rawSlots) {
      if (seenSlots.has(slotId)) {
        throw new BadRequestException(
          'Satu slide tidak boleh dipakai untuk dua posisi HP sekaligus.',
        );
      }
      seenSlots.add(slotId);
    }
  }

  const normalized = normalizeHeroShowcaseConfig(raw);
  const activeCount = normalized.slides.filter((s) => s.isActive).length;
  if (activeCount === 0) {
    throw new BadRequestException(
      'Minimal harus ada 1 slide berstatus Aktif agar mockup Landing Page tidak kosong.',
    );
  }

  return normalized;
}

export function toPublicHeroShowcaseResponse(
  config: HeroShowcaseConfigData,
  now: Date = new Date(),
): PublicHeroShowcaseResponse {
  const activeSlides = config.slides
    .filter((s) => s.isActive)
    .sort((a, b) => a.order - b.order);

  const sourceSlides =
    activeSlides.length > 0 ? activeSlides : createDefaultHeroShowcaseSlides();

  const publicSlides: PublicHeroShowcaseSlide[] = sourceSlides.map((s) => ({
    id: s.id,
    themeCode: s.themeCode,
    name: s.name,
    badge: s.badge,
    eyebrow: s.eyebrow,
    coupleNames: s.coupleNames,
    dateStr:
      s.dateMode === 'auto'
        ? getFutureDemoDate(s.autoMonthIdx, s.autoDay, s.autoDayName, now)
        : s.dateStr,
    locationStr: s.locationStr,
    guestLabel: s.guestLabel || 'Kepada Yth.',
    guestTitle: s.guestTitle || 'Bapak / Ibu / Saudara/i',
    guestName: s.guestName || 'Tamu Undangan',
    ctaLabel: s.ctaLabel || 'Buka Undangan',
    demoUrl: s.demoUrl,
    bgImage: s.bgImage,
    ...(s.hasArchPhoto ? { hasArchPhoto: s.hasArchPhoto } : {}),
    musicTitle: s.musicTitle,
    accentColor: s.accentColor,
    emblemType: s.emblemType,
  }));

  const normalizedPhones = normalizeHeroShowcasePhones(
    config.phones,
    sourceSlides.map((s, idx) => ({
      id: s.id,
      isActive: true,
      order: idx,
    })) as HeroShowcaseSlide[],
  );

  return {
    version: config.version,
    autoSlideMs: config.autoSlideMs,
    showIndicators: config.showIndicators,
    slides: publicSlides,
    phones: normalizedPhones,
    ...(config.updatedAt ? { updatedAt: config.updatedAt } : {}),
  };
}
