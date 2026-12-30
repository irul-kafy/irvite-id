import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  Length,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ArrayMaxSize,
  ArrayUnique,
  Equals,
} from 'class-validator';
import { ORNAMENT_LIBRARY_KEY_PATTERN } from '../utils/ornament-library-keys';
import {
  STUDIO_FONT_FAMILY_VALUES,
  type StudioFontFamilyValue,
} from '../utils/studio-fonts-catalog';

export enum FontEnum {
  GREAT_VIBES = 'GREAT_VIBES',
  ALEX_BRUSH = 'ALEX_BRUSH',
  ALLURA = 'ALLURA',
  PINYON_SCRIPT = 'PINYON_SCRIPT',
  SACRAMENTO = 'SACRAMENTO',
  DANCING_SCRIPT = 'DANCING_SCRIPT',
  PARISIENNE = 'PARISIENNE',
  TANGERINE = 'TANGERINE',
  ITALIANNO = 'ITALIANNO',
  PETIT_FORMAL_SCRIPT = 'PETIT_FORMAL_SCRIPT',
  ROCHESTER = 'ROCHESTER',
  HERR_VON_MUELLERHOFF = 'HERR_VON_MUELLERHOFF',
  MARCK_SCRIPT = 'MARCK_SCRIPT',
  SATISFY = 'SATISFY',
  PACIFICO = 'PACIFICO',
  KAUSHAN_SCRIPT = 'KAUSHAN_SCRIPT',
  COURGETTE = 'COURGETTE',
  YELLOWTAIL = 'YELLOWTAIL',
  COOKIE = 'COOKIE',
  BILBO_SWASH_CAPS = 'BILBO_SWASH_CAPS',
  RUTHIE = 'RUTHIE',
  ARIZONIA = 'ARIZONIA',
  QWIGLEY = 'QWIGLEY',
  MRS_SAINT_DELAFIELD = 'MRS_SAINT_DELAFIELD',
  PLAYFAIR_DISPLAY = 'PLAYFAIR_DISPLAY',
  LORA = 'LORA',
  CORMORANT_GARAMOND = 'CORMORANT_GARAMOND',
  CINZEL = 'CINZEL',
  CINZEL_DECORATIVE = 'CINZEL_DECORATIVE',
  BODONI_MODA = 'BODONI_MODA',
  INSTRUMENT_SERIF = 'INSTRUMENT_SERIF',
  LIBRE_BASKERVILLE = 'LIBRE_BASKERVILLE',
  EB_GARAMOND = 'EB_GARAMOND',
  MERRIWEATHER = 'MERRIWEATHER',
  CRIMSON_PRO = 'CRIMSON_PRO',
  SPECTRAL = 'SPECTRAL',
  CORMORANT = 'CORMORANT',
  CARDO = 'CARDO',
  PRATA = 'PRATA',
  MARCELLUS = 'MARCELLUS',
  GILDA_DISPLAY = 'GILDA_DISPLAY',
  BONA_NOVA = 'BONA_NOVA',
  FRAUNCES = 'FRAUNCES',
  NEWSREADER = 'NEWSREADER',
  DM_SERIF_DISPLAY = 'DM_SERIF_DISPLAY',
  YESEVA_ONE = 'YESEVA_ONE',
  ABRIL_FATFACE = 'ABRIL_FATFACE',
  VIDALOKA = 'VIDALOKA',
  INTER = 'INTER',
  MONTSERRAT = 'MONTSERRAT',
  PLUS_JAKARTA_SANS = 'PLUS_JAKARTA_SANS',
  POPPINS = 'POPPINS',
  DM_SANS = 'DM_SANS',
  QUICKSAND = 'QUICKSAND',
  JOSEFIN_SANS = 'JOSEFIN_SANS',
  RALEWAY = 'RALEWAY',
  NUNITO = 'NUNITO',
  LATO = 'LATO',
  OPEN_SANS = 'OPEN_SANS',
  MANROPE = 'MANROPE',
  OUTFIT = 'OUTFIT',
  URBANIST = 'URBANIST',
  JOST = 'JOST',
  WORK_SANS = 'WORK_SANS',
  MULISH = 'MULISH',
  BARLOW = 'BARLOW',
  FIGTREE = 'FIGTREE',
  LEXEND = 'LEXEND',
  TENOR_SANS = 'TENOR_SANS',
  SYNE = 'SYNE',
  ITALIANA = 'ITALIANA',
  POIRET_ONE = 'POIRET_ONE',
  COMFORTAA = 'COMFORTAA',
  PHILOSOPHER = 'PHILOSOPHER',
  BELLEFAIR = 'BELLEFAIR',
  FORUM = 'FORUM',
  VIAODA_LIBRE = 'VIAODA_LIBRE',
  EL_MESSIRI = 'EL_MESSIRI',
  UNNA = 'UNNA',
  RUFINA = 'RUFINA',
  ROZHA_ONE = 'ROZHA_ONE',
  ANTIC_DIDONE = 'ANTIC_DIDONE',
  ROSARIVO = 'ROSARIVO',
  ALMENDRA = 'ALMENDRA',
  CAVEAT = 'CAVEAT',
  SHADOWS_INTO_LIGHT = 'SHADOWS_INTO_LIGHT',
  INDIE_FLOWER = 'INDIE_FLOWER',
  AMATIC_SC = 'AMATIC_SC',
  KALAM = 'KALAM',
  PATRICK_HAND = 'PATRICK_HAND',
  REENIE_BEANIE = 'REENIE_BEANIE',
  HOMEMADE_APPLE = 'HOMEMADE_APPLE',
  LA_BELLE_AURORE = 'LA_BELLE_AURORE',
  COVERED_BY_YOUR_GRACE = 'COVERED_BY_YOUR_GRACE',
  AMIRI = 'AMIRI',
  SCHEHERAZADE_NEW = 'SCHEHERAZADE_NEW',
  NOTO_NASKH_ARABIC = 'NOTO_NASKH_ARABIC',
  LATEEF = 'LATEEF',
  REEM_KUFI = 'REEM_KUFI',
  AREF_RUQAA = 'AREF_RUQAA',
}

export enum SectionIdEnum {
  hero = 'hero',
  greeting = 'greeting',
  eventDetails = 'eventDetails',
  countdown = 'countdown',
  gallery = 'gallery',
  location = 'location',
  rsvp = 'rsvp',
  guestQr = 'guestQr',
  closing = 'closing',
}

export enum SectionVariantEnum {
  default = 'default',
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export class BlockGradientDto {
  @IsString()
  @Matches(HEX_COLOR)
  from: string;

  @IsString()
  @Matches(HEX_COLOR)
  to: string;

  @IsNumber()
  @Min(0)
  @Max(360)
  angle: number;
}

export class ThemeConfigDto {
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'Color must be a valid 6-digit hex code, e.g., #111827',
  })
  primaryColor: string;

  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  secondaryColor: string;

  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  backgroundColor: string;

  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  textColor: string;
}

export class TypographyConfigDto {
  @IsEnum(FontEnum)
  headingFont: FontEnum;

  @IsEnum(FontEnum)
  bodyFont: FontEnum;
}

export class SectionConfigDto {
  @IsEnum(SectionIdEnum)
  id: SectionIdEnum;

  @IsBoolean()
  enabled: boolean;

  @IsInt()
  order: number;

  @IsEnum(SectionVariantEnum)
  variant: SectionVariantEnum;
}

export class TemplateLayoutConfigDto {
  @IsOptional()
  @IsIn(['full', 'arch', 'card'])
  coverStyle?: 'full' | 'arch' | 'card';

  @IsOptional()
  @IsIn(['solid', 'glass', 'outline'])
  cardStyle?: 'solid' | 'glass' | 'outline';

  @IsOptional()
  @IsIn(['sharp', 'soft', 'rounded'])
  cornerRadius?: 'sharp' | 'soft' | 'rounded';

  @IsOptional()
  @IsIn(['arch', 'circle', 'oval', 'rounded'])
  photoFrame?: 'arch' | 'circle' | 'oval' | 'rounded';

  @IsOptional()
  @IsIn(['grid', 'masonry', 'carousel'])
  galleryStyle?: 'grid' | 'masonry' | 'carousel';

  @IsOptional()
  @IsIn(['line', 'diamond', 'wave', 'none'])
  sectionDivider?: 'line' | 'diamond' | 'wave' | 'none';

  @IsOptional()
  @IsIn(['dark', 'light'])
  bgOverlayTone?: 'dark' | 'light';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(0.85)
  bgOverlayOpacity?: number;

  @IsOptional()
  @IsIn(['floating-pill', 'docked', 'dots', 'none'])
  navbarStyle?: 'floating-pill' | 'docked' | 'dots' | 'none';
}

export class TemplateEntranceConfigDto {
  @IsOptional()
  @IsIn(['slide-up', 'fade-zoom', 'split-curtain'])
  coverTransition?: 'slide-up' | 'fade-zoom' | 'split-curtain';

  @IsOptional()
  @IsIn(['fade-up', 'scale-in', 'slide-alternate', 'blur-reveal', 'none'])
  sectionReveal?: 'fade-up' | 'scale-in' | 'slide-alternate' | 'blur-reveal' | 'none';

  @IsOptional()
  @IsIn(['fast', 'normal', 'elegant'])
  speed?: 'fast' | 'normal' | 'elegant';
}

export class TemplateBackgroundMediaDto {
  @IsOptional()
  @IsIn(['color', 'image', 'video'])
  type?: 'color' | 'image' | 'video';

  @IsOptional()
  @IsIn(['cover', 'page'])
  scope?: 'cover' | 'page';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7)
  posterAssetOrder?: number;
}

export class TemplateCatalogMetaDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  tagline?: string;

  @IsOptional()
  @IsIn(['id', 'en'])
  language?: 'id' | 'en';
}

export class AnimatedLayerConfigDto {
  @IsString()
  @MaxLength(40)
  id: string;

  @IsInt()
  @Min(0)
  @Max(7)
  assetOrder: number;

  @IsString()
  @MaxLength(60)
  label: string;

  @IsIn(['cover', 'hero', 'floating'])
  scope: 'cover' | 'hero' | 'floating';

  @IsNumber()
  @Min(0)
  @Max(100)
  x: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  y: number;

  @IsNumber()
  @Min(5)
  @Max(100)
  width: number;

  @IsInt()
  @Min(1)
  @Max(10)
  zIndex: number;

  @IsNumber()
  @Min(0.1)
  @Max(1)
  opacity: number;

  @IsOptional()
  @IsIn(['fade-in', 'zoom-in', 'slide-up', 'none'])
  enterAnimation?: 'fade-in' | 'zoom-in' | 'slide-up' | 'none';

  @IsIn(['none', 'float-slow', 'float-reverse', 'fly-across', 'sway-gentle', 'pulse-glow'])
  animation: 'none' | 'float-slow' | 'float-reverse' | 'fly-across' | 'sway-gentle' | 'pulse-glow';

  @IsNumber()
  @Min(2)
  @Max(20)
  durationSec: number;

  @IsOptional()
  @IsBoolean()
  parallax?: boolean;

  @IsOptional()
  @IsBoolean()
  hidden?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  rotation?: number;

  @IsOptional()
  @IsBoolean()
  flipX?: boolean;

  @IsOptional()
  @IsBoolean()
  flipY?: boolean;

  @IsOptional()
  @IsIn(['none', 'arch', 'circle', 'square'])
  frameShape?: 'none' | 'arch' | 'circle' | 'square';

  @IsOptional()
  @IsIn(['none', 'glow', 'drop', 'float', 'outline', 'hard'])
  shadow?: 'none' | 'glow' | 'drop' | 'float' | 'outline' | 'hard';

  @IsOptional()
  @IsIn(['none', 'shadow', 'lift', 'hollow', 'outline', 'echo', 'neon', 'bg'])
  textEffect?: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';

  @IsOptional()
  @IsIn(['free', 'flow', 'sticky'])
  positionMode?: 'free' | 'flow' | 'sticky';

  @IsOptional()
  @IsBoolean()
  locked?: boolean;

  @IsOptional()
  @IsIn(['off', 'open', 'scroll'])
  enterTrigger?: 'off' | 'open' | 'scroll';

  @IsOptional()
  @IsIn(['none', 'fadeIn', 'fadeInUp', 'fadeInDown', 'fadeInLeft', 'fadeInRight', 'zoomIn', 'rollIn', 'backInUp'])
  enterEffect?: 'none' | 'fadeIn' | 'fadeInUp' | 'fadeInDown' | 'fadeInLeft' | 'fadeInRight' | 'zoomIn' | 'rollIn' | 'backInUp';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  enterDelaySec?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.2)
  @Max(3)
  enterDurationSec?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(120)
  enterDistancePx?: number;

  @IsOptional()
  @IsBoolean()
  infiniteAnimation?: boolean;
}

export class TemplateSampleDataDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  partnerOneName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  partnerTwoName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  eventDateLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  locationLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  introText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  closingText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  musicLabel?: string;
}

export const INTERACTION_ACTIONS = [
  'openInvitation',
  'jumpToBlock',
  'openLink',
  'whatsapp',
  'maps',
  'copyText',
  'zoomPhoto',
  'addToCalendar',
  'openPopup',
  'toggleElements',
  'music',
] as const;

export type InteractionActionKey = (typeof INTERACTION_ACTIONS)[number];

/** Blocks mode: one click action + press style per element (config-validator checks per-action params). */
export class ElementInteractionDto {
  @IsIn([...INTERACTION_ACTIONS])
  action!: InteractionActionKey;

  /** jumpToBlock: id of a flow block. Id references share the element/block id cap of 64. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-zA-Z0-9_-]{0,64}$/)
  blockId?: string;

  /** openPopup: id of a popup block (empty while unfinished). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-zA-Z0-9_-]{0,64}$/)
  popupBlockId?: string;

  /** toggleElements: ids of the elements to show/hide (1 to 10 once finished). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Matches(/^[a-zA-Z0-9_-]{1,64}$/, { each: true })
  targetIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(25)
  @Matches(/^(?:[0-9+()\-\s]{6,25})?$/)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  query?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  text?: string;

  /** music: what the click does to the background music (Fase D3). */
  @IsOptional()
  @IsIn(['play', 'pause', 'toggle'])
  musicMode?: 'play' | 'pause' | 'toggle';

  @IsOptional()
  @IsIn(['none', 'shrink', 'brighten', 'shadow'])
  press?: 'none' | 'shrink' | 'brighten' | 'shadow';

  @IsOptional()
  @IsIn(['none', 'shake', 'pulse', 'spin', 'bounce'])
  pressEffect?: 'none' | 'shake' | 'pulse' | 'spin' | 'bounce';
}

/** Fase E2: optional look of one data widget (config-validator checks kind, widgetKey and revision). */
export class WidgetStyleDto {
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  textColor?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  accentColor?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)
  backgroundColor?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)
  borderColor?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(20)
  borderWidthPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(80)
  cornerRadiusPx?: number;

  @IsOptional()
  @IsIn(STUDIO_FONT_FAMILY_VALUES)
  fontFamily?: StudioFontFamilyValue;
}

export const NAV_ICON_KEYS = [
  'home',
  'heart',
  'calendar',
  'pin',
  'photo',
  'message',
  'gift',
  'music',
  'users',
  'info',
] as const;

export type NavIconKey = (typeof NAV_ICON_KEYS)[number];

/** Fase D3: one item of a navMenu. blockId is only a reference; a missing target is not an error. */
export class NavItemDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,64}$/)
  blockId!: string;

  @IsString()
  @Length(1, 24)
  // Only spaces would leave an empty button, which the invitation then drops.
  @Matches(/\S/)
  label!: string;

  @IsOptional()
  @IsIn([...NAV_ICON_KEYS])
  icon?: NavIconKey;
}

/** Fase D3: template-level music option (revision 2 only, checked by config-validator). */
export class TemplateMusicDto {
  @IsOptional()
  @IsBoolean()
  autoplayOnOpen?: boolean;
}

export class CanvasElementDto {
  @IsString()
  @MaxLength(64)
  id: string;

  @IsIn([
    'text',
    'photoFrame',
    'button',
    'divider',
    'ornament',
    'widget',
    'shape',
    'gradientOverlay',
    'video',
    'musicToggle',
    'navMenu',
  ])
  kind:
    | 'text'
    | 'photoFrame'
    | 'button'
    | 'divider'
    | 'ornament'
    | 'widget'
    | 'shape'
    | 'gradientOverlay'
    | 'video'
    | 'musicToggle'
    | 'navMenu';

  @IsString()
  @MaxLength(80)
  label: string;

  @IsIn(['cover', 'page'])
  scope: 'cover' | 'page';

  @IsOptional()
  @IsIn(['free', 'flow', 'sticky'])
  positionMode?: 'free' | 'flow' | 'sticky';

  // Wide DTO ranges: legacy percent ranges are enforced by validateTemplateConfig.
  @IsNumber()
  @Min(-200)
  @Max(2600)
  x: number;

  @IsNumber()
  @Min(-200)
  @Max(2600)
  y: number;

  @IsNumber()
  @Min(5)
  @Max(780)
  width: number;

  @IsInt()
  @Min(1)
  @Max(30)
  zIndex: number;

  @IsNumber()
  @Min(0)
  @Max(1)
  opacity: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  rotation?: number;

  @IsOptional()
  @IsBoolean()
  flipX?: boolean;

  @IsOptional()
  @IsBoolean()
  flipY?: boolean;

  @IsOptional()
  @IsBoolean()
  hidden?: boolean;

  /** Blocks mode: the element starts hidden until a toggleElements action shows it. */
  @IsOptional()
  @IsBoolean()
  startHidden?: boolean;

  @IsOptional()
  @IsBoolean()
  locked?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(/^[a-zA-Z0-9_-]{1,80}$/)
  groupId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  text?: string;

  @IsOptional()
  @IsIn([
    'none',
    'coupleTitle',
    'partnerOneName',
    'partnerTwoName',
    'eventDate',
    'eventTime',
    'locationName',
    'locationAddress',
    'guestName',
    'introText',
    'closingText',
    'partnerOneFullName',
    'partnerTwoFullName',
    'partnerOneFamily',
    'partnerTwoFamily',
    'statement',
    'prayer',
    'prayerSource',
    'secondEventName',
    'secondEventTime',
    'secondEventVenue',
    'secondEventAddress',
  ])
  bindingKey?:
    | 'none'
    | 'coupleTitle'
    | 'partnerOneName'
    | 'partnerTwoName'
    | 'eventDate'
    | 'eventTime'
    | 'locationName'
    | 'locationAddress'
    | 'guestName'
    | 'introText'
    | 'closingText'
    | 'partnerOneFullName'
    | 'partnerTwoFullName'
    | 'partnerOneFamily'
    | 'partnerTwoFamily'
    | 'statement'
    | 'prayer'
    | 'prayerSource'
    | 'secondEventName'
    | 'secondEventTime'
    | 'secondEventVenue'
    | 'secondEventAddress';

  @IsOptional()
  @IsIn([
    'eventDetails',
    'countdown',
    'gallery',
    'rsvp',
    'guestQr',
    'map',
    'rsvpQr',
    'gift',
    'wishes',
    'story',
    'schedule',
  ])
  widgetKey?:
    | 'eventDetails'
    | 'countdown'
    | 'gallery'
    | 'rsvp'
    | 'guestQr'
    | 'map'
    | 'rsvpQr'
    | 'gift'
    | 'wishes'
    | 'story'
    | 'schedule';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7)
  assetOrder?: number;

  /** Blocks mode, ornament only: built-in library key (config-validator checks kind and the key list). */
  @IsOptional()
  @IsString()
  @Matches(ORNAMENT_LIBRARY_KEY_PATTERN)
  libraryKey?: string;

  /** Blocks mode, non-widget elements: click action and press style. */
  @IsOptional()
  @ValidateNested()
  @Type(() => ElementInteractionDto)
  interaction?: ElementInteractionDto;

  /** Blocks mode, revision 2, data widgets except gallery: optional look (Fase E2). */
  @IsOptional()
  @ValidateNested()
  @Type(() => WidgetStyleDto)
  widgetStyle?: WidgetStyleDto;

  /** Fase D3, musicToggle (revision 2): where the button sits; width is the size (24 to 96). */
  @IsOptional()
  @IsIn(['inline', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight'])
  musicDock?: 'inline' | 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

  @IsOptional()
  @IsIn(['circle', 'square', 'none'])
  musicShape?: 'circle' | 'square' | 'none';

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  musicIconColor?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)
  musicBgColor?: string;

  /** Fase D3, navMenu (revision 2): at most 8 items; may be empty or absent while unfinished. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => NavItemDto)
  navItems?: NavItemDto[];

  @IsOptional()
  @IsIn(['top', 'bottom'])
  navDock?: 'top' | 'bottom';

  @IsOptional()
  @IsIn(['row', 'column'])
  navLayout?: 'row' | 'column';

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  navTextColor?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  navActiveColor?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)
  navBgColor?: string;

  @IsOptional()
  @IsIn(STUDIO_FONT_FAMILY_VALUES)
  navFontFamily?: StudioFontFamilyValue;

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(18)
  navFontSize?: number;

  /** Blocks mode: photoFrame shows the template `image` asset with this order. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  imageAssetOrder?: number;

  /** Video element: the template `video` asset with this order (0..2). */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2)
  videoAssetOrder?: number;

  @IsOptional()
  @IsIn(['autoplay', 'tap'])
  videoMode?: 'autoplay' | 'tap';

  @IsOptional()
  @IsIn(['cover', 'contain'])
  videoFit?: 'cover' | 'contain';

  @IsOptional()
  @IsIn(['open-cover', 'scroll-rsvp', 'scroll-map', 'none'])
  buttonAction?: 'open-cover' | 'scroll-rsvp' | 'scroll-map' | 'none';

  @IsOptional()
  @IsIn(STUDIO_FONT_FAMILY_VALUES)
  fontFamily?: StudioFontFamilyValue;

  @IsOptional()
  @IsNumber()
  @Min(8)
  @Max(160)
  fontSizePx?: number;

  /** Fase E1 text style (text elements, revision 2 only). */
  @IsOptional()
  @IsNumber()
  @Min(-5)
  @Max(40)
  letterSpacingPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.8)
  @Max(3)
  lineHeight?: number;

  @IsOptional()
  @IsIn(['none', 'uppercase', 'lowercase', 'capitalize'])
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';

  @IsOptional()
  @IsIn(['none', 'underline', 'line-through'])
  textDecoration?: 'none' | 'underline' | 'line-through';

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)
  textShadowColor?: string;

  @IsOptional()
  @IsNumber()
  @Min(-50)
  @Max(50)
  textShadowX?: number;

  @IsOptional()
  @IsNumber()
  @Min(-50)
  @Max(50)
  textShadowY?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(80)
  textShadowBlur?: number;

  @IsOptional()
  @IsIn(['normal', 'medium', 'semibold', 'bold'])
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';

  @IsOptional()
  @IsIn(['normal', 'italic'])
  fontStyle?: 'normal' | 'italic';

  @IsOptional()
  @IsIn(['left', 'center', 'right'])
  textAlign?: 'left' | 'center' | 'right';

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  color?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)
  bgColor?: string;

  @IsOptional()
  @IsIn(['none', 'shadow', 'lift', 'hollow', 'outline', 'echo', 'neon', 'bg'])
  textEffect?: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';

  @IsOptional()
  @IsIn(['none', 'arch', 'circle', 'square', 'rounded'])
  frameShape?: 'none' | 'arch' | 'circle' | 'square' | 'rounded';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(200)
  cornerRadiusPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  focalX?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  focalY?: number;

  @IsOptional()
  @IsIn(['slide', 'slidePreview', 'slideDown4', 'slideLeft4', 'grid2', 'grid3', 'masonry'])
  galleryLayout?: 'slide' | 'slidePreview' | 'slideDown4' | 'slideLeft4' | 'grid2' | 'grid3' | 'masonry';

  @IsOptional()
  @IsIn(['original', '1:1', '4:5', '3:4', '16:9'])
  galleryAspect?: 'original' | '1:1' | '4:5' | '3:4' | '16:9';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(24)
  galleryGapPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(32)
  galleryRadiusPx?: number;

  @IsOptional()
  @IsBoolean()
  galleryAutoplay?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(2)
  @Max(10)
  galleryIntervalSec?: number;

  @IsOptional()
  @IsBoolean()
  galleryDots?: boolean;

  @IsOptional()
  @IsBoolean()
  galleryArrows?: boolean;

  @IsOptional()
  @IsBoolean()
  galleryShowTitle?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  galleryTitle?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(23, { each: true })
  sampleImageOrders?: number[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(40)
  borderWidthPx?: number;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)
  borderColor?: string;

  @IsOptional()
  @IsIn(['cover', 'contain'])
  fit?: 'cover' | 'contain';

  @IsOptional()
  @IsIn(['none', 'glow', 'drop', 'float', 'outline', 'hard', 'soft'])
  shadow?: 'none' | 'glow' | 'drop' | 'float' | 'outline' | 'hard' | 'soft';

  @IsOptional()
  @IsIn(['off', 'open', 'scroll'])
  enterTrigger?: 'off' | 'open' | 'scroll';

  @IsOptional()
  @IsIn(['none', 'fadeIn', 'fadeInUp', 'fadeInDown', 'fadeInLeft', 'fadeInRight', 'zoomIn', 'rollIn', 'backInUp'])
  enterEffect?: 'none' | 'fadeIn' | 'fadeInUp' | 'fadeInDown' | 'fadeInLeft' | 'fadeInRight' | 'zoomIn' | 'rollIn' | 'backInUp';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  enterDelaySec?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.2)
  @Max(3)
  enterDurationSec?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(120)
  enterDistancePx?: number;

  @IsOptional()
  @IsIn(['none', 'float-slow', 'float-reverse', 'fly-across', 'sway-gentle', 'pulse-glow'])
  animation?: 'none' | 'float-slow' | 'float-reverse' | 'fly-across' | 'sway-gentle' | 'pulse-glow';

  @IsOptional()
  @IsNumber()
  @Min(2)
  @Max(20)
  durationSec?: number;

  // Blocks mode: x, y, width are px in the 390-wide frame and scope is ignored.
  @IsOptional()
  @IsIn(['top', 'center', 'bottom'])
  anchorY?: 'top' | 'center' | 'bottom';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2400)
  heightPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2400)
  marginTopPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2400)
  marginBottomPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2400)
  stickyTopPx?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  fallbackText?: string;

  @IsOptional()
  @IsIn(['rect', 'circle', 'arch'])
  shapeKind?: 'rect' | 'circle' | 'arch';

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR)
  fillColor?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => BlockGradientDto)
  gradient?: BlockGradientDto;
}

export class BlockHeightDto {
  @IsIn(['auto', 'screen', 'fixed'])
  mode: 'auto' | 'screen' | 'fixed';

  @IsOptional()
  @IsNumber()
  @Min(120)
  @Max(2400)
  px?: number;

  /** Minimum design height of an `auto` block (keeps the height of upgraded legacy blocks). */
  @IsOptional()
  @IsNumber()
  @Min(120)
  @Max(2400)
  minPx?: number;
}

export class BlockOverlayDto {
  @IsIn(['none', 'bottom', 'top', 'left', 'right', 'edges', 'even'])
  direction: 'none' | 'bottom' | 'top' | 'left' | 'right' | 'edges' | 'even';

  @IsString()
  @Matches(HEX_COLOR)
  color: string;

  @IsNumber()
  @Min(0)
  @Max(1)
  opacity: number;

  @IsNumber()
  @Min(10)
  @Max(100)
  reach: number;
}

export class BlockBackgroundDto {
  @IsIn(['none', 'color', 'gradient', 'image', 'video'])
  type: 'none' | 'color' | 'gradient' | 'image' | 'video';

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR)
  color?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => BlockGradientDto)
  gradient?: BlockGradientDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  imageAssetOrder?: number;

  /** type 'video': the template `video` asset with this order (0..2). */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2)
  videoAssetOrder?: number;

  @IsOptional()
  @IsIn(['cover', 'contain', 'repeat'])
  fit?: 'cover' | 'contain' | 'repeat';

  @IsOptional()
  @ValidateNested()
  @Type(() => BlockOverlayDto)
  overlay?: BlockOverlayDto;
}

export class StudioBlockDto {
  @IsString()
  @MaxLength(64)
  id: string;

  @IsIn([
    'cover',
    'custom',
    'greeting',
    'eventDetails',
    'countdown',
    'gallery',
    'location',
    'rsvp',
    'guestQr',
    'gift',
    'wishes',
    'closing',
    'popup',
  ])
  kind:
    | 'cover'
    | 'custom'
    | 'greeting'
    | 'eventDetails'
    | 'countdown'
    | 'gallery'
    | 'location'
    | 'rsvp'
    | 'guestQr'
    | 'gift'
    | 'wishes'
    | 'closing'
    | 'popup';

  @IsString()
  @MaxLength(80)
  label: string;

  @IsOptional()
  @IsBoolean()
  hidden?: boolean;

  @ValidateNested()
  @Type(() => BlockHeightDto)
  height: BlockHeightDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => BlockBackgroundDto)
  background?: BlockBackgroundDto;

  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => CanvasElementDto)
  elements: CanvasElementDto[];
}

export class TemplateConfigDto {
  @IsInt()
  @Equals(1)
  version: number;

  @ValidateNested()
  @Type(() => ThemeConfigDto)
  theme: ThemeConfigDto;

  @ValidateNested()
  @Type(() => TypographyConfigDto)
  typography: TypographyConfigDto;

  @IsArray()
  @ArrayMaxSize(9)
  @ValidateNested({ each: true })
  @Type(() => SectionConfigDto)
  sections: SectionConfigDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateLayoutConfigDto)
  layout?: TemplateLayoutConfigDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateEntranceConfigDto)
  entrance?: TemplateEntranceConfigDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateBackgroundMediaDto)
  backgroundMedia?: TemplateBackgroundMediaDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateCatalogMetaDto)
  catalogMeta?: TemplateCatalogMetaDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => AnimatedLayerConfigDto)
  animatedLayers?: AnimatedLayerConfigDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => CanvasElementDto)
  canvasElements?: CanvasElementDto[];

  @IsOptional()
  @IsIn(['legacy', 'blocks'])
  layoutMode?: 'legacy' | 'blocks';

  @IsOptional()
  @IsIn([1, 2])
  renderRevision?: 1 | 2;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(16)
  @ValidateNested({ each: true })
  @Type(() => StudioBlockDto)
  blocks?: StudioBlockDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateSampleDataDto)
  sampleData?: TemplateSampleDataDto;

  /** Fase D3: music options, revision 2 blocks only (checked by config-validator). */
  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateMusicDto)
  music?: TemplateMusicDto;
}
