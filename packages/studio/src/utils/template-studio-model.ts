/**
 * Template Studio Model — Pure functions for editor state management.
 * No React, no DOM, no side effects. Testable with node:test.
 */

import { eventDetailsOptional, validateBlocks, type AnchorY, type StudioBlock } from './studio-blocks';
import type { ElementScene } from './scene-math';
import { STUDIO_FONT_KEYS, type StudioFontFamilyValue } from './studio-fonts';

// ── Types ──

export interface ThemeColors {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  textColor: string;
}

export type ThemeColorKey = keyof ThemeColors;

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

export interface TemplateLayoutConfig {
  coverStyle?: 'full' | 'arch' | 'card';
  cardStyle?: 'solid' | 'glass' | 'outline';
  cornerRadius?: 'sharp' | 'soft' | 'rounded';
  photoFrame?: 'arch' | 'circle' | 'oval' | 'rounded';
  galleryStyle?: 'grid' | 'masonry' | 'carousel';
  sectionDivider?: 'line' | 'diamond' | 'wave' | 'none';
  bgOverlayTone?: 'dark' | 'light';
  bgOverlayOpacity?: number;
  navbarStyle?: 'floating-pill' | 'docked' | 'dots' | 'none';
}

export const COVER_TRANSITION_IDS = [
  'slide-up',
  'slide-down',
  'fade-zoom',
  'fade-blur',
  'split-curtain',
  'split-vertical',
  'iris-out',
  'book-flip',
  'envelope-flip',
  'zoom-out',
  'double-door',
  'diagonal-wipe',
] as const;

export type CoverTransitionId = (typeof COVER_TRANSITION_IDS)[number];

export const ENTER_EFFECT_IDS = [
  'none',
  'fadeIn',
  'fadeInUp',
  'fadeInDown',
  'fadeInLeft',
  'fadeInRight',
  'zoomIn',
  'rollIn',
  'backInUp',
  'blurIn',
  'wipeUp',
  'wipeRight',
  'flipInX',
  'flipInY',
  'scaleDown',
  'swingIn',
  'bounceIn',
  'standUp',
] as const;

export type EnterEffectId = (typeof ENTER_EFFECT_IDS)[number];

export const LOOP_ANIMATION_IDS = [
  'none',
  'float-slow',
  'float-reverse',
  'fly-across',
  'sway-gentle',
  'pulse-glow',
  'spin-slow',
  'twinkle',
  'heartbeat',
  'breathe',
  'drift-down',
  'pendulum',
] as const;

export type LoopAnimationId = (typeof LOOP_ANIMATION_IDS)[number];

export interface TemplateEntranceConfig {
  coverTransition?: CoverTransitionId;
  sectionReveal?: 'fade-up' | 'scale-in' | 'slide-alternate' | 'blur-reveal' | 'none';
  speed?: 'fast' | 'normal' | 'elegant';
}

export interface TemplateBackgroundMedia {
  type?: 'color' | 'image' | 'video';
  scope?: 'cover' | 'page';
  posterAssetOrder?: number;
}

export interface TemplateCatalogMeta {
  category?: string;
  tagline?: string;
  language?: 'id' | 'en';
}

export interface AnimatedLayerConfig {
  id: string;
  assetOrder: number;
  label: string;
  scope: 'cover' | 'hero' | 'floating';
  x: number;
  y: number;
  width: number;
  zIndex: number;
  opacity: number;
  enterAnimation?: 'fade-in' | 'zoom-in' | 'slide-up' | 'none';
  animation: LoopAnimationId;
  durationSec: number;
  parallax?: boolean;
  hidden?: boolean;
  rotation?: number;
  flipX?: boolean;
  flipY?: boolean;
  frameShape?: 'none' | 'arch' | 'circle' | 'square';
  shadow?: 'none' | 'glow' | 'drop' | 'float' | 'outline' | 'hard';
  textEffect?: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';
  positionMode?: 'free' | 'flow' | 'sticky';
  locked?: boolean;
  enterTrigger?: 'off' | 'open' | 'scroll';
  enterEffect?: EnterEffectId;
  enterDelaySec?: number;
  enterDurationSec?: number;
  enterDistancePx?: number;
  infiniteAnimation?: boolean;
}

export interface TemplateSampleData {
  partnerOneName?: string;
  partnerTwoName?: string;
  eventDateLabel?: string;
  locationLabel?: string;
  introText?: string;
  closingText?: string;
  musicLabel?: string;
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
export type PressStyle = 'none' | 'shrink' | 'brighten' | 'shadow';
export type PressEffect = 'none' | 'shake' | 'pulse' | 'spin' | 'bounce';

/** Fase D3: what a `music` action does to the background music. */
export type MusicMode = 'play' | 'pause' | 'toggle';
/** Fase D3 musicToggle: `inline` sits in its block, the others stick to a screen corner. */
export type MusicDock = 'inline' | 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';
export type MusicShape = 'circle' | 'square' | 'none';
export type NavIcon = 'home' | 'heart' | 'calendar' | 'pin' | 'photo' | 'message' | 'gift' | 'music' | 'users' | 'info';
export type NavDock = 'top' | 'bottom';
/** One item: `column` = icon above the label, `row` = icon beside it. The bar itself is always horizontal. */
export type NavLayout = 'row' | 'column';

/** One navMenu item. `blockId` is only a reference: a missing target is kept and raises a warning. */
export interface NavItem {
  blockId: string;
  /** 1 to 24 characters */
  label: string;
  icon?: NavIcon;
}

/** One click action plus press style on an element (Fase D1); blocks mode only, never on widgets. */
export interface ElementInteraction {
  action: InteractionAction;
  blockId?: string;
  /** openPopup: id of a popup block. */
  popupBlockId?: string;
  /** toggleElements: ids of the elements to show/hide (1 to 10). */
  targetIds?: string[];
  url?: string;
  phone?: string;
  message?: string;
  query?: string;
  text?: string;
  press?: PressStyle;
  pressEffect?: PressEffect;
  /** music: required once the action is chosen (Fase D3). */
  musicMode?: MusicMode;
}

/** Optional look of one data widget (Fase E2); revision 2 blocks mode, never on gallery. Same shape as the API DTO. */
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
  fontFamily?: StudioFontFamilyValue;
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
  /** Blocks mode (revision 2): hidden when the invitation loads, shown by a toggleElements action. */
  startHidden?: boolean;
  locked?: boolean;
  /** Single-level group membership id (Fase C1.4); omitted when ungrouped. */
  groupId?: string;
  text?: string;
  bindingKey?: CanvasBindingKey;
  widgetKey?: CanvasWidgetKey;
  /** Fase E2: optional widget look (revision 2, data widgets except gallery). */
  widgetStyle?: WidgetStyle;
  /** Fase D3, musicToggle (revision 2). The size is `width` (24..96 px). Default `inline`. */
  musicDock?: MusicDock;
  musicShape?: MusicShape;
  /** #RRGGBB */
  musicIconColor?: string;
  /** #RRGGBB or #RRGGBBAA */
  musicBgColor?: string;
  /** Fase D3, navMenu (revision 2, one per template): at most 8 items; may be empty or absent while unfinished. */
  navItems?: NavItem[];
  navDock?: NavDock;
  navLayout?: NavLayout;
  /** #RRGGBB */
  navTextColor?: string;
  /** #RRGGBB */
  navActiveColor?: string;
  /** #RRGGBB or #RRGGBBAA */
  navBgColor?: string;
  navFontFamily?: StudioFontFamilyValue;
  /** 10..18 */
  navFontSize?: number;
  assetOrder?: number;
  /** Ornament only: built-in library ornament key (`^[a-z0-9-]{1,60}$`, from the manifest); replaces assetOrder. */
  libraryKey?: string;
  /** Blocks mode: photoFrame shows the template `image` asset with this order (0..23). */
  imageAssetOrder?: number;
  /** Video element: the template `video` asset with this order (0..2). */
  videoAssetOrder?: number;
  /** `autoplay` (default): muted loop. `tap`: poster with a play badge, sound after a tap. */
  videoMode?: 'autoplay' | 'tap';
  /** Default `cover`. */
  videoFit?: 'cover' | 'contain';
  buttonAction?: 'open-cover' | 'scroll-rsvp' | 'scroll-map' | 'none';
  /** Click action + press style (Fase D1). When set it wins over `buttonAction`. */
  interaction?: ElementInteraction;
  fontFamily?: StudioFontFamilyValue;
  fontSizePx?: number;
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textAlign?: 'left' | 'center' | 'right';
  color?: string;
  bgColor?: string;
  textEffect?: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';
  /** Text style (Fase E1, text elements, revision 2 only). -5..40 px. */
  letterSpacingPx?: number;
  /** 0.8..3 (renderer default 1.35). */
  lineHeight?: number;
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  textDecoration?: 'none' | 'underline' | 'line-through';
  /** `#RRGGBB` or `#RRGGBBAA`. Only renders while `textEffect` is none/absent. */
  textShadowColor?: string;
  /** -50..50 */
  textShadowX?: number;
  /** -50..50 */
  textShadowY?: number;
  /** 0..80 */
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
  enterEffect?: EnterEffectId;
  enterDelaySec?: number;
  enterDurationSec?: number;
  enterDistancePx?: number;
  animation?: LoopAnimationId;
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
  /** Panggung 3D: depth and timing inside a block that has a `scene` (free elements only). */
  scene?: ElementScene;
}

export interface TemplateConfigV1 {
  version: 1;
  theme: ThemeColors;
  typography: Typography;
  sections: SectionConfig[];
  layout?: TemplateLayoutConfig;
  entrance?: TemplateEntranceConfig;
  backgroundMedia?: TemplateBackgroundMedia;
  catalogMeta?: TemplateCatalogMeta;
  animatedLayers?: AnimatedLayerConfig[];
  canvasElements?: CanvasElement[];
  layoutMode?: 'legacy' | 'blocks';
  /** 1 = original rendering, 2 = fixed rendering. Missing means 1. */
  renderRevision?: 1 | 2;
  blocks?: StudioBlock[];
  sampleData?: TemplateSampleData;
  /** Fase D3: music options, revision 2 blocks only. Absent means autoplay off. */
  music?: TemplateMusicOptions;
}

export interface TemplateMusicOptions {
  /** Start the music when the guest presses Buka Undangan. Default off. */
  autoplayOnOpen?: boolean;
}

export interface EditorSnapshot {
  name: string;
  config: TemplateConfigV1;
}

export interface CreatePayload {
  name: string;
  themeCode: string;
  config: TemplateConfigV1;
}

export interface UpdatePayload {
  name: string;
  config: TemplateConfigV1;
}

export interface PreviewMessagePayload {
  name: string;
  config: TemplateConfigV1;
}

export interface PreviewMessage {
  type: 'TEMPLATE_PREVIEW_UPDATE';
  version: 1;
  payload: PreviewMessagePayload;
}

export interface ValidationError {
  field: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

// ── Constants ──

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const ALLOWED_FONTS = STUDIO_FONT_KEYS;

export const SECTION_IDS = [
  'hero', 'greeting', 'eventDetails', 'countdown',
  'gallery', 'location', 'rsvp', 'guestQr', 'closing',
] as const;

export const SECTION_LABELS: Record<string, string> = {
  hero: 'Sampul Utama',
  greeting: 'Salam Pembuka',
  eventDetails: 'Detail Acara',
  countdown: 'Hitung Mundur',
  gallery: 'Galeri Foto',
  location: 'Lokasi Acara',
  rsvp: 'Konfirmasi Kehadiran (RSVP)',
  guestQr: 'QR Tamu',
  closing: 'Penutup',
};

export type PresetId = 'classic-elegance' | 'modern-minimal' | 'romantic-garden';

// ── Presets ──

const PRESETS: Record<PresetId, TemplateConfigV1> = {
  'classic-elegance': {
    version: 1,
    theme: {
      primaryColor: '#1c1917',
      secondaryColor: '#78716c',
      backgroundColor: '#fafaf9',
      textColor: '#292524',
    },
    typography: {
      headingFont: 'PLAYFAIR_DISPLAY',
      bodyFont: 'LORA',
    },
    sections: [
      { id: 'hero', enabled: true, order: 1, variant: 'default' },
      { id: 'greeting', enabled: true, order: 2, variant: 'default' },
      { id: 'eventDetails', enabled: true, order: 3, variant: 'default' },
      { id: 'countdown', enabled: true, order: 4, variant: 'default' },
      { id: 'gallery', enabled: true, order: 5, variant: 'default' },
      { id: 'location', enabled: true, order: 6, variant: 'default' },
      { id: 'rsvp', enabled: true, order: 7, variant: 'default' },
      { id: 'guestQr', enabled: false, order: 8, variant: 'default' },
      { id: 'closing', enabled: true, order: 9, variant: 'default' },
    ],
  },
  'modern-minimal': {
    version: 1,
    theme: {
      primaryColor: '#111827',
      secondaryColor: '#6b7280',
      backgroundColor: '#ffffff',
      textColor: '#111827',
    },
    typography: {
      headingFont: 'MONTSERRAT',
      bodyFont: 'INTER',
    },
    sections: [
      { id: 'hero', enabled: true, order: 1, variant: 'default' },
      { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
      { id: 'greeting', enabled: true, order: 3, variant: 'default' },
      { id: 'location', enabled: true, order: 4, variant: 'default' },
      { id: 'rsvp', enabled: true, order: 5, variant: 'default' },
      { id: 'gallery', enabled: false, order: 6, variant: 'default' },
      { id: 'countdown', enabled: false, order: 7, variant: 'default' },
      { id: 'guestQr', enabled: false, order: 8, variant: 'default' },
      { id: 'closing', enabled: false, order: 9, variant: 'default' },
    ],
  },
  'romantic-garden': {
    version: 1,
    theme: {
      primaryColor: '#881337',
      secondaryColor: '#9f1239',
      backgroundColor: '#fff1f2',
      textColor: '#4c0519',
    },
    typography: {
      headingFont: 'PLAYFAIR_DISPLAY',
      bodyFont: 'INTER',
    },
    sections: [
      { id: 'hero', enabled: true, order: 1, variant: 'default' },
      { id: 'greeting', enabled: true, order: 2, variant: 'default' },
      { id: 'eventDetails', enabled: true, order: 3, variant: 'default' },
      { id: 'gallery', enabled: true, order: 4, variant: 'default' },
      { id: 'countdown', enabled: true, order: 5, variant: 'default' },
      { id: 'location', enabled: true, order: 6, variant: 'default' },
      { id: 'rsvp', enabled: true, order: 7, variant: 'default' },
      { id: 'guestQr', enabled: false, order: 8, variant: 'default' },
      { id: 'closing', enabled: true, order: 9, variant: 'default' },
    ],
  },
};

export const PRESET_META: Record<PresetId, { label: string }> = {
  'classic-elegance': { label: 'Classic Elegance' },
  'modern-minimal': { label: 'Modern Minimal' },
  'romantic-garden': { label: 'Romantic Garden' },
};

// ── Preset Functions ──

export function createPresetConfig(presetId: PresetId): TemplateConfigV1 {
  const preset = PRESETS[presetId];
  return JSON.parse(JSON.stringify(preset)) as TemplateConfigV1;
}

export function getPresetIds(): PresetId[] {
  return Object.keys(PRESETS) as PresetId[];
}

// ── Color Functions ──

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_REGEX.test(value);
}

const HEX_COLOR_ALPHA_REGEX = /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/;

/** `#RRGGBB` or `#RRGGBBAA` (only bgColor and borderColor accept alpha). */
export function isValidHexColorAlpha(value: string): boolean {
  return HEX_COLOR_ALPHA_REGEX.test(value);
}

export function updateThemeColor(
  config: TemplateConfigV1,
  colorKey: ThemeColorKey,
  value: string,
): TemplateConfigV1 {
  return {
    ...config,
    theme: {
      ...config.theme,
      [colorKey]: value,
    },
  };
}

// ── Typography Functions ──

export function isAllowedFont(fontKey: string): boolean {
  return (ALLOWED_FONTS as readonly string[]).includes(fontKey);
}

export function updateTypography(
  config: TemplateConfigV1,
  field: 'headingFont' | 'bodyFont',
  fontKey: string,
): TemplateConfigV1 {
  return {
    ...config,
    typography: {
      ...config.typography,
      [field]: fontKey,
    },
  };
}

// ── Section Functions ──

export function normalizeSectionOrder(sections: SectionConfig[]): SectionConfig[] {
  return sections.map((s, i) => ({ ...s, order: i + 1 }));
}

export function toggleSection(
  config: TemplateConfigV1,
  sectionId: string,
  enabled: boolean,
): TemplateConfigV1 {
  // eventDetails cannot be disabled
  if (sectionId === 'eventDetails' && !enabled) {
    return config;
  }

  const sections = config.sections.map((s) =>
    s.id === sectionId ? { ...s, enabled } : s
  );

  return { ...config, sections };
}

export function moveSection(
  config: TemplateConfigV1,
  sectionId: string,
  direction: 'up' | 'down',
): TemplateConfigV1 {
  const sorted = [...config.sections].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((s) => s.id === sectionId);

  if (idx === -1) return config;
  if (direction === 'up' && idx === 0) return config;
  if (direction === 'down' && idx === sorted.length - 1) return config;

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  const newSections = [...sorted];
  [newSections[idx], newSections[swapIdx]] = [newSections[swapIdx], newSections[idx]];

  return { ...config, sections: normalizeSectionOrder(newSections) };
}

export function reorderSections(
  config: TemplateConfigV1,
  fromIndex: number,
  toIndex: number,
): TemplateConfigV1 {
  const sorted = [...config.sections].sort((a, b) => a.order - b.order);

  if (fromIndex < 0 || fromIndex >= sorted.length) return config;
  if (toIndex < 0 || toIndex >= sorted.length) return config;
  if (fromIndex === toIndex) return config;

  const [moved] = sorted.splice(fromIndex, 1);
  sorted.splice(toIndex, 0, moved);

  return { ...config, sections: normalizeSectionOrder(sorted) };
}

// ── Snapshot / Dirty ──

export function createEditorSnapshot(name: string, config: TemplateConfigV1): EditorSnapshot {
  return {
    name,
    config: JSON.parse(JSON.stringify(config)) as TemplateConfigV1,
  };
}

export function isEditorDirty(initial: EditorSnapshot, current: EditorSnapshot): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

// ── Payload ──

/** Render revision stamped on every blocks config saved by the studio. */
export const CURRENT_RENDER_REVISION = 2 as const;

export function buildTemplatePayload(
  snapshot: EditorSnapshot,
  mode: 'create' | 'edit',
  themeCode: string = 'GENERIC',
): CreatePayload | UpdatePayload {
  const config: TemplateConfigV1 = {
    ...snapshot.config,
    sections: normalizeSectionOrder(
      [...snapshot.config.sections].sort((a, b) => a.order - b.order)
    ),
    ...(snapshot.config.layoutMode === 'blocks'
      ? { renderRevision: CURRENT_RENDER_REVISION }
      : {}),
  };

  if (mode === 'create') {
    return {
      name: snapshot.name,
      themeCode,
      config,
    };
  }

  return {
    name: snapshot.name,
    config,
  };
}

export function buildPreviewMessage(snapshot: EditorSnapshot): PreviewMessage {
  return {
    type: 'TEMPLATE_PREVIEW_UPDATE',
    version: 1,
    payload: {
      name: snapshot.name,
      config: {
        ...snapshot.config,
        sections: normalizeSectionOrder(
          [...snapshot.config.sections].sort((a, b) => a.order - b.order)
        ),
      },
    },
  };
}

export function updateCatalogMeta(
  config: TemplateConfigV1,
  patch: Partial<TemplateCatalogMeta>,
): TemplateConfigV1 {
  return {
    ...config,
    catalogMeta: {
      ...(config.catalogMeta ?? {}),
      ...patch,
    },
  };
}

export function updateSampleData(
  config: TemplateConfigV1,
  patch: Partial<TemplateSampleData>,
): TemplateConfigV1 {
  return {
    ...config,
    sampleData: {
      ...(config.sampleData ?? {}),
      ...patch,
    },
  };
}

export const COVER_TEXT_LIGHT = '#FDF9F4';
export const COVER_TEXT_ACCENT = '#E8D5A0';

export function createDefaultCanvasElements(config: TemplateConfigV1): CanvasElement[] {
  const primary = config.theme.primaryColor || '#19382C';
  const secondary = config.theme.secondaryColor || '#C5A365';
  // The GENERIC cover always renders on a dark backdrop (or a photo/video with
  // a scrim), so cover text uses light tones instead of the page text colours.
  const coverText = COVER_TEXT_LIGHT;
  const coverAccent = COVER_TEXT_ACCENT;

  return [
    {
      id: 'el_cover_eyebrow',
      kind: 'text',
      label: 'Teks Pembuka Sampul',
      scope: 'cover',
      positionMode: 'free',
      x: 50,
      y: 22,
      width: 82,
      zIndex: 5,
      opacity: 1,
      text: 'Undangan Pernikahan',
      bindingKey: 'none',
      fontFamily: 'body',
      fontSizePx: 12,
      fontWeight: 'semibold',
      textAlign: 'center',
      color: coverAccent,
      enterTrigger: 'open',
      enterEffect: 'fadeInDown',
    },
    {
      id: 'el_cover_names',
      kind: 'text',
      label: 'Nama Mempelai (Sampul)',
      scope: 'cover',
      positionMode: 'free',
      x: 50,
      y: 35,
      width: 88,
      zIndex: 6,
      opacity: 1,
      bindingKey: 'coupleTitle',
      fontFamily: 'heading',
      fontSizePx: 34,
      fontStyle: 'italic',
      textAlign: 'center',
      color: coverText,
      enterTrigger: 'open',
      enterEffect: 'fadeInUp',
    },
    {
      id: 'el_cover_divider',
      kind: 'divider',
      label: 'Pemisah Sampul',
      scope: 'cover',
      positionMode: 'free',
      x: 50,
      y: 46,
      width: 48,
      zIndex: 5,
      opacity: 0.85,
      color: coverAccent,
    },
    {
      id: 'el_cover_date',
      kind: 'text',
      label: 'Tanggal Acara (Sampul)',
      scope: 'cover',
      positionMode: 'free',
      x: 50,
      y: 54,
      width: 78,
      zIndex: 5,
      opacity: 0.9,
      bindingKey: 'eventDate',
      fontFamily: 'body',
      fontSizePx: 14,
      textAlign: 'center',
      color: coverText,
    },
    {
      id: 'el_cover_guest',
      kind: 'text',
      label: 'Sapaan Tamu (Kepada Yth.)',
      scope: 'cover',
      positionMode: 'free',
      x: 50,
      y: 66,
      width: 80,
      zIndex: 5,
      opacity: 1,
      bindingKey: 'guestName',
      fontFamily: 'body',
      fontSizePx: 13,
      textAlign: 'center',
      color: coverText,
    },
    {
      id: 'el_cover_open_btn',
      kind: 'button',
      label: 'Tombol Buka Undangan',
      scope: 'cover',
      positionMode: 'free',
      x: 50,
      y: 79,
      width: 56,
      zIndex: 7,
      opacity: 1,
      text: 'Buka Undangan',
      buttonAction: 'open-cover',
      color: '#FFFFFF',
      bgColor: primary,
      fontSizePx: 14,
      fontWeight: 'semibold',
    },
    {
      id: 'el_page_hero_arch',
      kind: 'photoFrame',
      label: 'Bingkai Foto Utama',
      scope: 'page',
      positionMode: 'free',
      x: 50,
      y: 16,
      width: 54,
      zIndex: 5,
      opacity: 1,
      frameShape: 'arch',
      shadow: 'drop',
    },
    {
      id: 'el_page_hero_sub',
      kind: 'text',
      label: 'Teks Pengantar Hero',
      scope: 'page',
      positionMode: 'free',
      x: 50,
      y: 34,
      width: 84,
      zIndex: 6,
      opacity: 0.95,
      text: 'Bersama keluarga tercinta, kami mengundang Anda',
      bindingKey: 'none',
      fontFamily: 'body',
      fontSizePx: 12,
      fontWeight: 'medium',
      textAlign: 'center',
      color: secondary,
    },
    {
      id: 'el_page_hero_title',
      kind: 'text',
      label: 'Judul Pasangan (Isi)',
      scope: 'page',
      positionMode: 'free',
      x: 50,
      y: 43,
      width: 88,
      zIndex: 7,
      opacity: 1,
      bindingKey: 'coupleTitle',
      fontFamily: 'heading',
      fontSizePx: 32,
      fontWeight: 'bold',
      textAlign: 'center',
      color: primary,
    },
    {
      id: 'el_page_hero_divider',
      kind: 'divider',
      label: 'Pemisah Hero',
      scope: 'page',
      positionMode: 'free',
      x: 50,
      y: 52,
      width: 50,
      zIndex: 5,
      opacity: 0.85,
      color: secondary,
    },
  ];
}

export function hydrateCanvasElementsFromConfig(config: TemplateConfigV1): TemplateConfigV1 {
  if (Array.isArray(config.canvasElements) && config.canvasElements.length > 0) {
    return config;
  }
  return {
    ...config,
    canvasElements: createDefaultCanvasElements(config),
  };
}

// ── Validation ──

export function validateEditorState(snapshot: EditorSnapshot): ValidationResult {
  const errors: ValidationError[] = [];

  if (!snapshot.name || snapshot.name.trim().length === 0) {
    errors.push({ field: 'name', message: 'Nama template wajib diisi' });
  }

  const { theme } = snapshot.config;
  const colorKeys: ThemeColorKey[] = ['primaryColor', 'secondaryColor', 'backgroundColor', 'textColor'];
  for (const key of colorKeys) {
    if (!isValidHexColor(theme[key])) {
      errors.push({ field: `theme.${key}`, message: `Warna tidak valid: ${theme[key]}` });
    }
  }

  if (!isAllowedFont(snapshot.config.typography.headingFont)) {
    errors.push({ field: 'typography.headingFont', message: 'Font judul tidak valid' });
  }
  if (!isAllowedFont(snapshot.config.typography.bodyFont)) {
    errors.push({ field: 'typography.bodyFont', message: 'Font isi tidak valid' });
  }

  // The API still requires the legacy sections list in blocks mode, so keep checking it.
  const hasEventDetails = snapshot.config.sections.some(
    (s) => s.id === 'eventDetails' && s.enabled
  );
  if (!hasEventDetails && !eventDetailsOptional(snapshot.config)) {
    errors.push({ field: 'sections', message: 'Bagian Detail Acara wajib aktif' });
  }

  const orders = snapshot.config.sections.map((s) => s.order);
  const uniqueOrders = new Set(orders);
  if (uniqueOrders.size !== orders.length) {
    errors.push({ field: 'sections', message: 'Urutan bagian tidak boleh sama' });
  }

  for (const message of validateBlocks(snapshot.config)) {
    errors.push({ field: 'blocks', message });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Builds a valid template code (A-Z, 0-9, _; 3-60 chars, starting with a letter)
 * from a human template name, e.g. "Template Baru" -> "TEMPLATE_BARU".
 * A short suffix keeps auto-generated codes from colliding.
 */
export function deriveThemeCode(name: string, suffix: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[0-9_]+/, '');
  const cleanSuffix = suffix.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const head = (base || 'TEMPLATE').slice(0, 60 - cleanSuffix.length - 1);
  return cleanSuffix ? `${head}_${cleanSuffix}` : head;
}
