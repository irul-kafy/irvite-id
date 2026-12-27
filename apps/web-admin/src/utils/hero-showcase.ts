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

export const EMBLEM_LABELS: Record<ShowcaseEmblemType, string> = {
  stars: 'Bintang Celestial (Aetheria)',
  gunungan: 'Gunungan Jawa (Sekar Kedaton)',
  minang: 'Rumah Gadang (Ranah Cinta)',
  nocturne: 'Lingkar Bulan (Opaline Nocturne)',
  castle: 'Kastil Dongeng (Fairytale)',
  crown: 'Mahkota Royal (Royal Velvet)',
  floral: 'Bunga Bali / Taman (Swarga Dewata)',
  none: 'Tanpa Emblem (Polos / Fokus Foto)',
};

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

export interface ShowcasePresetOption {
  key: string;
  label: string;
  subtitle: string;
  buildSlide: (order: number) => HeroShowcaseSlide;
}

export const SHOWCASE_PRESET_LIBRARY: ShowcasePresetOption[] = [
  {
    key: 'sekar-kedaton',
    label: 'Sekar Kedaton',
    subtitle: 'Adat Jawa Klasik',
    buildSlide: (order) => ({
      ...createDefaultHeroShowcaseSlides()[1],
      id: generateClientSlideId('sekar-kedaton'),
      order,
    }),
  },
  {
    key: 'aetheria',
    label: 'Aetheria',
    subtitle: 'Celestial Fantasy + Arch Photo',
    buildSlide: (order) => ({
      ...createDefaultHeroShowcaseSlides()[0],
      id: generateClientSlideId('aetheria'),
      order,
    }),
  },
  {
    key: 'ranah-cinta',
    label: 'Ranah Cinta',
    subtitle: 'Adat Minangkabau',
    buildSlide: (order) => ({
      ...createDefaultHeroShowcaseSlides()[2],
      id: generateClientSlideId('ranah-cinta'),
      order,
    }),
  },
  {
    key: 'opaline-nocturne',
    label: 'Opaline Nocturne',
    subtitle: 'Enchanted Woodland',
    buildSlide: (order) => ({
      ...createDefaultHeroShowcaseSlides()[3],
      id: generateClientSlideId('opaline-nocturne'),
      order,
    }),
  },
  {
    key: 'royal-velvet',
    label: 'Royal Velvet',
    subtitle: 'Luxury Ballroom',
    buildSlide: (order) => ({
      id: generateClientSlideId('royal-velvet'),
      isActive: true,
      order,
      themeCode: 'ROYAL_VELVET',
      name: 'Royal Velvet',
      badge: 'Luxury Ballroom',
      eyebrow: 'THE ROYAL WEDDING CELEBRATION',
      coupleNames: 'Adrian & Clarissa',
      dateMode: 'auto',
      autoMonthIdx: 7,
      autoDay: 15,
      autoDayName: 'SABTU',
      dateStr: getFutureDemoDate(7, 15, 'SABTU'),
      locationStr: 'Grand Ballroom Hotel Mulia Senayan',
      guestLabel: 'Kepada Yth.',
      guestTitle: 'Bapak / Ibu / Saudara/i',
      guestName: 'Tamu Undangan',
      ctaLabel: 'Buka Undangan',
      demoUrl: '/templates/royal-velvet/demo',
      bgImage: '/templates/royal-velvet/thumbnail.webp',
      musicTitle: 'Velvet Waltz',
      accentColor: '#e5c17b',
      emblemType: 'crown',
    }),
  },
  {
    key: 'swarga-dewata',
    label: 'Swarga Dewata',
    subtitle: 'Balinese Heritage',
    buildSlide: (order) => ({
      id: generateClientSlideId('swarga-dewata'),
      isActive: true,
      order,
      themeCode: 'SWARGA_DEWATA',
      name: 'Swarga Dewata',
      badge: 'Balinese Heritage',
      eyebrow: 'PAWIWAHAN · UNDANGAN ADAT BALI',
      coupleNames: 'Bagus & Ayu',
      dateMode: 'auto',
      autoMonthIdx: 8,
      autoDay: 19,
      autoDayName: 'SABTU',
      dateStr: getFutureDemoDate(8, 19, 'SABTU'),
      locationStr: 'Tirtha Uluwatu, Bali',
      guestLabel: 'Kepada Yth.',
      guestTitle: 'Bapak / Ibu / Saudara/i',
      guestName: 'Tamu Undangan',
      ctaLabel: 'Buka Undangan',
      demoUrl: '/templates/swarga-dewata/demo',
      bgImage: '/templates/swarga-dewata/thumbnail.webp',
      musicTitle: 'Rindik Swarga',
      accentColor: '#d4af37',
      emblemType: 'floral',
    }),
  },
  {
    key: 'fairytale-castle',
    label: 'Fairytale Castle',
    subtitle: 'Storybook Kingdom',
    buildSlide: (order) => ({
      id: generateClientSlideId('fairytale-castle'),
      isActive: true,
      order,
      themeCode: 'FAIRYTALE_CASTLE',
      name: 'Fairytale Castle',
      badge: 'Storybook Romance',
      eyebrow: 'ONCE UPON A ROYAL FOREVER',
      coupleNames: 'Arthur & Elena',
      dateMode: 'auto',
      autoMonthIdx: 6,
      autoDay: 24,
      autoDayName: 'SABTU',
      dateStr: getFutureDemoDate(6, 24, 'SABTU'),
      locationStr: 'The Royal Glass Pavilion, Bandung',
      guestLabel: 'Kepada Yth.',
      guestTitle: 'Bapak / Ibu / Saudara/i',
      guestName: 'Tamu Undangan',
      ctaLabel: 'Buka Undangan',
      demoUrl: '/templates',
      bgImage: '/templates/aetheria/thumbnail.webp',
      musicTitle: 'Once Upon a Dream',
      accentColor: '#e8c48a',
      emblemType: 'castle',
    }),
  },
  {
    key: 'custom-blank',
    label: 'Slide Custom Baru',
    subtitle: 'Atur bebas dari awal / foto klien',
    buildSlide: (order) => ({
      id: generateClientSlideId('custom'),
      isActive: true,
      order,
      themeCode: 'CUSTOM',
      name: 'Highlight Klien',
      badge: 'Client Showcase',
      eyebrow: 'THE WEDDING OF',
      coupleNames: 'Romeo & Juliet',
      dateMode: 'auto',
      autoMonthIdx: 5,
      autoDay: 20,
      autoDayName: 'SABTU',
      dateStr: getFutureDemoDate(5, 20, 'SABTU'),
      locationStr: 'Jakarta, Indonesia',
      guestLabel: 'Kepada Yth.',
      guestTitle: 'Bapak / Ibu / Saudara/i',
      guestName: 'Tamu Undangan',
      ctaLabel: 'Buka Undangan',
      demoUrl: '/templates',
      bgImage: '/templates/sekar-kedaton/thumbnail.webp',
      musicTitle: 'Wedding Instrumental',
      accentColor: '#d8b87e',
      emblemType: 'stars',
    }),
  },
];

export const BUILT_IN_THUMBNAIL_CHOICES: ReadonlyArray<{
  label: string;
  url: string;
}> = [
    { label: 'Aetheria Thumbnail', url: '/templates/aetheria/thumbnail.webp' },
    {
      label: 'Sekar Kedaton Thumbnail',
      url: '/templates/sekar-kedaton/thumbnail.webp',
    },
    {
      label: 'Ranah Cinta Thumbnail',
      url: '/templates/ranah-cinta/thumbnail.webp',
    },
    {
      label: 'Opaline Nocturne Thumbnail',
      url: '/templates/opaline-nocturne/thumbnail.webp',
    },
    {
      label: 'Royal Velvet Thumbnail',
      url: '/templates/royal-velvet/thumbnail.webp',
    },
    {
      label: 'Swarga Dewata Thumbnail',
      url: '/templates/swarga-dewata/thumbnail.webp',
    },
  ];

export const LUXURY_ACCENT_SWATCHES = [
  '#d8b87e',
  '#c9a84c',
  '#e0b84c',
  '#e8c48a',
  '#d4af37',
  '#f0d5a8',
  '#b89b72',
  '#e2a9be',
] as const;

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
    autoSlideMs: 3500,
    showIndicators: true,
    slides,
    phones: normalizeHeroShowcasePhones(undefined, slides),
  };
}

export function normalizeHeroShowcaseConfig(
  raw: unknown,
): HeroShowcaseConfigData {
  const defaults = createDefaultHeroShowcaseConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const autoSlideMs = Number.isFinite(Number(obj.autoSlideMs))
    ? Math.max(2000, Math.min(15000, Math.round(Number(obj.autoSlideMs))))
    : 3500;
  const showIndicators =
    typeof obj.showIndicators === 'boolean' ? obj.showIndicators : true;
  const version = Number.isFinite(Number(obj.version))
    ? Math.max(1, Math.round(Number(obj.version)))
    : 1;

  if (!Array.isArray(obj.slides) || obj.slides.length === 0) {
    return { ...defaults, version, autoSlideMs, showIndicators };
  }

  const slides: HeroShowcaseSlide[] = obj.slides
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .slice(0, 20)
    .map((s, idx) => {
      const dateMode: 'auto' | 'custom' =
        s.dateMode === 'custom' ? 'custom' : 'auto';
      const autoMonthIdx = Number.isFinite(Number(s.autoMonthIdx))
        ? Math.max(0, Math.min(11, Math.round(Number(s.autoMonthIdx))))
        : 5;
      const autoDay = Number.isFinite(Number(s.autoDay))
        ? Math.max(1, Math.min(31, Math.round(Number(s.autoDay))))
        : 20;
      const dayRaw =
        typeof s.autoDayName === 'string'
          ? s.autoDayName.trim().toUpperCase()
          : 'SABTU';
      const autoDayName: ShowcaseDayName = (
        ALLOWED_SHOWCASE_DAYS as readonly string[]
      ).includes(dayRaw)
        ? (dayRaw as ShowcaseDayName)
        : 'SABTU';

      const emblemRaw = typeof s.emblemType === 'string' ? s.emblemType : 'stars';
      const emblemType: ShowcaseEmblemType = (
        ALLOWED_SHOWCASE_EMBLEMS as readonly string[]
      ).includes(emblemRaw)
        ? (emblemRaw as ShowcaseEmblemType)
        : 'stars';

      const rawColor =
        typeof s.accentColor === 'string' ? s.accentColor.trim() : '#d8b87e';
      const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawColor)
        ? rawColor.toLowerCase()
        : '#d8b87e';

      const rawArch =
        typeof s.hasArchPhoto === 'string' ? s.hasArchPhoto.trim() : '';

      return {
        id:
          typeof s.id === 'string' && s.id.trim()
            ? s.id.trim()
            : `slide-${idx + 1}`,
        isActive: typeof s.isActive === 'boolean' ? s.isActive : true,
        order: Number.isFinite(Number(s.order)) ? Number(s.order) : idx,
        themeCode:
          typeof s.themeCode === 'string' && s.themeCode.trim()
            ? s.themeCode.trim()
            : 'CUSTOM',
        name:
          typeof s.name === 'string' && s.name.trim()
            ? s.name
            : `Template ${idx + 1}`,
        badge:
          typeof s.badge === 'string' ? s.badge : 'Exclusive Theme',
        eyebrow:
          typeof s.eyebrow === 'string'
            ? s.eyebrow
            : 'THE WEDDING CELEBRATION',
        coupleNames:
          typeof s.coupleNames === 'string' && s.coupleNames.trim()
            ? s.coupleNames
            : 'Nama & Pasangan',
        dateMode,
        autoMonthIdx,
        autoDay,
        autoDayName,
        dateStr:
          typeof s.dateStr === 'string' && s.dateStr.trim()
            ? s.dateStr
            : getFutureDemoDate(autoMonthIdx, autoDay, autoDayName),
        locationStr:
          typeof s.locationStr === 'string'
            ? s.locationStr
            : 'Jakarta, Indonesia',
        guestLabel:
          typeof s.guestLabel === 'string' && s.guestLabel.trim()
            ? s.guestLabel
            : 'Kepada Yth.',
        guestTitle:
          typeof s.guestTitle === 'string' && s.guestTitle.trim()
            ? s.guestTitle
            : 'Bapak / Ibu / Saudara/i',
        guestName:
          typeof s.guestName === 'string' && s.guestName.trim()
            ? s.guestName
            : 'Tamu Undangan',
        ctaLabel:
          typeof s.ctaLabel === 'string' && s.ctaLabel.trim()
            ? s.ctaLabel
            : 'Buka Undangan',
        demoUrl:
          typeof s.demoUrl === 'string' && s.demoUrl.trim()
            ? s.demoUrl.trim()
            : '/templates',
        bgImage:
          typeof s.bgImage === 'string' && s.bgImage.trim()
            ? s.bgImage.trim()
            : '/templates/sekar-kedaton/thumbnail.webp',
        ...(rawArch ? { hasArchPhoto: rawArch } : {}),
        musicTitle:
          typeof s.musicTitle === 'string'
            ? s.musicTitle
            : 'Romantic Instrumental',
        accentColor,
        emblemType,
      };
    });

  if (slides.length === 0) {
    return { ...defaults, version, autoSlideMs, showIndicators };
  }

  slides.sort((a, b) => a.order - b.order);
  const reindexed = slides.map((s, idx) => ({ ...s, order: idx }));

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

let clientSlideSeq = 0;

export function generateClientSlideId(prefix = 'slide'): string {
  clientSlideSeq += 1;
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : String(clientSlideSeq);
  return `${prefix}-${rand}`;
}

export function resolveAdminShowcaseImageUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  const showcaseMatch = trimmed.match(
    /^\/showcase\/assets\/([0-9a-f-]{36})\/file$/i,
  );
  if (showcaseMatch) {
    return `/api/showcase/assets/${showcaseMatch[1]}`;
  }
  const templateMatch = trimmed.match(
    /^\/templates\/assets\/([0-9a-f-]{36})\/file$/i,
  );
  if (templateMatch) {
    return `/api/template-assets/${templateMatch[1]}`;
  }
  return trimmed;
}

export function resolveDisplayDate(slide: HeroShowcaseSlide): string {
  if (slide.dateMode === 'auto') {
    return getFutureDemoDate(
      slide.autoMonthIdx,
      slide.autoDay,
      slide.autoDayName,
    );
  }
  return slide.dateStr || getFutureDemoDate(5, 20, 'SABTU');
}
