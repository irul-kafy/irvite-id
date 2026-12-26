/**
 * Shared types for preview protocol.
 *
 * These mirror TemplateConfigV1 from web-admin/template-studio-model.ts
 * but are kept as a local copy to avoid a package dependency.
 * The shapes MUST remain structurally identical.
 */

export interface ThemeColors {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  textColor: string;
}

export interface Typography {
  headingFont: string;
  bodyFont: string;
}

export interface SectionConfig {
  id: string;
  enabled: boolean;
  order: number;
  variant: string;
}

export interface TemplateConfigV1 {
  version: 1;
  theme: ThemeColors;
  typography: Typography;
  sections: SectionConfig[];
  canvasElements?: CanvasElement[];
  layoutMode?: 'legacy' | 'blocks';
  /** 1 = original rendering, 2 = fixed rendering. Missing means 1. */
  renderRevision?: 1 | 2;
  blocks?: StudioBlock[];
  /** Fase D3: music options, revision 2 blocks only. Absent means autoplay off. */
  music?: { autoplayOnOpen?: boolean };
}

// ── Blocks mode (mirror of web-admin studio-blocks.ts) ──

export type AnchorY = 'top' | 'center' | 'bottom';

export type StudioBlockKind =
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

export interface BlockHeight {
  mode: 'auto' | 'screen' | 'fixed';
  px?: number;
  /** Minimum design height (px) of an `auto` block. */
  minPx?: number;
}

export interface BlockOverlay {
  direction: 'none' | 'bottom' | 'top' | 'left' | 'right' | 'edges' | 'even';
  color: string;
  opacity: number;
  reach: number;
}

export interface BlockBackground {
  type: 'none' | 'color' | 'gradient' | 'image' | 'video';
  color?: string;
  gradient?: { from: string; to: string; angle: number };
  imageAssetOrder?: number;
  /** type 'video': template `video` asset order (0..2). */
  videoAssetOrder?: number;
  fit?: 'cover' | 'contain' | 'repeat';
  overlay?: BlockOverlay;
}

export type GalleryLayout =
  | 'slide'
  | 'slidePreview'
  | 'slideDown4'
  | 'slideLeft4'
  | 'grid2'
  | 'grid3'
  | 'masonry';
export type GalleryAspect = 'original' | '1:1' | '4:5' | '3:4' | '16:9';

export type CanvasElementKind =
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

/** Fase D3 musicToggle: `inline` sits in its block, the others stick to a screen corner. */
export type MusicDock = 'inline' | 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';
export type MusicShape = 'circle' | 'square' | 'none';
export type NavIcon = 'home' | 'heart' | 'calendar' | 'pin' | 'photo' | 'message' | 'gift' | 'music' | 'users' | 'info';
export type NavDock = 'top' | 'bottom';
/** One item: `column` = icon above the label, `row` = icon beside it. The bar itself is always horizontal. */
export type NavLayout = 'row' | 'column';

/** One navMenu item. `blockId` is only a reference: a missing target is kept. */
export interface NavItem {
  blockId: string;
  /** 1 to 24 characters */
  label: string;
  icon?: NavIcon;
}

export type CanvasBindingKey =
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

export type CanvasWidgetKey =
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

/** Mirrors CanvasElement in web-admin template-studio-model.ts, field for field. */
export type InteractionAction =
  | 'openInvitation'
  | 'jumpToBlock'
  | 'openLink'
  | 'whatsapp'
  | 'maps'
  | 'copyText'
  | 'zoomPhoto'
  | 'addToCalendar'
  | 'openPopup'
  | 'toggleElements'
  | 'music';
/** Fase D3: what a `music` action does to the background music. */
export type MusicMode = 'play' | 'pause' | 'toggle';
export type PressStyle = 'none' | 'shrink' | 'brighten' | 'shadow';
export type PressEffect = 'none' | 'shake' | 'pulse' | 'spin' | 'bounce';

export interface ElementInteraction {
  action: InteractionAction;
  blockId?: string;
  /** openPopup: id of a popup block. */
  popupBlockId?: string;
  /** toggleElements: ids of the elements to show/hide (1 to 10). */
  targetIds?: string[];
  /** music: required (Fase D3). */
  musicMode?: MusicMode;
  url?: string;
  phone?: string;
  message?: string;
  query?: string;
  text?: string;
  press?: PressStyle;
  pressEffect?: PressEffect;
}

/** Optional look of one data widget (Fase E2). Same shape as the API DTO. */
export interface WidgetStyle {
  /** #RRGGBB */
  textColor?: string;
  /** #RRGGBB */
  accentColor?: string;
  /** #RRGGBB or #RRGGBBAA */
  backgroundColor?: string;
  /** #RRGGBB or #RRGGBBAA */
  borderColor?: string;
  /** 0-20 */
  borderWidthPx?: number;
  /** 0-80 */
  cornerRadiusPx?: number;
  fontFamily?: 'heading' | 'body' | 'INTER' | 'PLAYFAIR_DISPLAY' | 'LORA' | 'MONTSERRAT';
}

export interface CanvasElement {
  id: string;
  kind: CanvasElementKind;
  label: string;
  scope: 'cover' | 'page';
  positionMode?: 'free' | 'flow' | 'sticky';
  x: number;
  y: number;
  width: number;
  zIndex: number;
  opacity: number;
  rotation?: number;
  flipX?: boolean;
  flipY?: boolean;
  hidden?: boolean;
  /** Blocks mode (revision 2): the element is hidden on load until a toggleElements action shows it. */
  startHidden?: boolean;
  locked?: boolean;
  /** Single-level group membership id (Fase C1.4). */
  groupId?: string;
  text?: string;
  bindingKey?: CanvasBindingKey;
  widgetKey?: CanvasWidgetKey;
  /** Fase E2: optional widget look (revision 2, data widgets except gallery). */
  widgetStyle?: WidgetStyle;
  assetOrder?: number;
  /** Ornament only: built-in library ornament key (`^[a-z0-9-]{1,60}$`, from the manifest); replaces assetOrder. */
  libraryKey?: string;
  /** Blocks mode: photoFrame shows the template `image` asset with this order (0..23). */
  imageAssetOrder?: number;
  /** Video element: template `video` asset order (0..2). */
  videoAssetOrder?: number;
  videoMode?: 'autoplay' | 'tap';
  videoFit?: 'cover' | 'contain';
  buttonAction?: 'open-cover' | 'scroll-rsvp' | 'scroll-map' | 'none';
  /** Blocks mode, non-widget only: one click action and press style. Wins over `buttonAction`. */
  interaction?: ElementInteraction;
  fontFamily?: 'heading' | 'body' | 'INTER' | 'PLAYFAIR_DISPLAY' | 'LORA' | 'MONTSERRAT';
  fontSizePx?: number;
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textAlign?: 'left' | 'center' | 'right';
  color?: string;
  bgColor?: string;
  textEffect?: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';
  /** Text style (Fase E1, revision 2, text only). Ranges: letterSpacingPx -5..40, lineHeight 0.8..3, shadow X/Y -50..50, blur 0..80. */
  letterSpacingPx?: number;
  lineHeight?: number;
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  textDecoration?: 'none' | 'underline' | 'line-through';
  textShadowColor?: string;
  textShadowX?: number;
  textShadowY?: number;
  textShadowBlur?: number;
  frameShape?: 'none' | 'arch' | 'circle' | 'square' | 'rounded';
  /** Photo corner radius in px (0..200, default 16). */
  cornerRadiusPx?: number;
  /** Photo focal point in percent (0..100). default 50. */
  focalX?: number;
  focalY?: number;
  /** Gallery widget settings (only meaningful on widgetKey 'gallery'). */
  galleryLayout?: GalleryLayout;
  galleryAspect?: GalleryAspect;
  /** 0..24 */
  galleryGapPx?: number;
  /** 0..32 */
  galleryRadiusPx?: number;
  galleryAutoplay?: boolean;
  /** 2..10 */
  galleryIntervalSec?: number;
  galleryDots?: boolean;
  galleryArrows?: boolean;
  galleryShowTitle?: boolean;
  /** max 60 chars */
  galleryTitle?: string;
  /** Sample photo orders for the studio preview (max 24, 0..23, unique). */
  sampleImageOrders?: number[];
  /** Photo border width in px (0..40, default 0). */
  borderWidthPx?: number;
  /** `#RRGGBB` or `#RRGGBBAA`. */
  borderColor?: string;
  /** Photo fit inside its box (default cover). */
  fit?: 'cover' | 'contain';
  shadow?: 'none' | 'glow' | 'drop' | 'float' | 'outline' | 'hard' | 'soft';
  enterTrigger?: 'off' | 'open' | 'scroll';
  enterEffect?: 'none' | 'fadeIn' | 'fadeInUp' | 'fadeInDown' | 'fadeInLeft' | 'fadeInRight' | 'zoomIn' | 'rollIn' | 'backInUp';
  enterDelaySec?: number;
  enterDurationSec?: number;
  enterDistancePx?: number;
  animation?: 'none' | 'float-slow' | 'float-reverse' | 'fly-across' | 'sway-gentle' | 'pulse-glow';
  durationSec?: number;
  // Blocks mode: x, y, width are px in the 390-wide frame and scope is ignored.
  anchorY?: AnchorY;
  heightPx?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  stickyTopPx?: number;
  fallbackText?: string;
  shapeKind?: 'rect' | 'circle' | 'arch';
  fillColor?: string;
  gradient?: { from: string; to: string; angle: number };
  /** Fase D3, musicToggle (revision 2). The size is `width` (24..96 px). Default `inline`. */
  musicDock?: MusicDock;
  musicShape?: MusicShape;
  /** #RRGGBB */
  musicIconColor?: string;
  /** #RRGGBB or #RRGGBBAA */
  musicBgColor?: string;
  /** Fase D3, navMenu (revision 2, one per template): at most 8 items. */
  navItems?: NavItem[];
  navDock?: NavDock;
  navLayout?: NavLayout;
  /** #RRGGBB */
  navTextColor?: string;
  /** #RRGGBB */
  navActiveColor?: string;
  /** #RRGGBB or #RRGGBBAA */
  navBgColor?: string;
  navFontFamily?: 'heading' | 'body' | 'INTER' | 'PLAYFAIR_DISPLAY' | 'LORA' | 'MONTSERRAT';
  /** 10..18 */
  navFontSize?: number;
}

export interface StudioBlock {
  id: string;
  kind: StudioBlockKind;
  label: string;
  hidden?: boolean;
  height: BlockHeight;
  background?: BlockBackground;
  elements: CanvasElement[];
}
