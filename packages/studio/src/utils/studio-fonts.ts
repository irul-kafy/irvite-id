export interface StudioFontInfo {
  className: string;
  label: string;
  family: string;
}

export type StudioFontMap = Record<string, StudioFontInfo>;

export type StudioFontCategory =
  | 'kaligrafi'
  | 'serif'
  | 'modern'
  | 'estetik'
  | 'tulis_tangan'
  | 'arab';

export interface StudioFontCategoryOption {
  id: StudioFontCategory | 'all';
  label: string;
}

export const STUDIO_FONT_CATEGORIES: readonly StudioFontCategoryOption[] = [
  { id: 'all', label: 'Semua' },
  { id: 'kaligrafi', label: 'Kaligrafi' },
  { id: 'serif', label: 'Serif' },
  { id: 'modern', label: 'Modern' },
  { id: 'estetik', label: 'Estetik' },
  { id: 'tulis_tangan', label: 'Tulis Tangan' },
  { id: 'arab', label: 'Arab' },
] as const;

export interface StudioFontEntry {
  key: string;
  label: string;
  category: StudioFontCategory;
  fallback: string;
  family: string;
  googleSpec: string;
  isCore?: boolean;
  sampleText?: string;
}

type FontDef = readonly [
  key: string,
  label: string,
  category: StudioFontCategory,
  fallback: string,
  googleSpec: string,
  isCore?: boolean,
  sampleText?: string,
];

const ARABIC_SAMPLE = 'بسم الله الرحمن الرحيم';

const FONT_DEFS: readonly FontDef[] = [
  // ── 24 Kaligrafi / Sambung ──
  ['GREAT_VIBES', 'Great Vibes', 'kaligrafi', 'cursive', 'Great+Vibes'],
  ['ALEX_BRUSH', 'Alex Brush', 'kaligrafi', 'cursive', 'Alex+Brush'],
  ['ALLURA', 'Allura', 'kaligrafi', 'cursive', 'Allura'],
  ['PINYON_SCRIPT', 'Pinyon Script', 'kaligrafi', 'cursive', 'Pinyon+Script'],
  ['SACRAMENTO', 'Sacramento', 'kaligrafi', 'cursive', 'Sacramento'],
  ['DANCING_SCRIPT', 'Dancing Script', 'kaligrafi', 'cursive', 'Dancing+Script:wght@400;600;700'],
  ['PARISIENNE', 'Parisienne', 'kaligrafi', 'cursive', 'Parisienne'],
  ['TANGERINE', 'Tangerine', 'kaligrafi', 'cursive', 'Tangerine:wght@400;700'],
  ['ITALIANNO', 'Italianno', 'kaligrafi', 'cursive', 'Italianno'],
  ['PETIT_FORMAL_SCRIPT', 'Petit Formal Script', 'kaligrafi', 'cursive', 'Petit+Formal+Script'],
  ['ROCHESTER', 'Rochester', 'kaligrafi', 'cursive', 'Rochester'],
  ['HERR_VON_MUELLERHOFF', 'Herr Von Muellerhoff', 'kaligrafi', 'cursive', 'Herr+Von+Muellerhoff'],
  ['MARCK_SCRIPT', 'Marck Script', 'kaligrafi', 'cursive', 'Marck+Script'],
  ['SATISFY', 'Satisfy', 'kaligrafi', 'cursive', 'Satisfy'],
  ['PACIFICO', 'Pacifico', 'kaligrafi', 'cursive', 'Pacifico'],
  ['KAUSHAN_SCRIPT', 'Kaushan Script', 'kaligrafi', 'cursive', 'Kaushan+Script'],
  ['COURGETTE', 'Courgette', 'kaligrafi', 'cursive', 'Courgette'],
  ['YELLOWTAIL', 'Yellowtail', 'kaligrafi', 'cursive', 'Yellowtail'],
  ['COOKIE', 'Cookie', 'kaligrafi', 'cursive', 'Cookie'],
  ['BILBO_SWASH_CAPS', 'Bilbo Swash Caps', 'kaligrafi', 'cursive', 'Bilbo+Swash+Caps'],
  ['RUTHIE', 'Ruthie', 'kaligrafi', 'cursive', 'Ruthie'],
  ['ARIZONIA', 'Arizonia', 'kaligrafi', 'cursive', 'Arizonia'],
  ['QWIGLEY', 'Qwigley', 'kaligrafi', 'cursive', 'Qwigley'],
  ['MRS_SAINT_DELAFIELD', 'Mrs Saint Delafield', 'kaligrafi', 'cursive', 'Mrs+Saint+Delafield'],

  // ── 24 Serif Elegan / Mewah ──
  ['PLAYFAIR_DISPLAY', 'Playfair Display', 'serif', 'Georgia, serif', 'Playfair+Display:ital,wght@0,400;0,600;0,700;1,400', true],
  ['LORA', 'Lora', 'serif', 'Georgia, serif', 'Lora:ital,wght@0,400;0,600;0,700;1,400', true],
  ['CORMORANT_GARAMOND', 'Cormorant Garamond', 'serif', 'Georgia, serif', 'Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400'],
  ['CINZEL', 'Cinzel', 'serif', 'Georgia, serif', 'Cinzel:wght@400;600;700'],
  ['CINZEL_DECORATIVE', 'Cinzel Decorative', 'serif', 'Georgia, serif', 'Cinzel+Decorative:wght@400;700'],
  ['BODONI_MODA', 'Bodoni Moda', 'serif', 'Georgia, serif', 'Bodoni+Moda:ital,wght@0,400;0,600;0,700;1,400'],
  ['INSTRUMENT_SERIF', 'Instrument Serif', 'serif', 'Georgia, serif', 'Instrument+Serif:ital@0;1'],
  ['LIBRE_BASKERVILLE', 'Libre Baskerville', 'serif', 'Georgia, serif', 'Libre+Baskerville:ital,wght@0,400;0,700;1,400'],
  ['EB_GARAMOND', 'EB Garamond', 'serif', 'Georgia, serif', 'EB+Garamond:ital,wght@0,400;0,600;0,700;1,400'],
  ['MERRIWEATHER', 'Merriweather', 'serif', 'Georgia, serif', 'Merriweather:ital,wght@0,400;0,700;1,400'],
  ['CRIMSON_PRO', 'Crimson Pro', 'serif', 'Georgia, serif', 'Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400'],
  ['SPECTRAL', 'Spectral', 'serif', 'Georgia, serif', 'Spectral:ital,wght@0,400;0,600;0,700;1,400'],
  ['CORMORANT', 'Cormorant', 'serif', 'Georgia, serif', 'Cormorant:ital,wght@0,400;0,600;0,700;1,400'],
  ['CARDO', 'Cardo', 'serif', 'Georgia, serif', 'Cardo:ital,wght@0,400;0,700;1,400'],
  ['PRATA', 'Prata', 'serif', 'Georgia, serif', 'Prata'],
  ['MARCELLUS', 'Marcellus', 'serif', 'Georgia, serif', 'Marcellus'],
  ['GILDA_DISPLAY', 'Gilda Display', 'serif', 'Georgia, serif', 'Gilda+Display'],
  ['BONA_NOVA', 'Bona Nova', 'serif', 'Georgia, serif', 'Bona+Nova:ital,wght@0,400;0,700;1,400'],
  ['FRAUNCES', 'Fraunces', 'serif', 'Georgia, serif', 'Fraunces:ital,wght@0,400;0,600;0,700;1,400'],
  ['NEWSREADER', 'Newsreader', 'serif', 'Georgia, serif', 'Newsreader:ital,wght@0,400;0,600;0,700;1,400'],
  ['DM_SERIF_DISPLAY', 'DM Serif Display', 'serif', 'Georgia, serif', 'DM+Serif+Display:ital@0;1'],
  ['YESEVA_ONE', 'Yeseva One', 'serif', 'Georgia, serif', 'Yeseva+One'],
  ['ABRIL_FATFACE', 'Abril Fatface', 'serif', 'Georgia, serif', 'Abril+Fatface'],
  ['VIDALOKA', 'Vidaloka', 'serif', 'Georgia, serif', 'Vidaloka'],

  // ── 22 Modern / Minimalis ──
  ['INTER', 'Inter', 'modern', 'system-ui, sans-serif', 'Inter:wght@400;500;600;700', true],
  ['MONTSERRAT', 'Montserrat', 'modern', 'system-ui, sans-serif', 'Montserrat:ital,wght@0,400;0,500;0,600;0,700;1,400', true],
  ['PLUS_JAKARTA_SANS', 'Plus Jakarta Sans', 'modern', 'system-ui, sans-serif', 'Plus+Jakarta+Sans:wght@400;500;600;700'],
  ['POPPINS', 'Poppins', 'modern', 'system-ui, sans-serif', 'Poppins:ital,wght@0,400;0,500;0,600;0,700;1,400'],
  ['DM_SANS', 'DM Sans', 'modern', 'system-ui, sans-serif', 'DM+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400'],
  ['QUICKSAND', 'Quicksand', 'modern', 'system-ui, sans-serif', 'Quicksand:wght@400;500;600;700'],
  ['JOSEFIN_SANS', 'Josefin Sans', 'modern', 'system-ui, sans-serif', 'Josefin+Sans:ital,wght@0,400;0,600;0,700;1,400'],
  ['RALEWAY', 'Raleway', 'modern', 'system-ui, sans-serif', 'Raleway:ital,wght@0,400;0,500;0,600;0,700;1,400'],
  ['NUNITO', 'Nunito', 'modern', 'system-ui, sans-serif', 'Nunito:ital,wght@0,400;0,600;0,700;1,400'],
  ['LATO', 'Lato', 'modern', 'system-ui, sans-serif', 'Lato:ital,wght@0,400;0,700;1,400'],
  ['OPEN_SANS', 'Open Sans', 'modern', 'system-ui, sans-serif', 'Open+Sans:ital,wght@0,400;0,600;0,700;1,400'],
  ['MANROPE', 'Manrope', 'modern', 'system-ui, sans-serif', 'Manrope:wght@400;500;600;700'],
  ['OUTFIT', 'Outfit', 'modern', 'system-ui, sans-serif', 'Outfit:wght@400;500;600;700'],
  ['URBANIST', 'Urbanist', 'modern', 'system-ui, sans-serif', 'Urbanist:ital,wght@0,400;0,500;0,600;0,700;1,400'],
  ['JOST', 'Jost', 'modern', 'system-ui, sans-serif', 'Jost:ital,wght@0,400;0,500;0,600;0,700;1,400'],
  ['WORK_SANS', 'Work Sans', 'modern', 'system-ui, sans-serif', 'Work+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400'],
  ['MULISH', 'Mulish', 'modern', 'system-ui, sans-serif', 'Mulish:ital,wght@0,400;0,600;0,700;1,400'],
  ['BARLOW', 'Barlow', 'modern', 'system-ui, sans-serif', 'Barlow:ital,wght@0,400;0,500;0,600;0,700;1,400'],
  ['FIGTREE', 'Figtree', 'modern', 'system-ui, sans-serif', 'Figtree:ital,wght@0,400;0,500;0,600;0,700;1,400'],
  ['LEXEND', 'Lexend', 'modern', 'system-ui, sans-serif', 'Lexend:wght@400;500;600;700'],
  ['TENOR_SANS', 'Tenor Sans', 'modern', 'system-ui, sans-serif', 'Tenor+Sans'],
  ['SYNE', 'Syne', 'modern', 'system-ui, sans-serif', 'Syne:wght@400;600;700'],

  // ── 14 Estetik / Editorial ──
  ['ITALIANA', 'Italiana', 'estetik', 'serif', 'Italiana'],
  ['POIRET_ONE', 'Poiret One', 'estetik', 'sans-serif', 'Poiret+One'],
  ['COMFORTAA', 'Comfortaa', 'estetik', 'sans-serif', 'Comfortaa:wght@400;600;700'],
  ['PHILOSOPHER', 'Philosopher', 'estetik', 'sans-serif', 'Philosopher:ital,wght@0,400;0,700;1,400'],
  ['BELLEFAIR', 'Bellefair', 'estetik', 'serif', 'Bellefair'],
  ['FORUM', 'Forum', 'estetik', 'serif', 'Forum'],
  ['VIAODA_LIBRE', 'Viaoda Libre', 'estetik', 'serif', 'Viaoda+Libre'],
  ['EL_MESSIRI', 'El Messiri', 'estetik', 'sans-serif', 'El+Messiri:wght@400;600;700'],
  ['UNNA', 'Unna', 'estetik', 'serif', 'Unna:ital,wght@0,400;0,700;1,400'],
  ['RUFINA', 'Rufina', 'estetik', 'serif', 'Rufina:wght@400;700'],
  ['ROZHA_ONE', 'Rozha One', 'estetik', 'serif', 'Rozha+One'],
  ['ANTIC_DIDONE', 'Antic Didone', 'estetik', 'serif', 'Antic+Didone'],
  ['ROSARIVO', 'Rosarivo', 'estetik', 'serif', 'Rosarivo:ital@0;1'],
  ['ALMENDRA', 'Almendra', 'estetik', 'serif', 'Almendra:ital,wght@0,400;0,700;1,400'],

  // ── 10 Tulisan Tangan Santai ──
  ['CAVEAT', 'Caveat', 'tulis_tangan', 'cursive', 'Caveat:wght@400;600;700'],
  ['SHADOWS_INTO_LIGHT', 'Shadows Into Light', 'tulis_tangan', 'cursive', 'Shadows+Into+Light'],
  ['INDIE_FLOWER', 'Indie Flower', 'tulis_tangan', 'cursive', 'Indie+Flower'],
  ['AMATIC_SC', 'Amatic SC', 'tulis_tangan', 'cursive', 'Amatic+SC:wght@400;700'],
  ['KALAM', 'Kalam', 'tulis_tangan', 'cursive', 'Kalam:wght@400;700'],
  ['PATRICK_HAND', 'Patrick Hand', 'tulis_tangan', 'cursive', 'Patrick+Hand'],
  ['REENIE_BEANIE', 'Reenie Beanie', 'tulis_tangan', 'cursive', 'Reenie+Beanie'],
  ['HOMEMADE_APPLE', 'Homemade Apple', 'tulis_tangan', 'cursive', 'Homemade+Apple'],
  ['LA_BELLE_AURORE', 'La Belle Aurore', 'tulis_tangan', 'cursive', 'La+Belle+Aurore'],
  ['COVERED_BY_YOUR_GRACE', 'Covered By Your Grace', 'tulis_tangan', 'cursive', 'Covered+By+Your+Grace'],

  // ── 6 Arab / Islami ──
  ['AMIRI', 'Amiri', 'arab', 'serif', 'Amiri:ital,wght@0,400;0,700;1,400', false, ARABIC_SAMPLE],
  ['SCHEHERAZADE_NEW', 'Scheherazade New', 'arab', 'serif', 'Scheherazade+New:wght@400;700', false, ARABIC_SAMPLE],
  ['NOTO_NASKH_ARABIC', 'Noto Naskh Arabic', 'arab', 'serif', 'Noto+Naskh+Arabic:wght@400;600;700', false, ARABIC_SAMPLE],
  ['LATEEF', 'Lateef', 'arab', 'serif', 'Lateef:wght@400;700', false, ARABIC_SAMPLE],
  ['REEM_KUFI', 'Reem Kufi', 'arab', 'serif', 'Reem+Kufi:wght@400;600;700', false, ARABIC_SAMPLE],
  ['AREF_RUQAA', 'Aref Ruqaa', 'arab', 'serif', 'Aref+Ruqaa:wght@400;700', false, ARABIC_SAMPLE],
] as const;

export const STUDIO_FONTS: readonly StudioFontEntry[] = FONT_DEFS.map(
  ([key, label, category, fallback, googleSpec, isCore, sampleText]) => ({
    key,
    label,
    category,
    fallback,
    family: `'${label}', ${fallback}`,
    googleSpec,
    ...(isCore ? { isCore: true } : {}),
    ...(sampleText ? { sampleText } : {}),
  }),
);

export const STUDIO_FONT_KEYS = [
  'GREAT_VIBES',
  'ALEX_BRUSH',
  'ALLURA',
  'PINYON_SCRIPT',
  'SACRAMENTO',
  'DANCING_SCRIPT',
  'PARISIENNE',
  'TANGERINE',
  'ITALIANNO',
  'PETIT_FORMAL_SCRIPT',
  'ROCHESTER',
  'HERR_VON_MUELLERHOFF',
  'MARCK_SCRIPT',
  'SATISFY',
  'PACIFICO',
  'KAUSHAN_SCRIPT',
  'COURGETTE',
  'YELLOWTAIL',
  'COOKIE',
  'BILBO_SWASH_CAPS',
  'RUTHIE',
  'ARIZONIA',
  'QWIGLEY',
  'MRS_SAINT_DELAFIELD',
  'PLAYFAIR_DISPLAY',
  'LORA',
  'CORMORANT_GARAMOND',
  'CINZEL',
  'CINZEL_DECORATIVE',
  'BODONI_MODA',
  'INSTRUMENT_SERIF',
  'LIBRE_BASKERVILLE',
  'EB_GARAMOND',
  'MERRIWEATHER',
  'CRIMSON_PRO',
  'SPECTRAL',
  'CORMORANT',
  'CARDO',
  'PRATA',
  'MARCELLUS',
  'GILDA_DISPLAY',
  'BONA_NOVA',
  'FRAUNCES',
  'NEWSREADER',
  'DM_SERIF_DISPLAY',
  'YESEVA_ONE',
  'ABRIL_FATFACE',
  'VIDALOKA',
  'INTER',
  'MONTSERRAT',
  'PLUS_JAKARTA_SANS',
  'POPPINS',
  'DM_SANS',
  'QUICKSAND',
  'JOSEFIN_SANS',
  'RALEWAY',
  'NUNITO',
  'LATO',
  'OPEN_SANS',
  'MANROPE',
  'OUTFIT',
  'URBANIST',
  'JOST',
  'WORK_SANS',
  'MULISH',
  'BARLOW',
  'FIGTREE',
  'LEXEND',
  'TENOR_SANS',
  'SYNE',
  'ITALIANA',
  'POIRET_ONE',
  'COMFORTAA',
  'PHILOSOPHER',
  'BELLEFAIR',
  'FORUM',
  'VIAODA_LIBRE',
  'EL_MESSIRI',
  'UNNA',
  'RUFINA',
  'ROZHA_ONE',
  'ANTIC_DIDONE',
  'ROSARIVO',
  'ALMENDRA',
  'CAVEAT',
  'SHADOWS_INTO_LIGHT',
  'INDIE_FLOWER',
  'AMATIC_SC',
  'KALAM',
  'PATRICK_HAND',
  'REENIE_BEANIE',
  'HOMEMADE_APPLE',
  'LA_BELLE_AURORE',
  'COVERED_BY_YOUR_GRACE',
  'AMIRI',
  'SCHEHERAZADE_NEW',
  'NOTO_NASKH_ARABIC',
  'LATEEF',
  'REEM_KUFI',
  'AREF_RUQAA',
] as const;

export type StudioFontKey = (typeof STUDIO_FONT_KEYS)[number];

export const STUDIO_FONT_FAMILY_VALUES = ['heading', 'body', ...STUDIO_FONT_KEYS] as const;

export type StudioFontFamilyValue = (typeof STUDIO_FONT_FAMILY_VALUES)[number];

export const STUDIO_FONT_BY_KEY: Record<string, StudioFontEntry> = Object.fromEntries(
  STUDIO_FONTS.map((entry) => [entry.key, entry]),
);

export const DYNAMIC_FONT_CLASS_PREFIX = 'irv-font-';

export function dynamicFontClassName(key: string): string {
  return `${DYNAMIC_FONT_CLASS_PREFIX}${key}`;
}

export function buildStudioFontMap(coreOverrides?: Partial<StudioFontMap>): StudioFontMap {
  const map: StudioFontMap = {};
  for (const font of STUDIO_FONTS) {
    const override = coreOverrides?.[font.key];
    if (override) {
      map[font.key] = override;
    } else {
      map[font.key] = {
        className: font.isCore ? '' : dynamicFontClassName(font.key),
        label: font.label,
        family: font.family,
      };
    }
  }
  return map;
}

export const DEFAULT_STUDIO_FONT_MAP: StudioFontMap = buildStudioFontMap();

/** Filter non-core valid Studio font keys in declaration order, deduplicated. */
export function filterDynamicFontKeys(keys: readonly (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of keys) {
    if (!raw || raw === 'heading' || raw === 'body' || seen.has(raw)) continue;
    const entry = STUDIO_FONT_BY_KEY[raw];
    if (!entry || entry.isCore) continue;
    seen.add(raw);
    result.push(entry.key);
  }
  return result;
}

/** Build chunked Google Fonts CSS2 stylesheet URLs for non-core fonts only. */
export function buildGoogleFontsCssUrls(keys: readonly string[], chunkSize = 12): string[] {
  const dynamicKeys = filterDynamicFontKeys(keys);
  if (dynamicKeys.length === 0) return [];
  const size = Math.max(1, Math.floor(chunkSize));
  const urls: string[] = [];
  for (let i = 0; i < dynamicKeys.length; i += size) {
    const slice = dynamicKeys.slice(i, i + size);
    const params = slice.map((k) => `family=${STUDIO_FONT_BY_KEY[k]!.googleSpec}`).join('&');
    urls.push(`https://fonts.googleapis.com/css2?${params}&display=swap`);
  }
  return urls;
}

/** Build inline CSS class definitions for dynamic fonts (safe for SSR and live preview). */
export function buildDynamicFontCss(keys: readonly string[]): string {
  const dynamicKeys = filterDynamicFontKeys(keys);
  return dynamicKeys
    .map((k) => `.${dynamicFontClassName(k)}{font-family:${STUDIO_FONT_BY_KEY[k]!.family};}`)
    .join('\n');
}

const injectedFontKeysByDoc = new WeakMap<Document, Set<string>>();

/** Inject Google Fonts `<link>` tags on demand, deduplicated per document. Safe on SSR. */
export function loadGoogleFontsInDocument(
  keys: readonly (string | undefined | null)[],
  doc?: Document,
): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc || !targetDoc.head) return;

  let loaded = injectedFontKeysByDoc.get(targetDoc);
  if (!loaded) {
    loaded = new Set<string>();
    injectedFontKeysByDoc.set(targetDoc, loaded);
    // Recover any keys already injected before module reload (e.g. HMR).
    const existing = targetDoc.head.querySelectorAll('link[data-irvite-gfont]');
    existing.forEach((node) => {
      const attr = node.getAttribute('data-irvite-gfont') ?? '';
      for (const part of attr.split(',')) {
        if (part.trim()) loaded!.add(part.trim());
      }
    });
  }

  const missing = filterDynamicFontKeys(keys).filter((k) => !loaded!.has(k));
  if (missing.length === 0) return;

  const chunkSize = 12;
  for (let i = 0; i < missing.length; i += chunkSize) {
    const chunk = missing.slice(i, i + chunkSize);
    for (const k of chunk) loaded.add(k);
    const params = chunk.map((k) => `family=${STUDIO_FONT_BY_KEY[k]!.googleSpec}`).join('&');
    const link = targetDoc.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${params}&display=swap`;
    link.setAttribute('data-irvite-gfont', chunk.join(','));
    targetDoc.head.appendChild(link);
  }
}

export function filterStudioFonts(
  query: string,
  category: StudioFontCategory | 'all',
): readonly StudioFontEntry[] {
  const q = query.trim().toLowerCase();
  return STUDIO_FONTS.filter((font) => {
    if (category !== 'all' && font.category !== category) return false;
    if (!q) return true;
    return (
      font.label.toLowerCase().includes(q) ||
      font.key.toLowerCase().includes(q) ||
      font.category.toLowerCase().includes(q)
    );
  });
}
