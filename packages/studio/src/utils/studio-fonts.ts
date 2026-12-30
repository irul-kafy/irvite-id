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
  // ── 70 Kaligrafi / Sambung ──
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
  ['ALLISON', 'Allison', 'kaligrafi', 'cursive', 'Allison'],
  ['BAD_SCRIPT', 'Bad Script', 'kaligrafi', 'cursive', 'Bad+Script'],
  ['BERKSHIRE_SWASH', 'Berkshire Swash', 'kaligrafi', 'cursive', 'Berkshire+Swash'],
  ['BETH_ELLEN', 'Beth Ellen', 'kaligrafi', 'cursive', 'Beth+Ellen'],
  ['BILBO', 'Bilbo', 'kaligrafi', 'cursive', 'Bilbo'],
  ['BIRTHSTONE', 'Birthstone', 'kaligrafi', 'cursive', 'Birthstone'],
  ['BIRTHSTONE_BOUNCE', 'Birthstone Bounce', 'kaligrafi', 'cursive', 'Birthstone+Bounce'],
  ['BONHEUR_ROYALE', 'Bonheur Royale', 'kaligrafi', 'cursive', 'Bonheur+Royale'],
  ['CARAMEL', 'Caramel', 'kaligrafi', 'cursive', 'Caramel'],
  ['CHARM', 'Charm', 'kaligrafi', 'cursive', 'Charm'],
  ['CHERISH', 'Cherish', 'kaligrafi', 'cursive', 'Cherish'],
  ['CLICKER_SCRIPT', 'Clicker Script', 'kaligrafi', 'cursive', 'Clicker+Script'],
  ['COMFORTER_BRUSH', 'Comforter Brush', 'kaligrafi', 'cursive', 'Comforter+Brush'],
  ['CORINTHIA', 'Corinthia', 'kaligrafi', 'cursive', 'Corinthia'],
  ['DAMION', 'Damion', 'kaligrafi', 'cursive', 'Damion'],
  ['DAWNING_OF_A_NEW_DAY', 'Dawning of a New Day', 'kaligrafi', 'cursive', 'Dawning+of+a+New+Day'],
  ['DELIUS', 'Delius', 'kaligrafi', 'cursive', 'Delius'],
  ['DEVONSHIRE', 'Devonshire', 'kaligrafi', 'cursive', 'Devonshire'],
  ['DR_SUGIYAMA', 'Dr Sugiyama', 'kaligrafi', 'cursive', 'Dr+Sugiyama'],
  ['ENGAGEMENT', 'Engagement', 'kaligrafi', 'cursive', 'Engagement'],
  ['EUPHORIA_SCRIPT', 'Euphoria Script', 'kaligrafi', 'cursive', 'Euphoria+Script'],
  ['EXPLORA', 'Explora', 'kaligrafi', 'cursive', 'Explora'],
  ['FELIPA', 'Felipa', 'kaligrafi', 'cursive', 'Felipa'],
  ['FLEUR_DE_LEAH', 'Fleur De Leah', 'kaligrafi', 'cursive', 'Fleur+De+Leah'],
  ['FONDAMENTO', 'Fondamento', 'kaligrafi', 'cursive', 'Fondamento'],
  ['GRAND_HOTEL', 'Grand Hotel', 'kaligrafi', 'cursive', 'Grand+Hotel'],
  ['GREY_QO', 'Grey Qo', 'kaligrafi', 'cursive', 'Grey+Qo'],
  ['GWENDOLYN', 'Gwendolyn', 'kaligrafi', 'cursive', 'Gwendolyn'],
  ['HURRICANE', 'Hurricane', 'kaligrafi', 'cursive', 'Hurricane'],
  ['IMPERIAL_SCRIPT', 'Imperial Script', 'kaligrafi', 'cursive', 'Imperial+Script'],
  ['INSPIRATION', 'Inspiration', 'kaligrafi', 'cursive', 'Inspiration'],
  ['ISLAND_MOMENTS', 'Island Moments', 'kaligrafi', 'cursive', 'Island+Moments'],
  ['KRISTI', 'Kristi', 'kaligrafi', 'cursive', 'Kristi'],
  ['LAVISHLY_YOURS', 'Lavishly Yours', 'kaligrafi', 'cursive', 'Lavishly+Yours'],
  ['LEAGUE_SCRIPT', 'League Script', 'kaligrafi', 'cursive', 'League+Script'],
  ['LOVERS_QUARREL', 'Lovers Quarrel', 'kaligrafi', 'cursive', 'Lovers+Quarrel'],
  ['LUXURIOUS_SCRIPT', 'Luxurious Script', 'kaligrafi', 'cursive', 'Luxurious+Script'],
  ['MEA_CULPA', 'Mea Culpa', 'kaligrafi', 'cursive', 'Mea+Culpa'],
  ['MEDDON', 'Meddon', 'kaligrafi', 'cursive', 'Meddon'],
  ['MEOW_SCRIPT', 'Meow Script', 'kaligrafi', 'cursive', 'Meow+Script'],
  ['MONSIEUR_LA_DOULAISE', 'Monsieur La Doulaise', 'kaligrafi', 'cursive', 'Monsieur+La+Doulaise'],
  ['MONTECARLO', 'MonteCarlo', 'kaligrafi', 'cursive', 'MonteCarlo'],
  ['MOON_DANCE', 'Moon Dance', 'kaligrafi', 'cursive', 'Moon+Dance'],
  ['MR_DAFOE', 'Mr Dafoe', 'kaligrafi', 'cursive', 'Mr+Dafoe'],
  ['MR_DE_HAVILAND', 'Mr De Haviland', 'kaligrafi', 'cursive', 'Mr+De+Haviland'],
  ['NORICAN', 'Norican', 'kaligrafi', 'cursive', 'Norican'],

  // ── 80 Serif Elegan / Mewah ──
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
  ['ALEGREYA', 'Alegreya', 'serif', 'Georgia, serif', 'Alegreya'],
  ['ALICE', 'Alice', 'serif', 'Georgia, serif', 'Alice'],
  ['AMETHYSTA', 'Amethysta', 'serif', 'Georgia, serif', 'Amethysta'],
  ['ANDADA_PRO', 'Andada Pro', 'serif', 'Georgia, serif', 'Andada+Pro'],
  ['ARAPEY', 'Arapey', 'serif', 'Georgia, serif', 'Arapey'],
  ['ARVO', 'Arvo', 'serif', 'Georgia, serif', 'Arvo'],
  ['BASKERVVILLE', 'Baskervville', 'serif', 'Georgia, serif', 'Baskervville'],
  ['BELGRANO', 'Belgrano', 'serif', 'Georgia, serif', 'Belgrano'],
  ['BENTHAM', 'Bentham', 'serif', 'Georgia, serif', 'Bentham'],
  ['BESLEY', 'Besley', 'serif', 'Georgia, serif', 'Besley'],
  ['BITTER', 'Bitter', 'serif', 'Georgia, serif', 'Bitter'],
  ['BREE_SERIF', 'Bree Serif', 'serif', 'Georgia, serif', 'Bree+Serif'],
  ['BRYGADA_1918', 'Brygada 1918', 'serif', 'Georgia, serif', 'Brygada+1918'],
  ['BUENARD', 'Buenard', 'serif', 'Georgia, serif', 'Buenard'],
  ['CAMBO', 'Cambo', 'serif', 'Georgia, serif', 'Cambo'],
  ['CANTATA_ONE', 'Cantata One', 'serif', 'Georgia, serif', 'Cantata+One'],
  ['CASTORO', 'Castoro', 'serif', 'Georgia, serif', 'Castoro'],
  ['CASTORO_TITLING', 'Castoro Titling', 'serif', 'Georgia, serif', 'Castoro+Titling'],
  ['CAUDEX', 'Caudex', 'serif', 'Georgia, serif', 'Caudex'],
  ['COPSE', 'Copse', 'serif', 'Georgia, serif', 'Copse'],
  ['CORMORANT_INFANT', 'Cormorant Infant', 'serif', 'Georgia, serif', 'Cormorant+Infant'],
  ['CORMORANT_SC', 'Cormorant SC', 'serif', 'Georgia, serif', 'Cormorant+SC'],
  ['CORMORANT_UNICASE', 'Cormorant Unicase', 'serif', 'Georgia, serif', 'Cormorant+Unicase'],
  ['CORMORANT_UPRIGHT', 'Cormorant Upright', 'serif', 'Georgia, serif', 'Cormorant+Upright'],
  ['COUSTARD', 'Coustard', 'serif', 'Georgia, serif', 'Coustard'],
  ['CRETE_ROUND', 'Crete Round', 'serif', 'Georgia, serif', 'Crete+Round'],
  ['CRIMSON_TEXT', 'Crimson Text', 'serif', 'Georgia, serif', 'Crimson+Text'],
  ['DAVID_LIBRE', 'David Libre', 'serif', 'Georgia, serif', 'David+Libre'],
  ['DELLA_RESPIRA', 'Della Respira', 'serif', 'Georgia, serif', 'Della+Respira'],
  ['DM_SERIF_TEXT', 'DM Serif Text', 'serif', 'Georgia, serif', 'DM+Serif+Text'],
  ['DOMINE', 'Domine', 'serif', 'Georgia, serif', 'Domine'],
  ['DONEGAL_ONE', 'Donegal One', 'serif', 'Georgia, serif', 'Donegal+One'],
  ['ESTEBAN', 'Esteban', 'serif', 'Georgia, serif', 'Esteban'],
  ['FAUNA_ONE', 'Fauna One', 'serif', 'Georgia, serif', 'Fauna+One'],
  ['FENIX', 'Fenix', 'serif', 'Georgia, serif', 'Fenix'],
  ['FJORD_ONE', 'Fjord One', 'serif', 'Georgia, serif', 'Fjord+One'],
  ['FRANK_RUHL_LIBRE', 'Frank Ruhl Libre', 'serif', 'Georgia, serif', 'Frank+Ruhl+Libre'],
  ['GABRIELA', 'Gabriela', 'serif', 'Georgia, serif', 'Gabriela'],
  ['GELASIO', 'Gelasio', 'serif', 'Georgia, serif', 'Gelasio'],
  ['GENTIUM_BOOK_PLUS', 'Gentium Book Plus', 'serif', 'Georgia, serif', 'Gentium+Book+Plus'],
  ['GENTIUM_PLUS', 'Gentium Plus', 'serif', 'Georgia, serif', 'Gentium+Plus'],
  ['GLEGOO', 'Glegoo', 'serif', 'Georgia, serif', 'Glegoo'],
  ['GUPTER', 'Gupter', 'serif', 'Georgia, serif', 'Gupter'],
  ['HALANT', 'Halant', 'serif', 'Georgia, serif', 'Halant'],
  ['HEADLAND_ONE', 'Headland One', 'serif', 'Georgia, serif', 'Headland+One'],
  ['IBARRA_REAL_NOVA', 'Ibarra Real Nova', 'serif', 'Georgia, serif', 'Ibarra+Real+Nova'],
  ['IM_FELL_DOUBLE_PICA', 'IM Fell Double Pica', 'serif', 'Georgia, serif', 'IM+Fell+Double+Pica'],
  ['IM_FELL_DW_PICA', 'IM Fell DW Pica', 'serif', 'Georgia, serif', 'IM+Fell+DW+Pica'],
  ['IM_FELL_ENGLISH', 'IM Fell English', 'serif', 'Georgia, serif', 'IM+Fell+English'],
  ['INIKA', 'Inika', 'serif', 'Georgia, serif', 'Inika'],
  ['INRIA_SERIF', 'Inria Serif', 'serif', 'Georgia, serif', 'Inria+Serif'],
  ['JOAN', 'Joan', 'serif', 'Georgia, serif', 'Joan'],
  ['JOSEFIN_SLAB', 'Josefin Slab', 'serif', 'Georgia, serif', 'Josefin+Slab'],
  ['JUDSON', 'Judson', 'serif', 'Georgia, serif', 'Judson'],
  ['JUNGE', 'Junge', 'serif', 'Georgia, serif', 'Junge'],
  ['KAMERON', 'Kameron', 'serif', 'Georgia, serif', 'Kameron'],

  // ── 70 Modern / Minimalis ──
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
  ['ABEL', 'Abel', 'modern', 'system-ui, sans-serif', 'Abel'],
  ['ACME', 'Acme', 'modern', 'system-ui, sans-serif', 'Acme'],
  ['ALBERT_SANS', 'Albert Sans', 'modern', 'system-ui, sans-serif', 'Albert+Sans'],
  ['ALDRICH', 'Aldrich', 'modern', 'system-ui, sans-serif', 'Aldrich'],
  ['ALEF', 'Alef', 'modern', 'system-ui, sans-serif', 'Alef'],
  ['ALUMNI_SANS', 'Alumni Sans', 'modern', 'system-ui, sans-serif', 'Alumni+Sans'],
  ['AMIKO', 'Amiko', 'modern', 'system-ui, sans-serif', 'Amiko'],
  ['ANTONIO', 'Antonio', 'modern', 'system-ui, sans-serif', 'Antonio'],
  ['ARCHIVO', 'Archivo', 'modern', 'system-ui, sans-serif', 'Archivo'],
  ['ARCHIVO_NARROW', 'Archivo Narrow', 'modern', 'system-ui, sans-serif', 'Archivo+Narrow'],
  ['ARIMO', 'Arimo', 'modern', 'system-ui, sans-serif', 'Arimo'],
  ['ARSENAL', 'Arsenal', 'modern', 'system-ui, sans-serif', 'Arsenal'],
  ['ASAP', 'Asap', 'modern', 'system-ui, sans-serif', 'Asap'],
  ['ASSISTANT', 'Assistant', 'modern', 'system-ui, sans-serif', 'Assistant'],
  ['ATHITI', 'Athiti', 'modern', 'system-ui, sans-serif', 'Athiti'],
  ['ATKINSON_HYPERLEGIBLE', 'Atkinson Hyperlegible', 'modern', 'system-ui, sans-serif', 'Atkinson+Hyperlegible'],
  ['BAI_JAMJUREE', 'Bai Jamjuree', 'modern', 'system-ui, sans-serif', 'Bai+Jamjuree'],
  ['BARLOW_CONDENSED', 'Barlow Condensed', 'modern', 'system-ui, sans-serif', 'Barlow+Condensed'],
  ['BARLOW_SEMI_CONDENSED', 'Barlow Semi Condensed', 'modern', 'system-ui, sans-serif', 'Barlow+Semi+Condensed'],
  ['BE_VIETNAM_PRO', 'Be Vietnam Pro', 'modern', 'system-ui, sans-serif', 'Be+Vietnam+Pro'],
  ['CABIN', 'Cabin', 'modern', 'system-ui, sans-serif', 'Cabin'],
  ['CAIRO', 'Cairo', 'modern', 'system-ui, sans-serif', 'Cairo'],
  ['CANTARELL', 'Cantarell', 'modern', 'system-ui, sans-serif', 'Cantarell'],
  ['CATAMARAN', 'Catamaran', 'modern', 'system-ui, sans-serif', 'Catamaran'],
  ['CHAKRA_PETCH', 'Chakra Petch', 'modern', 'system-ui, sans-serif', 'Chakra+Petch'],
  ['CHIVO', 'Chivo', 'modern', 'system-ui, sans-serif', 'Chivo'],
  ['COMMISSIONER', 'Commissioner', 'modern', 'system-ui, sans-serif', 'Commissioner'],
  ['DARKER_GROTESQUE', 'Darker Grotesque', 'modern', 'system-ui, sans-serif', 'Darker+Grotesque'],
  ['DIDACT_GOTHIC', 'Didact Gothic', 'modern', 'system-ui, sans-serif', 'Didact+Gothic'],
  ['DOSIS', 'Dosis', 'modern', 'system-ui, sans-serif', 'Dosis'],
  ['ENCODE_SANS', 'Encode Sans', 'modern', 'system-ui, sans-serif', 'Encode+Sans'],
  ['EPILOGUE', 'Epilogue', 'modern', 'system-ui, sans-serif', 'Epilogue'],
  ['EXO_2', 'Exo 2', 'modern', 'system-ui, sans-serif', 'Exo+2'],
  ['FIRA_SANS', 'Fira Sans', 'modern', 'system-ui, sans-serif', 'Fira+Sans'],
  ['GEOLOGICA', 'Geologica', 'modern', 'system-ui, sans-serif', 'Geologica'],
  ['GOLOS_TEXT', 'Golos Text', 'modern', 'system-ui, sans-serif', 'Golos+Text'],
  ['GOTHIC_A1', 'Gothic A1', 'modern', 'system-ui, sans-serif', 'Gothic+A1'],
  ['GRUPPO', 'Gruppo', 'modern', 'system-ui, sans-serif', 'Gruppo'],
  ['HANKEN_GROTESK', 'Hanken Grotesk', 'modern', 'system-ui, sans-serif', 'Hanken+Grotesk'],
  ['HEEBO', 'Heebo', 'modern', 'system-ui, sans-serif', 'Heebo'],
  ['HIND', 'Hind', 'modern', 'system-ui, sans-serif', 'Hind'],
  ['IBM_PLEX_SANS', 'IBM Plex Sans', 'modern', 'system-ui, sans-serif', 'IBM+Plex+Sans'],
  ['INSTRUMENT_SANS', 'Instrument Sans', 'modern', 'system-ui, sans-serif', 'Instrument+Sans'],
  ['KANIT', 'Kanit', 'modern', 'system-ui, sans-serif', 'Kanit'],
  ['KARLA', 'Karla', 'modern', 'system-ui, sans-serif', 'Karla'],
  ['KUMBH_SANS', 'Kumbh Sans', 'modern', 'system-ui, sans-serif', 'Kumbh+Sans'],
  ['LEAGUE_SPARTAN', 'League Spartan', 'modern', 'system-ui, sans-serif', 'League+Spartan'],
  ['LIBRE_FRANKLIN', 'Libre Franklin', 'modern', 'system-ui, sans-serif', 'Libre+Franklin'],

  // ── 40 Estetik / Editorial ──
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
  ['ABORETO', 'Aboreto', 'estetik', 'serif', 'Aboreto'],
  ['ALEGREYA_SC', 'Alegreya SC', 'estetik', 'serif', 'Alegreya+SC'],
  ['ALFA_SLAB_ONE', 'Alfa Slab One', 'estetik', 'serif', 'Alfa+Slab+One'],
  ['AUBREY', 'Aubrey', 'estetik', 'sans-serif', 'Aubrey'],
  ['BEBAS_NEUE', 'Bebas Neue', 'estetik', 'sans-serif', 'Bebas+Neue'],
  ['BELLEZA', 'Belleza', 'estetik', 'sans-serif', 'Belleza'],
  ['BIG_SHOULDERS_DISPLAY', 'Big Shoulders Display', 'estetik', 'sans-serif', 'Big+Shoulders+Display'],
  ['CALISTOGA', 'Calistoga', 'estetik', 'serif', 'Calistoga'],
  ['CAPRASIMO', 'Caprasimo', 'estetik', 'serif', 'Caprasimo'],
  ['CHONBURI', 'Chonburi', 'estetik', 'serif', 'Chonburi'],
  ['CROISSANT_ONE', 'Croissant One', 'estetik', 'serif', 'Croissant+One'],
  ['ELSIE', 'Elsie', 'estetik', 'serif', 'Elsie'],
  ['ELSIE_SWASH_CAPS', 'Elsie Swash Caps', 'estetik', 'serif', 'Elsie+Swash+Caps'],
  ['EMILYS_CANDY', 'Emilys Candy', 'estetik', 'serif', 'Emilys+Candy'],
  ['FEDERO', 'Federo', 'estetik', 'sans-serif', 'Federo'],
  ['FLAMENCO', 'Flamenco', 'estetik', 'serif', 'Flamenco'],
  ['FREDERICKA_THE_GREAT', 'Fredericka the Great', 'estetik', 'serif', 'Fredericka+the+Great'],
  ['GLASS_ANTIQUA', 'Glass Antiqua', 'estetik', 'serif', 'Glass+Antiqua'],
  ['GRAVITAS_ONE', 'Gravitas One', 'estetik', 'serif', 'Gravitas+One'],
  ['IM_FELL_ENGLISH_SC', 'IM Fell English SC', 'estetik', 'serif', 'IM+Fell+English+SC'],
  ['JULIUS_SANS_ONE', 'Julius Sans One', 'estetik', 'sans-serif', 'Julius+Sans+One'],
  ['KRONA_ONE', 'Krona One', 'estetik', 'sans-serif', 'Krona+One'],
  ['LIMELIGHT', 'Limelight', 'estetik', 'sans-serif', 'Limelight'],
  ['LOBSTER', 'Lobster', 'estetik', 'serif', 'Lobster'],
  ['LOBSTER_TWO', 'Lobster Two', 'estetik', 'serif', 'Lobster+Two'],
  ['MACONDO', 'Macondo', 'estetik', 'serif', 'Macondo'],

  // ── 25 Tulisan Tangan Santai ──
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
  ['ARCHITECTS_DAUGHTER', 'Architects Daughter', 'tulis_tangan', 'cursive', 'Architects+Daughter'],
  ['ANNIE_USE_YOUR_TELESCOPE', 'Annie Use Your Telescope', 'tulis_tangan', 'cursive', 'Annie+Use+Your+Telescope'],
  ['COMING_SOON', 'Coming Soon', 'tulis_tangan', 'cursive', 'Coming+Soon'],
  ['CRAFTY_GIRLS', 'Crafty Girls', 'tulis_tangan', 'cursive', 'Crafty+Girls'],
  ['GLORIA_HALLELUJAH', 'Gloria Hallelujah', 'tulis_tangan', 'cursive', 'Gloria+Hallelujah'],
  ['GOCHI_HAND', 'Gochi Hand', 'tulis_tangan', 'cursive', 'Gochi+Hand'],
  ['HANDLEE', 'Handlee', 'tulis_tangan', 'cursive', 'Handlee'],
  ['JUST_ANOTHER_HAND', 'Just Another Hand', 'tulis_tangan', 'cursive', 'Just+Another+Hand'],
  ['JUST_ME_AGAIN_DOWN_HERE', 'Just Me Again Down Here', 'tulis_tangan', 'cursive', 'Just+Me+Again+Down+Here'],
  ['LOVED_BY_THE_KING', 'Loved by the King', 'tulis_tangan', 'cursive', 'Loved+by+the+King'],
  ['MALI', 'Mali', 'tulis_tangan', 'cursive', 'Mali'],
  ['NEUCHA', 'Neucha', 'tulis_tangan', 'cursive', 'Neucha'],
  ['OVER_THE_RAINBOW', 'Over the Rainbow', 'tulis_tangan', 'cursive', 'Over+the+Rainbow'],
  ['PERMANENT_MARKER', 'Permanent Marker', 'tulis_tangan', 'cursive', 'Permanent+Marker'],
  ['ROCK_SALT', 'Rock Salt', 'tulis_tangan', 'cursive', 'Rock+Salt'],

  // ── 15 Arab / Islami ──
  ['AMIRI', 'Amiri', 'arab', 'serif', 'Amiri:ital,wght@0,400;0,700;1,400', false, ARABIC_SAMPLE],
  ['SCHEHERAZADE_NEW', 'Scheherazade New', 'arab', 'serif', 'Scheherazade+New:wght@400;700', false, ARABIC_SAMPLE],
  ['NOTO_NASKH_ARABIC', 'Noto Naskh Arabic', 'arab', 'serif', 'Noto+Naskh+Arabic:wght@400;600;700', false, ARABIC_SAMPLE],
  ['LATEEF', 'Lateef', 'arab', 'serif', 'Lateef:wght@400;700', false, ARABIC_SAMPLE],
  ['REEM_KUFI', 'Reem Kufi', 'arab', 'serif', 'Reem+Kufi:wght@400;600;700', false, ARABIC_SAMPLE],
  ['AREF_RUQAA', 'Aref Ruqaa', 'arab', 'serif', 'Aref+Ruqaa:wght@400;700', false, ARABIC_SAMPLE],
  ['ALMARAI', 'Almarai', 'arab', 'sans-serif', 'Almarai', false, ARABIC_SAMPLE],
  ['AMIRI_QURAN', 'Amiri Quran', 'arab', 'serif', 'Amiri+Quran', false, ARABIC_SAMPLE],
  ['BALOO_BHAIJAAN_2', 'Baloo Bhaijaan 2', 'arab', 'sans-serif', 'Baloo+Bhaijaan+2', false, ARABIC_SAMPLE],
  ['CHANGA', 'Changa', 'arab', 'sans-serif', 'Changa', false, ARABIC_SAMPLE],
  ['GULZAR', 'Gulzar', 'arab', 'serif', 'Gulzar', false, ARABIC_SAMPLE],
  ['HARMATTAN', 'Harmattan', 'arab', 'sans-serif', 'Harmattan', false, ARABIC_SAMPLE],
  ['IBM_PLEX_SANS_ARABIC', 'IBM Plex Sans Arabic', 'arab', 'sans-serif', 'IBM+Plex+Sans+Arabic', false, ARABIC_SAMPLE],
  ['KUFAM', 'Kufam', 'arab', 'sans-serif', 'Kufam', false, ARABIC_SAMPLE],
  ['LEMONADA', 'Lemonada', 'arab', 'sans-serif', 'Lemonada', false, ARABIC_SAMPLE],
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
  'ALLISON',
  'BAD_SCRIPT',
  'BERKSHIRE_SWASH',
  'BETH_ELLEN',
  'BILBO',
  'BIRTHSTONE',
  'BIRTHSTONE_BOUNCE',
  'BONHEUR_ROYALE',
  'CARAMEL',
  'CHARM',
  'CHERISH',
  'CLICKER_SCRIPT',
  'COMFORTER_BRUSH',
  'CORINTHIA',
  'DAMION',
  'DAWNING_OF_A_NEW_DAY',
  'DELIUS',
  'DEVONSHIRE',
  'DR_SUGIYAMA',
  'ENGAGEMENT',
  'EUPHORIA_SCRIPT',
  'EXPLORA',
  'FELIPA',
  'FLEUR_DE_LEAH',
  'FONDAMENTO',
  'GRAND_HOTEL',
  'GREY_QO',
  'GWENDOLYN',
  'HURRICANE',
  'IMPERIAL_SCRIPT',
  'INSPIRATION',
  'ISLAND_MOMENTS',
  'KRISTI',
  'LAVISHLY_YOURS',
  'LEAGUE_SCRIPT',
  'LOVERS_QUARREL',
  'LUXURIOUS_SCRIPT',
  'MEA_CULPA',
  'MEDDON',
  'MEOW_SCRIPT',
  'MONSIEUR_LA_DOULAISE',
  'MONTECARLO',
  'MOON_DANCE',
  'MR_DAFOE',
  'MR_DE_HAVILAND',
  'NORICAN',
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
  'ALEGREYA',
  'ALICE',
  'AMETHYSTA',
  'ANDADA_PRO',
  'ARAPEY',
  'ARVO',
  'BASKERVVILLE',
  'BELGRANO',
  'BENTHAM',
  'BESLEY',
  'BITTER',
  'BREE_SERIF',
  'BRYGADA_1918',
  'BUENARD',
  'CAMBO',
  'CANTATA_ONE',
  'CASTORO',
  'CASTORO_TITLING',
  'CAUDEX',
  'COPSE',
  'CORMORANT_INFANT',
  'CORMORANT_SC',
  'CORMORANT_UNICASE',
  'CORMORANT_UPRIGHT',
  'COUSTARD',
  'CRETE_ROUND',
  'CRIMSON_TEXT',
  'DAVID_LIBRE',
  'DELLA_RESPIRA',
  'DM_SERIF_TEXT',
  'DOMINE',
  'DONEGAL_ONE',
  'ESTEBAN',
  'FAUNA_ONE',
  'FENIX',
  'FJORD_ONE',
  'FRANK_RUHL_LIBRE',
  'GABRIELA',
  'GELASIO',
  'GENTIUM_BOOK_PLUS',
  'GENTIUM_PLUS',
  'GLEGOO',
  'GUPTER',
  'HALANT',
  'HEADLAND_ONE',
  'IBARRA_REAL_NOVA',
  'IM_FELL_DOUBLE_PICA',
  'IM_FELL_DW_PICA',
  'IM_FELL_ENGLISH',
  'INIKA',
  'INRIA_SERIF',
  'JOAN',
  'JOSEFIN_SLAB',
  'JUDSON',
  'JUNGE',
  'KAMERON',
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
  'ABEL',
  'ACME',
  'ALBERT_SANS',
  'ALDRICH',
  'ALEF',
  'ALUMNI_SANS',
  'AMIKO',
  'ANTONIO',
  'ARCHIVO',
  'ARCHIVO_NARROW',
  'ARIMO',
  'ARSENAL',
  'ASAP',
  'ASSISTANT',
  'ATHITI',
  'ATKINSON_HYPERLEGIBLE',
  'BAI_JAMJUREE',
  'BARLOW_CONDENSED',
  'BARLOW_SEMI_CONDENSED',
  'BE_VIETNAM_PRO',
  'CABIN',
  'CAIRO',
  'CANTARELL',
  'CATAMARAN',
  'CHAKRA_PETCH',
  'CHIVO',
  'COMMISSIONER',
  'DARKER_GROTESQUE',
  'DIDACT_GOTHIC',
  'DOSIS',
  'ENCODE_SANS',
  'EPILOGUE',
  'EXO_2',
  'FIRA_SANS',
  'GEOLOGICA',
  'GOLOS_TEXT',
  'GOTHIC_A1',
  'GRUPPO',
  'HANKEN_GROTESK',
  'HEEBO',
  'HIND',
  'IBM_PLEX_SANS',
  'INSTRUMENT_SANS',
  'KANIT',
  'KARLA',
  'KUMBH_SANS',
  'LEAGUE_SPARTAN',
  'LIBRE_FRANKLIN',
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
  'ABORETO',
  'ALEGREYA_SC',
  'ALFA_SLAB_ONE',
  'AUBREY',
  'BEBAS_NEUE',
  'BELLEZA',
  'BIG_SHOULDERS_DISPLAY',
  'CALISTOGA',
  'CAPRASIMO',
  'CHONBURI',
  'CROISSANT_ONE',
  'ELSIE',
  'ELSIE_SWASH_CAPS',
  'EMILYS_CANDY',
  'FEDERO',
  'FLAMENCO',
  'FREDERICKA_THE_GREAT',
  'GLASS_ANTIQUA',
  'GRAVITAS_ONE',
  'IM_FELL_ENGLISH_SC',
  'JULIUS_SANS_ONE',
  'KRONA_ONE',
  'LIMELIGHT',
  'LOBSTER',
  'LOBSTER_TWO',
  'MACONDO',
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
  'ARCHITECTS_DAUGHTER',
  'ANNIE_USE_YOUR_TELESCOPE',
  'COMING_SOON',
  'CRAFTY_GIRLS',
  'GLORIA_HALLELUJAH',
  'GOCHI_HAND',
  'HANDLEE',
  'JUST_ANOTHER_HAND',
  'JUST_ME_AGAIN_DOWN_HERE',
  'LOVED_BY_THE_KING',
  'MALI',
  'NEUCHA',
  'OVER_THE_RAINBOW',
  'PERMANENT_MARKER',
  'ROCK_SALT',
  'AMIRI',
  'SCHEHERAZADE_NEW',
  'NOTO_NASKH_ARABIC',
  'LATEEF',
  'REEM_KUFI',
  'AREF_RUQAA',
  'ALMARAI',
  'AMIRI_QURAN',
  'BALOO_BHAIJAAN_2',
  'CHANGA',
  'GULZAR',
  'HARMATTAN',
  'IBM_PLEX_SANS_ARABIC',
  'KUFAM',
  'LEMONADA',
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
