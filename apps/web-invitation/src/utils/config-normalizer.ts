import type {
  AnchorY,
  BlockBackground,
  BlockHeight,
  CanvasBindingKey,
  CanvasElement,
  CanvasElementKind,
  CanvasWidgetKey,
  GalleryAspect,
  GalleryLayout,
  MusicDock,
  MusicMode,
  MusicShape,
  NavDock,
  NavIcon,
  NavItem,
  NavLayout,
  StudioBlockKind,
} from "../preview/preview-types";
import { isOrnamentLibraryKey } from "../renderers/blocks/ornament-library";
import { safeHttpsUrl, normalizeWhatsappPhone } from "../renderers/blocks/interaction-actions";
import { TEXT_STYLE_LIMITS, fontSizeLimits } from "../renderers/blocks/text-style";
import { WIDGET_STYLE_LIMITS } from "../renderers/blocks/widget-style";
import {
  SCENE_LIMITS,
  normalizeBlockScene,
  normalizeElementScene,
  type BlockScene,
  type ElementScene,
} from "studio/utils/scene-math";
import { STUDIO_FONT_FAMILY_VALUES, STUDIO_FONT_KEYS, type StudioFontFamilyValue } from "studio/utils/studio-fonts";

/**
 * An ornament's libraryKey: well-formed keys pass through; a present but malformed one becomes the
 * empty marker so the renderer draws nothing instead of falling back to template ornament 0.
 */
function ornamentLibraryKeyField(kind: string, raw: unknown): { libraryKey?: string } {
  if (kind !== "ornament" || raw === undefined || raw === null) return {};
  return { libraryKey: isOrnamentLibraryKey(raw) ? raw : "" };
}

export const BLOCK_LIMITS = {
  maxBlocks: 16,
  maxElementsPerBlock: 40,
  maxElementsTotal: 240,
  maxConfigBytesBlocks: 262144,
  refWidth: 390,
  refHeight: 844,
  fixedHeightMin: 120,
  fixedHeightMax: 2400,
  maxImageAssets: 24,
  maxVideoAssets: 3,
  desktopColumnMax: 480,
} as const;

export const ALLOWED_FONTS = STUDIO_FONT_KEYS;

const DEFAULT_CONFIG = {
  version: 1,
  layoutMode: "legacy" as "legacy" | "blocks",
  renderRevision: 1 as 1 | 2,
  theme: {
    primaryColor: "#111827",
    secondaryColor: "#4b5563",
    backgroundColor: "#f9fafb",
    textColor: "#111827",
  },
  typography: {
    headingFont: "INTER",
    bodyFont: "INTER",
  },
  sections: [
    { id: "hero", enabled: true, order: 1, variant: "default" },
    { id: "eventDetails", enabled: true, order: 2, variant: "default" },
    { id: "location", enabled: true, order: 3, variant: "default" },
    { id: "greeting", enabled: true, order: 4, variant: "default" },
    { id: "rsvp", enabled: true, order: 5, variant: "default" },
    { id: "gallery", enabled: true, order: 6, variant: "default" },
    { id: "guestQr", enabled: false, order: 7, variant: "default" },
    { id: "countdown", enabled: false, order: 8, variant: "default" },
    { id: "closing", enabled: false, order: 9, variant: "default" },
  ],
};

const VALID_SECTION_IDS = [
  "hero",
  "greeting",
  "eventDetails",
  "countdown",
  "gallery",
  "location",
  "rsvp",
  "guestQr",
  "closing",
];

export interface NormalizedLayoutConfig {
  coverStyle: "full" | "arch" | "card";
  cardStyle: "solid" | "glass" | "outline";
  cornerRadius: "sharp" | "soft" | "rounded";
  photoFrame: "arch" | "circle" | "oval" | "rounded";
  galleryStyle: "grid" | "masonry" | "carousel";
  sectionDivider: "line" | "diamond" | "wave" | "none";
  bgOverlayTone: "dark" | "light";
  bgOverlayOpacity: number;
  navbarStyle: "floating-pill" | "docked" | "dots" | "none";
}

export const COVER_TRANSITION_IDS = [
  "slide-up",
  "slide-down",
  "fade-zoom",
  "fade-blur",
  "split-curtain",
  "split-vertical",
  "iris-out",
  "book-flip",
  "envelope-flip",
  "zoom-out",
  "double-door",
  "diagonal-wipe",
] as const;

export type CoverTransitionId = (typeof COVER_TRANSITION_IDS)[number];

export const ENTER_EFFECT_IDS = [
  "none",
  "fadeIn",
  "fadeInUp",
  "fadeInDown",
  "fadeInLeft",
  "fadeInRight",
  "zoomIn",
  "rollIn",
  "backInUp",
  "blurIn",
  "wipeUp",
  "wipeRight",
  "flipInX",
  "flipInY",
  "scaleDown",
  "swingIn",
  "bounceIn",
  "standUp",
] as const;

export type EnterEffectId = (typeof ENTER_EFFECT_IDS)[number];

export const LOOP_ANIMATION_IDS = [
  "none",
  "float-slow",
  "float-reverse",
  "fly-across",
  "sway-gentle",
  "pulse-glow",
  "spin-slow",
  "twinkle",
  "heartbeat",
  "breathe",
  "drift-down",
  "pendulum",
] as const;

export type LoopAnimationId = (typeof LOOP_ANIMATION_IDS)[number];

export interface NormalizedEntranceConfig {
  coverTransition: CoverTransitionId;
  sectionReveal: "fade-up" | "scale-in" | "slide-alternate" | "blur-reveal" | "none";
  speed: "fast" | "normal" | "elegant";
}

export interface NormalizedBackgroundMediaConfig {
  type: "color" | "image" | "video";
  scope: "cover" | "page";
  posterAssetOrder?: number;
}

export interface NormalizedCatalogMetaConfig {
  category?: string;
  tagline?: string;
  language: "id" | "en";
}

export interface NormalizedAnimatedLayerConfig {
  id: string;
  assetOrder: number;
  label: string;
  scope: "cover" | "hero" | "floating";
  x: number;
  y: number;
  width: number;
  zIndex: number;
  opacity: number;
  enterAnimation: "fade-in" | "zoom-in" | "slide-up" | "none";
  animation: LoopAnimationId;
  durationSec: number;
  parallax: boolean;
  hidden: boolean;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  frameShape: "none" | "arch" | "circle" | "square";
  shadow: "none" | "glow" | "drop" | "float" | "outline" | "hard";
  textEffect: "none" | "shadow" | "lift" | "hollow" | "outline" | "echo" | "neon" | "bg";
  positionMode: "free" | "flow" | "sticky";
  locked: boolean;
  enterTrigger: "off" | "open" | "scroll";
  enterEffect: EnterEffectId;
  enterDelaySec: number;
  enterDurationSec: number;
  enterDistancePx: number;
  infiniteAnimation: boolean;
}

export interface NormalizedTemplateSampleData {
  partnerOneName?: string;
  partnerTwoName?: string;
  eventDateLabel?: string;
  locationLabel?: string;
  introText?: string;
  closingText?: string;
  musicLabel?: string;
}

/** Optional look of one data widget (Fase E2). Same shape as the API DTO. */
export interface NormalizedWidgetStyle {
  /** `#RRGGBB` */
  textColor?: string;
  /** `#RRGGBB` */
  accentColor?: string;
  /** `#RRGGBB` or `#RRGGBBAA` */
  backgroundColor?: string;
  /** `#RRGGBB` or `#RRGGBBAA` */
  borderColor?: string;
  /** 0..20 */
  borderWidthPx?: number;
  /** 0..80 */
  cornerRadiusPx?: number;
  fontFamily?: StudioFontFamilyValue;
}

export interface NormalizedCanvasElement {
  id: string;
  kind: CanvasElementKind;
  label: string;
  scope: 'cover' | 'page';
  positionMode: 'free' | 'flow' | 'sticky';
  x: number;
  y: number;
  width: number;
  zIndex: number;
  opacity: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  hidden: boolean;
  locked: boolean;
  groupId?: string;
  text?: string;
  bindingKey: CanvasBindingKey;
  widgetKey?: CanvasWidgetKey;
  /** Blocks mode, revision 2, data widgets except gallery (Fase E2). Present only when a field survives. */
  widgetStyle?: NormalizedWidgetStyle;
  assetOrder?: number;
  /**
   * Blocks mode, ornament only: built-in library key (well-formed; may be unknown, then nothing
   * renders). `""` marks a key that was present but malformed: also renders nothing.
   */
  libraryKey?: string;
  /** Blocks mode: photoFrame shows the template `image` asset with this order (0..23). */
  imageAssetOrder?: number;
  /** Video element: template `video` asset order (0..2). */
  videoAssetOrder?: number;
  videoMode?: 'autoplay' | 'tap';
  videoFit?: 'cover' | 'contain';
  buttonAction: 'open-cover' | 'scroll-rsvp' | 'scroll-map' | 'none';
  fontFamily: StudioFontFamilyValue;
  fontSizePx: number;
  fontWeight: 'normal' | 'medium' | 'semibold' | 'bold';
  fontStyle: 'normal' | 'italic';
  textAlign: 'left' | 'center' | 'right';
  color?: string;
  bgColor?: string;
  textEffect: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';
  /** Blocks mode, revision 2, text only (Fase E1). Absent = renderer default. */
  letterSpacingPx?: number;
  lineHeight?: number;
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  textDecoration?: 'none' | 'underline' | 'line-through';
  textShadowColor?: string;
  textShadowX?: number;
  textShadowY?: number;
  textShadowBlur?: number;
  frameShape: 'none' | 'arch' | 'circle' | 'square' | 'rounded';
  /** Photo corner radius px (0..200). Undefined = renderer default 16. */
  cornerRadiusPx?: number;
  /** Photo focal point in percent (0..100). Undefined = centred (50). */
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
  /** Photo border width px (0..40). Undefined = renderer default 0. */
  borderWidthPx?: number;
  /** `#RRGGBB` or `#RRGGBBAA`. */
  borderColor?: string;
  /** Undefined = renderer default cover. */
  fit?: 'cover' | 'contain';
  shadow: 'none' | 'glow' | 'drop' | 'float' | 'outline' | 'hard' | 'soft';
  enterTrigger: 'off' | 'open' | 'scroll';
  enterEffect: EnterEffectId;
  enterDelaySec: number;
  enterDurationSec: number;
  enterDistancePx: number;
  animation: LoopAnimationId;
  durationSec: number;
  // Blocks mode only (see NormalizedBlockElement for the filled-in form).
  anchorY?: AnchorY;
  heightPx?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  stickyTopPx?: number;
  fallbackText?: string;
  shapeKind?: CanvasElement["shapeKind"];
  fillColor?: string;
  gradient?: CanvasElement["gradient"];
  /** Fase D3, musicToggle (revision 2). The size is `width` (24..96 px). Default `inline`. */
  musicDock?: MusicDock;
  musicShape?: MusicShape;
  /** #RRGGBB */
  musicIconColor?: string;
  /** #RRGGBB or #RRGGBBAA */
  musicBgColor?: string;
  /** Fase D3, navMenu (revision 2, one per template): at most 8 items. */
  navItems?: NormalizedNavItem[];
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
}

export type NormalizedNavItem = NavItem;

export type InteractionAction =
  | 'openInvitation' | 'jumpToBlock' | 'openLink' | 'whatsapp' | 'maps' | 'copyText' | 'zoomPhoto' | 'addToCalendar'
  | 'openPopup' | 'toggleElements' | 'music';
export type { MusicMode };
export type PressStyle = 'none' | 'shrink' | 'brighten' | 'shadow';
export type PressEffect = 'none' | 'shake' | 'pulse' | 'spin' | 'bounce';
export interface NormalizedInteraction {
  action: InteractionAction;
  blockId?: string;
  popupBlockId?: string;
  targetIds?: string[];
  url?: string;
  phone?: string;
  message?: string;
  query?: string;
  text?: string;
  musicMode?: MusicMode;
  press?: PressStyle;
  pressEffect?: PressEffect;
}

export type NormalizedBlockElement = Omit<
  NormalizedCanvasElement,
  "anchorY" | "marginTopPx" | "marginBottomPx"
> & {
  anchorY: AnchorY;
  marginTopPx: number;
  marginBottomPx: number;
  /** Blocks mode, non-widget only. Invalid ones are dropped by the normalizer. */
  interaction?: NormalizedInteraction;
  /** Blocks mode, revision 2 only: hidden on load until toggled. */
  startHidden?: boolean;
  /** Panggung 3D: depth and timing, only inside a block that has a `scene`. */
  scene?: ElementScene;
};

export interface NormalizedBlock {
  id: string;
  kind: StudioBlockKind;
  label: string;
  hidden: boolean;
  height: BlockHeight;
  background?: BlockBackground;
  /** Panggung 3D (revision 2, one-screen page blocks). */
  scene?: BlockScene;
  elements: NormalizedBlockElement[];
}

export interface NormalizedTemplateConfig {
  layoutMode: "legacy" | "blocks";
  renderRevision: 1 | 2;
  blocks?: NormalizedBlock[];
  version: number;
  theme: {
    primaryColor: string;
    secondaryColor: string;
    backgroundColor: string;
    textColor: string;
  };
  typography: {
    headingFont: string;
    bodyFont: string;
  };
  sections: Array<{
    id: string;
    enabled: boolean;
    order: number;
    variant: string;
  }>;
  layout?: NormalizedLayoutConfig;
  entrance?: NormalizedEntranceConfig;
  backgroundMedia?: NormalizedBackgroundMediaConfig;
  catalogMeta?: NormalizedCatalogMetaConfig;
  animatedLayers?: NormalizedAnimatedLayerConfig[];
  canvasElements?: NormalizedCanvasElement[];
  sampleData?: NormalizedTemplateSampleData;
  /** Revision 2 blocks only (Fase D3); present only when autoplay is on. */
  music?: { autoplayOnOpen: true };
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  return typeof val === "number" && Number.isFinite(val)
    ? Math.min(max, Math.max(min, val))
    : fallback;
}

function oneOf<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === "string" && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}


const HEX6 = /^#[0-9a-fA-F]{6}$/;
const HEX6_OR_8 = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
const GROUP_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
/** Interaction id references (blockId, popupBlockId, targetIds): element/block ids are cut to 64, so longer refs never match. */
const ID_REF_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export function isHexColorWithAlpha(v: string): boolean {
  return HEX6_OR_8.test(v);
}

const BLOCK_KINDS: readonly StudioBlockKind[] = [
  "cover", "custom", "greeting", "eventDetails", "countdown", "gallery",
  "location", "rsvp", "guestQr", "gift", "wishes", "closing", "popup",
];
const ELEMENT_KINDS: readonly CanvasElementKind[] = [
  "text", "photoFrame", "button", "divider", "ornament", "widget", "shape", "gradientOverlay", "video", "musicToggle", "navMenu",
];
const BINDING_KEYS: readonly CanvasBindingKey[] = [
  "none", "coupleTitle", "partnerOneName", "partnerTwoName", "eventDate", "eventTime",
  "locationName", "locationAddress", "guestName", "introText", "closingText",
  "partnerOneFullName", "partnerTwoFullName", "partnerOneFamily", "partnerTwoFamily", "statement", "prayer",
  "prayerSource", "secondEventName", "secondEventTime", "secondEventVenue", "secondEventAddress",
];
const WIDGET_KEYS: readonly CanvasWidgetKey[] = [
  "eventDetails", "countdown", "gallery", "rsvp", "guestQr", "map", "rsvpQr", "gift", "wishes",
  "story", "schedule",
];

function hexOrUndef(val: unknown): string | undefined {
  return typeof val === "string" && HEX6.test(val) ? val : undefined;
}

function hexAlphaOrUndef(val: unknown): string | undefined {
  return typeof val === "string" && HEX6_OR_8.test(val) ? val : undefined;
}

function optStr(val: unknown, max: number): string | undefined {
  return typeof val === "string" ? val.slice(0, max) : undefined;
}

function optClamp(val: unknown, min: number, max: number): number | undefined {
  return typeof val === "number" && Number.isFinite(val)
    ? Math.min(max, Math.max(min, val))
    : undefined;
}

const GALLERY_LAYOUTS: readonly GalleryLayout[] = [
  "slide", "slidePreview", "slideDown4", "slideLeft4", "grid2", "grid3", "masonry",
];
const GALLERY_ASPECTS: readonly GalleryAspect[] = ["original", "1:1", "4:5", "3:4", "16:9"];
const MAX_SAMPLE_ORDERS = 24;

function optOneOf<T extends string>(val: unknown, allowed: readonly T[]): T | undefined {
  return typeof val === "string" && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : undefined;
}

function optBool(val: unknown): boolean | undefined {
  return typeof val === "boolean" ? val : undefined;
}

function optTrimmed(val: unknown, max: number): string | undefined {
  return typeof val === "string" ? val.trim().slice(0, max) : undefined;
}

/** A video asset order: integer 0..2, anything else is dropped. */
function videoOrderOrUndef(val: unknown): number | undefined {
  return typeof val === "number" && Number.isInteger(val) && val >= 0 && val < BLOCK_LIMITS.maxVideoAssets
    ? val
    : undefined;
}

/** Keeps valid integers 0..23, drops duplicates and junk, keeps order. */
function normalizeSampleOrders(val: unknown): number[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const out: number[] = [];
  for (const n of val) {
    if (
      typeof n === "number" &&
      Number.isInteger(n) &&
      n >= 0 &&
      n < BLOCK_LIMITS.maxImageAssets &&
      !out.includes(n)
    ) {
      out.push(n);
    }
    if (out.length >= MAX_SAMPLE_ORDERS) break;
  }
  return out;
}

function normalizeGradient(val: unknown): { from: string; to: string; angle: number } | undefined {
  if (!isRecord(val)) return undefined;
  const from = hexOrUndef(val.from);
  const to = hexOrUndef(val.to);
  if (!from || !to) return undefined;
  return { from, to, angle: clampNum(val.angle, 0, 360, 180) };
}

function normalizeBlockHeight(val: unknown, kind: StudioBlockKind): BlockHeight {
  const fallback = kind === "cover" ? "screen" : "auto";
  const mode = isRecord(val) ? oneOf(val.mode, ["auto", "screen", "fixed"] as const, fallback) : fallback;
  if (mode === "auto") {
    const rawMin = isRecord(val) ? val.minPx : undefined;
    if (typeof rawMin !== "number" || !Number.isFinite(rawMin)) return { mode };
    return {
      mode,
      minPx: clampNum(rawMin, BLOCK_LIMITS.fixedHeightMin, BLOCK_LIMITS.fixedHeightMax, BLOCK_LIMITS.fixedHeightMin),
    };
  }
  if (mode !== "fixed") return { mode };
  const px = isRecord(val)
    ? clampNum(val.px, BLOCK_LIMITS.fixedHeightMin, BLOCK_LIMITS.fixedHeightMax, 600)
    : 600;
  return { mode, px };
}

function normalizeBlockBackground(val: unknown): BlockBackground | undefined {
  if (!isRecord(val)) return undefined;
  const type = oneOf(val.type, ["none", "color", "gradient", "image", "video"] as const, "none");
  if (type === "none") {
    // A scrim over the cover's fallback template image is valid without a fill.
    const overlay = normalizeBlockOverlay(val.overlay);
    return overlay ? { type, overlay } : { type };
  }
  if (type === "color") {
    const color = hexOrUndef(val.color);
    return color ? { type, color } : undefined;
  }
  if (type === "gradient") {
    const gradient = normalizeGradient(val.gradient);
    return gradient ? { type, gradient } : undefined;
  }
  if (type === "video") {
    // Without a resolvable video the renderer falls back to this color, like a missing image.
    const bgVideo: BlockBackground = { type };
    const videoOrder = videoOrderOrUndef(val.videoAssetOrder);
    if (videoOrder !== undefined) bgVideo.videoAssetOrder = videoOrder;
    const videoColor = hexOrUndef(val.color);
    if (videoColor) bgVideo.color = videoColor;
    const videoOverlay = normalizeBlockOverlay(val.overlay);
    if (videoOverlay) bgVideo.overlay = videoOverlay;
    return bgVideo;
  }
  const order = val.imageAssetOrder;
  const bg: BlockBackground = {
    type,
    imageAssetOrder:
      typeof order === "number" &&
      Number.isInteger(order) &&
      order >= 0 &&
      order < BLOCK_LIMITS.maxImageAssets
        ? order
        : undefined,
    fit: oneOf(val.fit, ["cover", "contain", "repeat"] as const, "cover"),
  };
  // Kept so the renderer can fall back to it when the image asset is missing.
  const fallbackColor = hexOrUndef(val.color);
  if (fallbackColor) bg.color = fallbackColor;
  const overlay = normalizeBlockOverlay(val.overlay);
  if (overlay) bg.overlay = overlay;
  return bg;
}

function normalizeBlockOverlay(val: unknown): BlockBackground["overlay"] {
  if (!isRecord(val)) return undefined;
  const color = hexOrUndef(val.color);
  if (!color) return undefined;
  return {
    direction: oneOf(val.direction, ["none", "bottom", "top", "left", "right", "edges", "even"] as const, "none"),
    color,
    opacity: clampNum(val.opacity, 0, 1, 0.5),
    reach: clampNum(val.reach, 10, 100, 60),
  };
}

const INTERACTION_ACTIONS: readonly InteractionAction[] = [
  "openInvitation", "jumpToBlock", "openLink", "whatsapp", "maps", "copyText", "zoomPhoto", "addToCalendar",
  "openPopup", "toggleElements", "music",
];
const MUSIC_MODES: readonly MusicMode[] = ["play", "pause", "toggle"];
const PRESS_STYLES: readonly PressStyle[] = ["none", "shrink", "brighten", "shadow"];
const PRESS_EFFECTS: readonly PressEffect[] = ["none", "shake", "pulse", "spin", "bounce"];
const PHONE_RAW_PATTERN = /^[0-9+()\-\s]{6,25}$/;
const INTERACTION_URL_MAX = 500;
const POPUP_BLOCK_LIMIT = 5;
const TOGGLE_TARGET_LIMIT = 10;

/** Cut to max chars without leaving half an emoji (a dangling high surrogate) at the end. */
function optStrWhole(val: unknown, max: number): string | undefined {
  const s = optStr(val, max);
  if (s === undefined || s.length === 0) return s;
  const last = s.charCodeAt(s.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? s.slice(0, -1) : s;
}

const isNavMusicKind = (kind: unknown): boolean => kind === "musicToggle" || kind === "navMenu";

/** Never throws: anything invalid for this element kind yields undefined (no interaction). */
export function normalizeInteraction(raw: unknown, kind: string, revision: 1 | 2 = 2): NormalizedInteraction | undefined {
  // Video has its own play control: a wrapper around it would nest interactive elements.
  // A menu and a music toggle are controls themselves.
  if (!isRecord(raw) || kind === "widget" || kind === "video" || isNavMusicKind(kind)) return undefined;
  const action = optOneOf(raw.action, INTERACTION_ACTIONS);
  if (!action) return undefined;
  if (action === "zoomPhoto" && kind !== "photoFrame") return undefined;

  const out: NormalizedInteraction = { action };
  if (action === "jumpToBlock") {
    if (typeof raw.blockId !== "string" || !ID_REF_PATTERN.test(raw.blockId)) return undefined;
    out.blockId = raw.blockId;
  } else if (action === "openPopup") {
    if (typeof raw.popupBlockId !== "string" || !ID_REF_PATTERN.test(raw.popupBlockId)) return undefined;
    out.popupBlockId = raw.popupBlockId;
  } else if (action === "toggleElements") {
    const ids = Array.isArray(raw.targetIds)
      ? raw.targetIds.filter((id): id is string => typeof id === "string" && ID_REF_PATTERN.test(id))
      : [];
    const targetIds = [...new Set(ids)].slice(0, TOGGLE_TARGET_LIMIT);
    if (targetIds.length === 0) return undefined;
    out.targetIds = targetIds;
  } else if (action === "openLink") {
    // Truncating a URL would change where it points, so over-long ones are dropped.
    if (typeof raw.url !== "string" || raw.url.length > INTERACTION_URL_MAX) return undefined;
    const safe = safeHttpsUrl(raw.url);
    if (!safe) return undefined;
    out.url = safe;
  } else if (action === "whatsapp") {
    if (typeof raw.phone !== "string" || !PHONE_RAW_PATTERN.test(raw.phone)) return undefined;
    if (!normalizeWhatsappPhone(raw.phone)) return undefined;
    out.phone = raw.phone;
    const message = optStrWhole(raw.message, 500);
    if (message && message.trim()) out.message = message;
  } else if (action === "maps") {
    const query = optStrWhole(raw.query, 200);
    if (query && query.trim()) out.query = query;
  } else if (action === "copyText") {
    const text = optStrWhole(raw.text, 500);
    if (!text || !text.trim()) return undefined;
    out.text = text;
  } else if (action === "music") {
    const musicMode = optOneOf(raw.musicMode, MUSIC_MODES);
    if (!musicMode || revision !== 2) return undefined;
    out.musicMode = musicMode;
  }
  const press = optOneOf(raw.press, PRESS_STYLES);
  if (press) out.press = press;
  const pressEffect = optOneOf(raw.pressEffect, PRESS_EFFECTS);
  if (pressEffect) out.pressEffect = pressEffect;
  return out;
}

function interactionField(raw: unknown, kind: string, revision: 1 | 2): { interaction?: NormalizedInteraction } {
  const interaction = normalizeInteraction(raw, kind, revision);
  return interaction ? { interaction } : {};
}

/** Fase E1: text style fields, revision 2 and text elements only. Only defined values become keys. */
function textStyleFields(item: Record<string, unknown>, kind: CanvasElementKind, revision: 1 | 2) {
  if (revision !== 2 || kind !== "text") return {};
  const { letterSpacing, lineHeight, shadowOffset, shadowBlur } = TEXT_STYLE_LIMITS;
  const fields = {
    letterSpacingPx: optClamp(item.letterSpacingPx, letterSpacing.min, letterSpacing.max),
    lineHeight: optClamp(item.lineHeight, lineHeight.min, lineHeight.max),
    textTransform: optOneOf(item.textTransform, ["none", "uppercase", "lowercase", "capitalize"] as const),
    textDecoration: optOneOf(item.textDecoration, ["none", "underline", "line-through"] as const),
    textShadowColor: hexAlphaOrUndef(item.textShadowColor),
    textShadowX: optClamp(item.textShadowX, shadowOffset.min, shadowOffset.max),
    textShadowY: optClamp(item.textShadowY, shadowOffset.min, shadowOffset.max),
    textShadowBlur: optClamp(item.textShadowBlur, shadowBlur.min, shadowBlur.max),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Partial<typeof fields>;
}

/**
 * Fase E2: the widget style, revision 2 and data widgets other than the gallery only. Bad fields are dropped
 * and numbers clamped, one by one; a style with nothing left gives no key at all (so no wrapper is rendered).
 */
function widgetStyleField(
  raw: unknown,
  kind: CanvasElementKind,
  widgetKey: CanvasWidgetKey | undefined,
  revision: 1 | 2,
): { widgetStyle?: NormalizedWidgetStyle } {
  if (revision !== 2 || kind !== "widget" || widgetKey === undefined || widgetKey === "gallery") return {};
  if (!isRecord(raw)) return {};
  const { borderWidth, cornerRadius } = WIDGET_STYLE_LIMITS;
  const fields = {
    textColor: hexOrUndef(raw.textColor),
    accentColor: hexOrUndef(raw.accentColor),
    backgroundColor: hexAlphaOrUndef(raw.backgroundColor),
    borderColor: hexAlphaOrUndef(raw.borderColor),
    borderWidthPx: optClamp(raw.borderWidthPx, borderWidth.min, borderWidth.max),
    cornerRadiusPx: optClamp(raw.cornerRadiusPx, cornerRadius.min, cornerRadius.max),
    fontFamily: optOneOf(raw.fontFamily, STUDIO_FONT_FAMILY_VALUES),
  };
  const kept = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as NormalizedWidgetStyle;
  return Object.keys(kept).length > 0 ? { widgetStyle: kept } : {};
}

export const MUSIC_TOGGLE_LIMITS = { max: 3, sizeMin: 24, sizeMax: 96, sizeDefault: 48 } as const;
const NAV_LIMITS = { maxItems: 8, maxLabel: 24, fontMin: 10, fontMax: 18, fontDefault: 12 } as const;
const MUSIC_DOCKS: readonly MusicDock[] = ["inline", "topLeft", "topRight", "bottomLeft", "bottomRight"];
const MUSIC_SHAPES: readonly MusicShape[] = ["circle", "square", "none"];
const NAV_DOCKS: readonly NavDock[] = ["top", "bottom"];
const NAV_LAYOUTS: readonly NavLayout[] = ["row", "column"];
const NAV_ICONS: readonly NavIcon[] = [
  "home", "heart", "calendar", "pin", "photo", "message", "gift", "music", "users", "info",
];

/** Drops malformed items and unknown icons. A target that does not exist is kept: the renderer skips it. */
function normalizeNavItems(raw: unknown): NormalizedNavItem[] {
  if (!Array.isArray(raw)) return [];
  const items: NormalizedNavItem[] = [];
  for (const item of raw) {
    if (items.length >= NAV_LIMITS.maxItems) break;
    if (!isRecord(item) || typeof item.blockId !== "string" || !ID_REF_PATTERN.test(item.blockId)) continue;
    const label = optStrWhole(item.label, NAV_LIMITS.maxLabel);
    if (!label || !label.trim()) continue;
    const icon = optOneOf(item.icon, NAV_ICONS);
    items.push({ blockId: item.blockId, label, ...(icon ? { icon } : {}) });
  }
  return items;
}

/** Fase D3 fields. Spread last: a toggle is square, so its size replaces `width` and `heightPx`. */
function navMusicFields(item: Record<string, unknown>, kind: CanvasElementKind): Partial<NormalizedBlockElement> {
  if (kind === "musicToggle") {
    const { sizeMin, sizeMax, sizeDefault } = MUSIC_TOGGLE_LIMITS;
    return {
      width: clampNum(item.width, sizeMin, sizeMax, sizeDefault),
      heightPx: undefined,
      musicDock: oneOf(item.musicDock, MUSIC_DOCKS, "inline"),
      musicShape: oneOf(item.musicShape, MUSIC_SHAPES, "circle"),
      musicIconColor: hexOrUndef(item.musicIconColor),
      musicBgColor: hexAlphaOrUndef(item.musicBgColor),
    };
  }
  if (kind === "navMenu") {
    return {
      navItems: normalizeNavItems(item.navItems),
      navDock: oneOf(item.navDock, NAV_DOCKS, "bottom"),
      navLayout: oneOf(item.navLayout, NAV_LAYOUTS, "column"),
      navTextColor: hexOrUndef(item.navTextColor),
      navActiveColor: hexOrUndef(item.navActiveColor),
      navBgColor: hexAlphaOrUndef(item.navBgColor),
      navFontFamily: optOneOf(item.navFontFamily, STUDIO_FONT_FAMILY_VALUES),
      navFontSize: clampNum(item.navFontSize, NAV_LIMITS.fontMin, NAV_LIMITS.fontMax, NAV_LIMITS.fontDefault),
    };
  }
  return {};
}

function normalizeBlockElement(
  item: Record<string, unknown>,
  index: number,
  revision: 1 | 2,
): NormalizedBlockElement | null {
  if (typeof item.kind !== "string" || !(ELEMENT_KINDS as readonly string[]).includes(item.kind)) return null;
  const kind = item.kind as CanvasElementKind;
  if (isNavMusicKind(kind) && revision !== 2) return null;
  let widgetKey: CanvasWidgetKey | undefined;
  if (kind === "widget") {
    if (typeof item.widgetKey !== "string" || !(WIDGET_KEYS as readonly string[]).includes(item.widgetKey)) return null;
    widgetKey = item.widgetKey as CanvasWidgetKey;
  }
  return {
    id: typeof item.id === "string" && item.id ? item.id.slice(0, 64) : `el_${index}`,
    kind,
    label: typeof item.label === "string" ? item.label.slice(0, 80) : "Elemen",
    scope: "page",
    positionMode: oneOf(item.positionMode, ["free", "flow", "sticky"] as const, "free"),
    x: clampNum(item.x, -200, 2600, 0),
    y: clampNum(item.y, -200, 2600, 0),
    width: clampNum(item.width, 5, 780, 240),
    zIndex: Math.round(clampNum(item.zIndex, 1, 30, 1)),
    opacity: clampNum(item.opacity, 0, 1, 1),
    rotation: clampNum(item.rotation, -180, 180, 0),
    flipX: Boolean(item.flipX),
    flipY: Boolean(item.flipY),
    hidden: Boolean(item.hidden),
    locked: Boolean(item.locked),
    groupId:
      typeof item.groupId === "string" && GROUP_ID_PATTERN.test(item.groupId)
        ? item.groupId
        : undefined,
    text: optStr(item.text, 500),
    bindingKey: oneOf(item.bindingKey, BINDING_KEYS, "none"),
    widgetKey,
    ...widgetStyleField(item.widgetStyle, kind, widgetKey, revision),
    assetOrder:
      typeof item.assetOrder === "number" && Number.isFinite(item.assetOrder)
        ? Math.round(clampNum(item.assetOrder, 0, BLOCK_LIMITS.maxImageAssets - 1, 0))
        : undefined,
    imageAssetOrder:
      typeof item.imageAssetOrder === "number" && Number.isFinite(item.imageAssetOrder)
        ? Math.round(clampNum(item.imageAssetOrder, 0, BLOCK_LIMITS.maxImageAssets - 1, 0))
        : undefined,
    ...ornamentLibraryKeyField(kind, item.libraryKey),
    videoAssetOrder: videoOrderOrUndef(item.videoAssetOrder),
    videoMode: optOneOf(item.videoMode, ["autoplay", "tap"] as const),
    videoFit: optOneOf(item.videoFit, ["cover", "contain"] as const),
    buttonAction: oneOf(item.buttonAction, ["open-cover", "scroll-rsvp", "scroll-map", "none"] as const, "none"),
    ...interactionField(item.interaction, kind, revision),
    ...(revision === 2 && item.startHidden === true ? { startHidden: true } : {}),
    fontFamily: oneOf(item.fontFamily, STUDIO_FONT_FAMILY_VALUES, "body"),
    fontSizePx: clampNum(item.fontSizePx, fontSizeLimits(revision).min, fontSizeLimits(revision).max, 16),
    fontWeight: oneOf(item.fontWeight, ["normal", "medium", "semibold", "bold"] as const, "normal"),
    fontStyle: oneOf(item.fontStyle, ["normal", "italic"] as const, "normal"),
    textAlign: oneOf(item.textAlign, ["left", "center", "right"] as const, "center"),
    color: hexOrUndef(item.color),
    bgColor: hexAlphaOrUndef(item.bgColor),
    textEffect: oneOf(item.textEffect, ["none", "shadow", "lift", "hollow", "outline", "echo", "neon", "bg"] as const, "none"),
    ...textStyleFields(item, kind, revision),
    frameShape: oneOf(item.frameShape, ["none", "arch", "circle", "square", "rounded"] as const, "none"),
    cornerRadiusPx: optClamp(item.cornerRadiusPx, 0, 200),
    focalX: optClamp(item.focalX, 0, 100),
    focalY: optClamp(item.focalY, 0, 100),
    galleryLayout: optOneOf(item.galleryLayout, GALLERY_LAYOUTS),
    galleryAspect: optOneOf(item.galleryAspect, GALLERY_ASPECTS),
    galleryGapPx: optClamp(item.galleryGapPx, 0, 24),
    galleryRadiusPx: optClamp(item.galleryRadiusPx, 0, 32),
    galleryAutoplay: optBool(item.galleryAutoplay),
    galleryIntervalSec: optClamp(item.galleryIntervalSec, 2, 10),
    galleryDots: optBool(item.galleryDots),
    galleryArrows: optBool(item.galleryArrows),
    galleryShowTitle: optBool(item.galleryShowTitle),
    galleryTitle: optTrimmed(item.galleryTitle, 60),
    sampleImageOrders: normalizeSampleOrders(item.sampleImageOrders),
    borderWidthPx: optClamp(item.borderWidthPx, 0, 40),
    borderColor: hexAlphaOrUndef(item.borderColor),
    fit: item.fit === "cover" || item.fit === "contain" ? item.fit : undefined,
    shadow: oneOf(item.shadow, ["none", "glow", "drop", "float", "outline", "hard", "soft"] as const, "none"),
    enterTrigger: oneOf(item.enterTrigger, ["off", "open", "scroll"] as const, "open"),
    enterEffect: oneOf(item.enterEffect, ENTER_EFFECT_IDS, "fadeIn"),
    enterDelaySec: clampNum(item.enterDelaySec, 0, 5, 0),
    enterDurationSec: clampNum(item.enterDurationSec, 0.2, 3, 0.8),
    enterDistancePx: clampNum(item.enterDistancePx, 0, 120, 24),
    animation: oneOf(item.animation, LOOP_ANIMATION_IDS, "none"),
    durationSec: clampNum(item.durationSec, 2, 20, 6),
    anchorY: oneOf(item.anchorY, ["top", "center", "bottom"] as const, "top"),
    heightPx: optClamp(item.heightPx, 0, 2400),
    marginTopPx: clampNum(item.marginTopPx, 0, 2400, 0),
    marginBottomPx: clampNum(item.marginBottomPx, 0, 2400, 0),
    stickyTopPx: optClamp(item.stickyTopPx, 0, 2400),
    fallbackText: optStr(item.fallbackText, 500),
    shapeKind: typeof item.shapeKind === "string" ? oneOf(item.shapeKind, ["rect", "circle", "arch"] as const, "rect") : undefined,
    fillColor: hexOrUndef(item.fillColor),
    gradient: normalizeGradient(item.gradient),
    ...navMusicFields(item, kind),
  };
}

/** Ids of the non-hidden popup blocks: the only valid targets of an openPopup action. */
export function popupBlockIds(blocks: ReadonlyArray<{ id: string; kind: string; hidden?: boolean }>): string[] {
  return blocks.filter((b) => b.kind === "popup" && !b.hidden).map((b) => b.id);
}

function normalizeBlocks(raw: unknown[], revision: 1 | 2): NormalizedBlock[] {
  const parsed: Array<{ block: Record<string, unknown>; kind: StudioBlockKind }> = [];
  for (const b of raw) {
    if (
      isRecord(b) &&
      typeof b.kind === "string" &&
      (BLOCK_KINDS as readonly string[]).includes(b.kind)
    ) {
      parsed.push({ block: b, kind: b.kind as StudioBlockKind });
    }
  }
  const coverIdx = parsed.findIndex((p) => p.kind === "cover");
  const ordered: typeof parsed = [];
  if (coverIdx >= 0) ordered.push(parsed[coverIdx]);
  // Extra covers are dropped: exactly one cover, always first.
  let popupCount = 0;
  for (const p of parsed) {
    if (p.kind === "cover") continue;
    if (p.kind === "popup" && ++popupCount > POPUP_BLOCK_LIMIT) continue;
    ordered.push(p);
  }
  const used = new Set<string>();
  const blocks: NormalizedBlock[] = [];
  let total = 0;
  const seenWidgets = new Set<string>();
  let toggleCount = 0;
  let navCount = 0;
  let sceneCount = 0;

  const build = (p: { block: Record<string, unknown>; kind: StudioBlockKind } | null, i: number): NormalizedBlock => {
    const src = p?.block ?? {};
    const kind = p?.kind ?? "cover";
    let id = typeof src.id === "string" && src.id ? src.id.slice(0, 64) : `blk_${i}`;
    while (used.has(id)) id = `${id.slice(0, 58)}_${i}`;
    used.add(id);
    const height = normalizeBlockHeight(src.height, kind);
    const scene =
      revision === 2 && kind !== "cover" && kind !== "popup" && height.mode === "screen" && sceneCount < SCENE_LIMITS.maxScenes
        ? normalizeBlockScene(src.scene)
        : undefined;
    if (scene) sceneCount += 1;
    const elements: NormalizedBlockElement[] = [];
    if (Array.isArray(src.elements)) {
      for (let j = 0; j < src.elements.length; j++) {
        if (elements.length >= BLOCK_LIMITS.maxElementsPerBlock || total >= BLOCK_LIMITS.maxElementsTotal) break;
        const el = src.elements[j];
        if (!isRecord(el)) continue;
        const normalized = normalizeBlockElement(el, j, revision);
        if (!normalized) continue;
        if (normalized.kind === "widget" && normalized.widgetKey) {
          const key = normalized.widgetKey === "rsvpQr" ? "rsvp" : normalized.widgetKey;
          if (seenWidgets.has(key)) continue;
          seenWidgets.add(key);
        }
        if (normalized.kind === "musicToggle" && (kind === "popup" || ++toggleCount > MUSIC_TOGGLE_LIMITS.max)) continue;
        if (normalized.kind === "navMenu" && (kind === "popup" || kind === "cover" || ++navCount > 1)) continue;
        if (scene && normalized.positionMode === "free") {
          const elementScene = normalizeElementScene(el.scene, scene.holds);
          if (elementScene) normalized.scene = elementScene;
        }
        elements.push(normalized);
        total++;
      }
    }
    const block: NormalizedBlock = {
      id,
      kind,
      label: typeof src.label === "string" ? src.label.slice(0, 80) : p ? kind : "Sampul",
      // Detail Acara may be hidden on revision 2 only (Fase E3); revision 1 keeps it always visible.
      hidden: kind === "cover" || kind === "popup" || (kind === "eventDetails" && revision !== 2) ? false : Boolean(src.hidden),
      height,
      elements,
    };
    if (scene) block.scene = scene;
    const background = normalizeBlockBackground(src.background);
    if (background) block.background = background;
    return block;
  };

  const list = coverIdx >= 0 ? ordered : [null, ...ordered];
  const limited = list.slice(0, BLOCK_LIMITS.maxBlocks);
  limited.forEach((p, i) => blocks.push(build(p, i)));
  // An openPopup that points at anything but a popup block can never fire: drop it.
  const popupIds = new Set(popupBlockIds(blocks));
  for (const block of blocks) {
    for (const el of block.elements) {
      if (el.interaction?.action === "openPopup" && !popupIds.has(el.interaction.popupBlockId ?? "")) {
        delete el.interaction;
      }
    }
  }
  return blocks;
}

export function normalizeConfig(rawConfig: unknown): NormalizedTemplateConfig {
  const config: NormalizedTemplateConfig = structuredClone(DEFAULT_CONFIG);

  if (!isRecord(rawConfig)) {
    return config;
  }

  if (rawConfig.version !== 1 && typeof rawConfig.color === "string") {
    if (/^#[0-9A-Fa-f]{6}$/.test(rawConfig.color)) {
      config.theme.backgroundColor = rawConfig.color;
    }
    return config;
  }

  config.renderRevision = rawConfig.renderRevision === 2 ? 2 : 1;

  if (isRecord(rawConfig.theme)) {
    const safeHex = (val: unknown, fallback: string) =>
      typeof val === "string" && /^#[0-9A-Fa-f]{6}$/.test(val) ? val : fallback;

    config.theme.primaryColor = safeHex(
      rawConfig.theme.primaryColor,
      config.theme.primaryColor,
    );
    config.theme.secondaryColor = safeHex(
      rawConfig.theme.secondaryColor,
      config.theme.secondaryColor,
    );
    config.theme.backgroundColor = safeHex(
      rawConfig.theme.backgroundColor,
      config.theme.backgroundColor,
    );
    config.theme.textColor = safeHex(
      rawConfig.theme.textColor,
      config.theme.textColor,
    );
  }

  if (isRecord(rawConfig.typography)) {
    const safeFont = (val: unknown, fallback: string) =>
      typeof val === "string" &&
      (ALLOWED_FONTS as readonly string[]).includes(val)
        ? val
        : fallback;

    config.typography.headingFont = safeFont(
      rawConfig.typography.headingFont,
      config.typography.headingFont,
    );
    config.typography.bodyFont = safeFont(
      rawConfig.typography.bodyFont,
      config.typography.bodyFont,
    );
  }

  if (Array.isArray(rawConfig.sections)) {
    const sectionIds = new Set<string>();
    const sectionOrders = new Set<number>();
    const safeSections = [];

    for (const s of rawConfig.sections) {
      if (
        isRecord(s) &&
        typeof s.id === "string" &&
        VALID_SECTION_IDS.includes(s.id)
      ) {
        if (!sectionIds.has(s.id)) {
          sectionIds.add(s.id);

          let order =
            typeof s.order === "number" &&
            Number.isSafeInteger(s.order) &&
            s.order >= 0 &&
            s.order <= 1000000
              ? s.order
              : 99;
          while (sectionOrders.has(order)) order++;
          sectionOrders.add(order);

          let enabled = typeof s.enabled === "boolean" ? s.enabled : false;
          if (s.id === "eventDetails") enabled = true;

          safeSections.push({
            id: s.id,
            enabled,
            order,
            variant: "default",
          });
        }
      }
    }

    let nextOrder =
      sectionOrders.size > 0 ? Math.max(...Array.from(sectionOrders)) + 1 : 1;
    for (const id of VALID_SECTION_IDS) {
      if (!sectionIds.has(id)) {
        safeSections.push({
          id,
          enabled: id === "eventDetails",
          order: nextOrder++,
          variant: "default",
        });
      }
    }

    safeSections.sort((a, b) => a.order - b.order);
    config.sections = safeSections;
  }

  if (isRecord(rawConfig.layout)) {
    config.layout = {
      coverStyle: oneOf(rawConfig.layout.coverStyle, ["full", "arch", "card"], "full"),
      cardStyle: oneOf(rawConfig.layout.cardStyle, ["solid", "glass", "outline"], "solid"),
      cornerRadius: oneOf(rawConfig.layout.cornerRadius, ["sharp", "soft", "rounded"], "soft"),
      photoFrame: oneOf(rawConfig.layout.photoFrame, ["arch", "circle", "oval", "rounded"], "arch"),
      galleryStyle: oneOf(rawConfig.layout.galleryStyle, ["grid", "masonry", "carousel"], "grid"),
      sectionDivider: oneOf(rawConfig.layout.sectionDivider, ["line", "diamond", "wave", "none"], "diamond"),
      bgOverlayTone: oneOf(rawConfig.layout.bgOverlayTone, ["dark", "light"], "dark"),
      bgOverlayOpacity: clampNum(rawConfig.layout.bgOverlayOpacity, 0, 0.85, 0.35),
      navbarStyle: oneOf(rawConfig.layout.navbarStyle, ["floating-pill", "docked", "dots", "none"], "floating-pill"),
    };
  }

  if (isRecord(rawConfig.entrance)) {
    config.entrance = {
      coverTransition: oneOf(rawConfig.entrance.coverTransition, COVER_TRANSITION_IDS, "slide-up"),
      sectionReveal: oneOf(rawConfig.entrance.sectionReveal, ["fade-up", "scale-in", "slide-alternate", "blur-reveal", "none"], "fade-up"),
      speed: oneOf(rawConfig.entrance.speed, ["fast", "normal", "elegant"], "normal"),
    };
  }

  if (isRecord(rawConfig.backgroundMedia)) {
    config.backgroundMedia = {
      type: oneOf(rawConfig.backgroundMedia.type, ["color", "image", "video"], "color"),
      scope: oneOf(rawConfig.backgroundMedia.scope, ["cover", "page"], "cover"),
      posterAssetOrder:
        typeof rawConfig.backgroundMedia.posterAssetOrder === "number" &&
        Number.isInteger(rawConfig.backgroundMedia.posterAssetOrder) &&
        rawConfig.backgroundMedia.posterAssetOrder >= 0 &&
        rawConfig.backgroundMedia.posterAssetOrder <= 7
          ? rawConfig.backgroundMedia.posterAssetOrder
          : undefined,
    };
  }

  if (isRecord(rawConfig.catalogMeta)) {
    config.catalogMeta = {
      category: typeof rawConfig.catalogMeta.category === "string" ? rawConfig.catalogMeta.category.slice(0, 40) : undefined,
      tagline: typeof rawConfig.catalogMeta.tagline === "string" ? rawConfig.catalogMeta.tagline.slice(0, 140) : undefined,
      language: oneOf(rawConfig.catalogMeta.language, ["id", "en"], "id"),
    };
  }

  if (Array.isArray(rawConfig.animatedLayers)) {
    config.animatedLayers = rawConfig.animatedLayers
      .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.id === "string")
      .slice(0, 8)
      .map((item) => ({
        id: String(item.id).slice(0, 40),
        assetOrder: Math.round(clampNum(item.assetOrder, 0, 7, 0)),
        label: typeof item.label === "string" ? item.label.slice(0, 60) : "Ornamen",
        scope: oneOf(item.scope, ["cover", "hero", "floating"], "cover"),
        x: clampNum(item.x, 0, 100, 50),
        y: clampNum(item.y, 0, 100, 30),
        width: clampNum(item.width, 5, 100, 22),
        zIndex: Math.round(clampNum(item.zIndex, 1, 10, 4)),
        opacity: clampNum(item.opacity, 0.1, 1, 1),
        enterAnimation: oneOf(item.enterAnimation, ["fade-in", "zoom-in", "slide-up", "none"], "fade-in"),
        animation: oneOf(item.animation, LOOP_ANIMATION_IDS, "float-slow"),
        durationSec: clampNum(item.durationSec, 2, 20, 6),
        parallax: Boolean(item.parallax),
        hidden: Boolean(item.hidden),
        rotation: clampNum(item.rotation, -180, 180, 0),
        flipX: Boolean(item.flipX),
        flipY: Boolean(item.flipY),
        frameShape: oneOf(item.frameShape, ["none", "arch", "circle", "square"], "none"),
        shadow: oneOf(item.shadow, ["none", "glow", "drop", "float", "outline", "hard"], "none"),
        textEffect: oneOf(item.textEffect, ["none", "shadow", "lift", "hollow", "outline", "echo", "neon", "bg"], "none"),
        positionMode: oneOf(item.positionMode, ["free", "flow", "sticky"], "free"),
        locked: Boolean(item.locked),
        enterTrigger: oneOf(item.enterTrigger, ["off", "open", "scroll"], "open"),
        enterEffect: oneOf(item.enterEffect, ENTER_EFFECT_IDS, "fadeIn"),
        enterDelaySec: clampNum(item.enterDelaySec, 0, 5, 0),
        enterDurationSec: clampNum(item.enterDurationSec, 0.2, 3, 0.8),
        enterDistancePx: clampNum(item.enterDistancePx, 0, 120, 24),
        infiniteAnimation: item.infiniteAnimation !== false,
      }));
  }

  if (Array.isArray(rawConfig.canvasElements)) {
    config.canvasElements = rawConfig.canvasElements
      .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.id === "string" && !isNavMusicKind(item.kind))
      .slice(0, 40)
      .map((item) => ({
        id: String(item.id).slice(0, 64),
        kind: oneOf(item.kind, ["text", "photoFrame", "button", "divider", "ornament", "widget"], "text"),
        label: typeof item.label === "string" ? item.label.slice(0, 80) : "Elemen",
        scope: oneOf(item.scope, ["cover", "page"], "cover"),
        positionMode: oneOf(item.positionMode, ["free", "flow", "sticky"], "free"),
        x: clampNum(item.x, -20, 120, 50),
        y: clampNum(item.y, -20, 120, 30),
        width: clampNum(item.width, 5, 100, 60),
        zIndex: Math.round(clampNum(item.zIndex, 1, 30, 5)),
        opacity: clampNum(item.opacity, 0.1, 1, 1),
        rotation: clampNum(item.rotation, -180, 180, 0),
        flipX: Boolean(item.flipX),
        flipY: Boolean(item.flipY),
        hidden: Boolean(item.hidden),
        locked: Boolean(item.locked),
        text: typeof item.text === "string" ? item.text.slice(0, 500) : undefined,
        bindingKey: oneOf(item.bindingKey, ["none", "coupleTitle", "eventDate", "guestName", "introText", "closingText"], "none"),
        widgetKey: typeof item.widgetKey === "string" ? oneOf(item.widgetKey, ["eventDetails", "countdown", "gallery", "rsvpQr", "gift", "wishes"] as const, "eventDetails") : undefined,
        assetOrder: typeof item.assetOrder === "number" ? Math.round(clampNum(item.assetOrder, 0, 7, 0)) : undefined,
        buttonAction: oneOf(item.buttonAction, ["open-cover", "scroll-rsvp", "scroll-map", "none"], "none"),
        fontFamily: oneOf(item.fontFamily, STUDIO_FONT_FAMILY_VALUES, "body"),
        fontSizePx: clampNum(item.fontSizePx, 10, 72, 16),
        fontWeight: oneOf(item.fontWeight, ["normal", "medium", "semibold", "bold"], "normal"),
        fontStyle: oneOf(item.fontStyle, ["normal", "italic"], "normal"),
        textAlign: oneOf(item.textAlign, ["left", "center", "right"], "center"),
        color: typeof item.color === "string" && /^#[0-9A-Fa-f]{6}$/.test(item.color) ? item.color : undefined,
        bgColor: typeof item.bgColor === "string" && /^#[0-9A-Fa-f]{6}$/.test(item.bgColor) ? item.bgColor : undefined,
        textEffect: oneOf(item.textEffect, ["none", "shadow", "lift", "hollow", "outline", "echo", "neon", "bg"], "none"),
        frameShape: oneOf(item.frameShape, ["none", "arch", "circle", "square"], "none"),
        shadow: oneOf(item.shadow, ["none", "glow", "drop", "float", "outline", "hard"], "none"),
        enterTrigger: oneOf(item.enterTrigger, ["off", "open", "scroll"], "open"),
        enterEffect: oneOf(item.enterEffect, ENTER_EFFECT_IDS, "fadeIn"),
        enterDelaySec: clampNum(item.enterDelaySec, 0, 5, 0),
        enterDurationSec: clampNum(item.enterDurationSec, 0.2, 3, 0.8),
        enterDistancePx: clampNum(item.enterDistancePx, 0, 120, 24),
        animation: oneOf(item.animation, LOOP_ANIMATION_IDS, "none"),
        durationSec: clampNum(item.durationSec, 2, 20, 6),
      }));
  }

  if (isRecord(rawConfig.sampleData)) {
    config.sampleData = {
      partnerOneName: typeof rawConfig.sampleData.partnerOneName === "string" ? rawConfig.sampleData.partnerOneName.slice(0, 60) : undefined,
      partnerTwoName: typeof rawConfig.sampleData.partnerTwoName === "string" ? rawConfig.sampleData.partnerTwoName.slice(0, 60) : undefined,
      eventDateLabel: typeof rawConfig.sampleData.eventDateLabel === "string" ? rawConfig.sampleData.eventDateLabel.slice(0, 80) : undefined,
      locationLabel: typeof rawConfig.sampleData.locationLabel === "string" ? rawConfig.sampleData.locationLabel.slice(0, 120) : undefined,
      introText: typeof rawConfig.sampleData.introText === "string" ? rawConfig.sampleData.introText.slice(0, 300) : undefined,
      closingText: typeof rawConfig.sampleData.closingText === "string" ? rawConfig.sampleData.closingText.slice(0, 300) : undefined,
      musicLabel: typeof rawConfig.sampleData.musicLabel === "string" ? rawConfig.sampleData.musicLabel.slice(0, 60) : undefined,
    };
  }

  if (rawConfig.layoutMode === "blocks" && Array.isArray(rawConfig.blocks)) {
    config.layoutMode = "blocks";
    config.blocks = normalizeBlocks(rawConfig.blocks, config.renderRevision);
    if (config.renderRevision === 2 && isRecord(rawConfig.music) && rawConfig.music.autoplayOnOpen === true) {
      config.music = { autoplayOnOpen: true };
    }
  }

  return config;
}
