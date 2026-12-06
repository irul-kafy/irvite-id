export const ALLOWED_FONTS = [
  "INTER",
  "PLAYFAIR_DISPLAY",
  "LORA",
  "MONTSERRAT",
] as const;

const DEFAULT_CONFIG = {
  version: 1,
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

export interface NormalizedEntranceConfig {
  coverTransition: "slide-up" | "fade-zoom" | "split-curtain";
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
  animation: "none" | "float-slow" | "float-reverse" | "fly-across" | "sway-gentle" | "pulse-glow";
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
  enterEffect: "none" | "fadeIn" | "fadeInUp" | "fadeInDown" | "fadeInLeft" | "fadeInRight" | "zoomIn" | "rollIn" | "backInUp";
  enterDelaySec: number;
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

export interface NormalizedCanvasElement {
  id: string;
  kind: 'text' | 'photoFrame' | 'button' | 'divider' | 'ornament' | 'widget';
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
  text?: string;
  bindingKey: 'none' | 'coupleTitle' | 'eventDate' | 'guestName' | 'introText' | 'closingText';
  widgetKey?: 'eventDetails' | 'countdown' | 'gallery' | 'rsvpQr' | 'gift' | 'wishes';
  assetOrder?: number;
  buttonAction: 'open-cover' | 'scroll-rsvp' | 'scroll-map' | 'none';
  fontFamily: 'heading' | 'body' | 'INTER' | 'PLAYFAIR_DISPLAY' | 'LORA' | 'MONTSERRAT';
  fontSizePx: number;
  fontWeight: 'normal' | 'medium' | 'semibold' | 'bold';
  fontStyle: 'normal' | 'italic';
  textAlign: 'left' | 'center' | 'right';
  color?: string;
  bgColor?: string;
  textEffect: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';
  frameShape: 'none' | 'arch' | 'circle' | 'square';
  shadow: 'none' | 'glow' | 'drop' | 'float' | 'outline' | 'hard';
  enterTrigger: 'off' | 'open' | 'scroll';
  enterEffect: 'none' | 'fadeIn' | 'fadeInUp' | 'fadeInDown' | 'fadeInLeft' | 'fadeInRight' | 'zoomIn' | 'rollIn' | 'backInUp';
  enterDelaySec: number;
  animation: 'none' | 'float-slow' | 'float-reverse' | 'fly-across' | 'sway-gentle' | 'pulse-glow';
  durationSec: number;
}

export interface NormalizedTemplateConfig {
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
      coverTransition: oneOf(rawConfig.entrance.coverTransition, ["slide-up", "fade-zoom", "split-curtain"], "slide-up"),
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
        animation: oneOf(item.animation, ["none", "float-slow", "float-reverse", "fly-across", "sway-gentle", "pulse-glow"], "float-slow"),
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
        enterEffect: oneOf(item.enterEffect, ["none", "fadeIn", "fadeInUp", "fadeInDown", "fadeInLeft", "fadeInRight", "zoomIn", "rollIn", "backInUp"], "fadeIn"),
        enterDelaySec: clampNum(item.enterDelaySec, 0, 5, 0),
        infiniteAnimation: item.infiniteAnimation !== false,
      }));
  }

  if (Array.isArray(rawConfig.canvasElements)) {
    config.canvasElements = rawConfig.canvasElements
      .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.id === "string")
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
        fontFamily: oneOf(item.fontFamily, ["heading", "body", "INTER", "PLAYFAIR_DISPLAY", "LORA", "MONTSERRAT"], "body"),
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
        enterEffect: oneOf(item.enterEffect, ["none", "fadeIn", "fadeInUp", "fadeInDown", "fadeInLeft", "fadeInRight", "zoomIn", "rollIn", "backInUp"], "fadeIn"),
        enterDelaySec: clampNum(item.enterDelaySec, 0, 5, 0),
        animation: oneOf(item.animation, ["none", "float-slow", "float-reverse", "fly-across", "sway-gentle", "pulse-glow"], "none"),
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

  return config;
}
