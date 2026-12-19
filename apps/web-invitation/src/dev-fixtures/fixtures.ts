/**
 * Dev-only render fixtures for `/dev/render` (Playwright visual and geometry tests).
 * Configs are plain template JSON (same shape the API stores); the page runs them
 * through `normalizeConfig`. Images are generated PNG data URLs, no binary files.
 */

import { makePngDataUrl, photoDataUrl, transparentDataUrl } from './test-images';

export type GalleryFixtureName =
  | 'gallery-slide'
  | 'gallery-slide-preview'
  | 'gallery-slide-down4'
  | 'gallery-slide-left4'
  | 'gallery-grid2'
  | 'gallery-grid3'
  | 'gallery-masonry'
  | 'gallery-edge-0'
  | 'gallery-edge-1'
  | 'gallery-edge-2'
  | 'gallery-edge-24';

export type FixtureName =
  | 'photo-rev1'
  | 'photo-shapes'
  | 'photo-focal'
  | 'text-effects'
  | 'cover-blank'
  | 'video-element'
  | 'video-background'
  | GalleryFixtureName;

export const GALLERY_FIXTURE_NAMES: readonly GalleryFixtureName[] = [
  'gallery-slide',
  'gallery-slide-preview',
  'gallery-slide-down4',
  'gallery-slide-left4',
  'gallery-grid2',
  'gallery-grid3',
  'gallery-masonry',
  'gallery-edge-0',
  'gallery-edge-1',
  'gallery-edge-2',
  'gallery-edge-24',
];

export const FIXTURE_NAMES: readonly FixtureName[] = [
  'photo-rev1',
  'photo-shapes',
  'photo-focal',
  'text-effects',
  'cover-blank',
  'video-element',
  'video-background',
  ...GALLERY_FIXTURE_NAMES,
];

export interface FixtureDefinition {
  config: Record<string, unknown>;
  /** Template `image` asset order -> data URL. */
  assets: Record<number, string>;
  /** `true` shows the page; `false` shows the cover dialog. */
  opened: boolean;
  /** Render in studio preview mode (gallery shows the template sample photos), without edit handles. */
  preview?: boolean;
  /** Template `videoPoster` asset order -> poster data URL. */
  posters?: Record<number, string>;
  /** Template `video` asset order -> URL. Never fetched: preload is none and the fixtures are not near-attached. */
  videos?: Record<number, string>;
}

type Json = Record<string, unknown>;

const BASE: Json = {
  version: 1,
  theme: { primaryColor: '#1d3e33', secondaryColor: '#c59a58', backgroundColor: '#f8f4ee', textColor: '#211c18' },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
  sections: [
    { id: 'hero', enabled: true, order: 1, variant: 'default' },
    { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
  ],
  layoutMode: 'blocks',
};

function coverBlock(): Json {
  return { id: 'blk_cover', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] };
}

/** Free element with every motion field switched off so nothing animates even in revision 2. */
function photo(id: string, over: Json): Json {
  return {
    id,
    kind: 'photoFrame',
    label: id,
    positionMode: 'free',
    x: 0,
    y: 0,
    width: 150,
    zIndex: 1,
    opacity: 1,
    enterTrigger: 'off',
    animation: 'none',
    ...over,
  };
}

/**
 * Revision 1 (no `renderRevision`): free, flow and sticky photoFrames, a photo asset and a
 * transparent PNG asset. Revision 1 draws every photoFrame as the fixed hero arch.
 */
export function photoRev1Config(): Json {
  return {
    ...BASE,
    blocks: [
      coverBlock(),
      {
        id: 'blk_free',
        kind: 'custom',
        label: 'Bebas',
        height: { mode: 'fixed', px: 520 },
        background: { type: 'color', color: '#f1e6d2' },
        elements: [
          photo('rev1_free_photo', { x: 30, y: 40, width: 150, imageAssetOrder: 0 }),
          photo('rev1_free_png', { x: 215, y: 40, width: 150, imageAssetOrder: 1 }),
          photo('rev1_free_wide', { x: 100, y: 300, width: 220, imageAssetOrder: 2 }),
        ],
      },
      {
        id: 'blk_flow',
        kind: 'custom',
        label: 'Mengalir',
        height: { mode: 'auto' },
        elements: [
          photo('rev1_flow_photo', { positionMode: 'flow', width: 150, imageAssetOrder: 0, marginTopPx: 16, marginBottomPx: 24 }),
          photo('rev1_flow_png', { positionMode: 'flow', width: 150, imageAssetOrder: 1, marginBottomPx: 24 }),
          // Sticky renders in the flow layer like flow (x ignored); the upgrade must treat it the same.
          photo('rev1_sticky_photo', { positionMode: 'sticky', x: 40, width: 150, imageAssetOrder: 0, marginBottomPx: 12, stickyTopPx: 8 }),
        ],
      },
      {
        // Real-world shape: auto block, one flow text and a free photo as the lowest element.
        id: 'blk_last',
        kind: 'custom',
        label: 'Penutup',
        height: { mode: 'auto' },
        background: { type: 'gradient', gradient: { from: '#f8f4ee', to: '#e6d3b0', angle: 180 } },
        elements: [
          {
            id: 'rev1_last_text',
            kind: 'text',
            label: 'Teks',
            scope: 'page',
            positionMode: 'flow',
            x: 0,
            y: 0,
            width: 300,
            zIndex: 2,
            opacity: 1,
            text: 'Terima kasih',
            fontSizePx: 20,
            textAlign: 'center',
            enterTrigger: 'off',
            animation: 'none',
          },
          photo('rev1_last_photo', { x: 120, y: 120, width: 150, heightPx: 260, imageAssetOrder: 0 }),
        ],
      },
    ],
  };
}

export function photoRev1Assets(): Record<number, string> {
  return {
    0: photoDataUrl(150, 200, 20),
    1: transparentDataUrl(120),
    2: photoDataUrl(160, 40, 200),
  };
}

type Shape = 'arch' | 'circle' | 'rounded' | 'square';
type Fit = 'cover' | 'contain';

/** Revision 2: 4 shapes x cover/contain, border, soft shadow, extreme ratios and a 200 px image. */
export function photoShapesConfig(): Json {
  const rows: Array<{ shape: Shape; asset: number; height: number }> = [
    { shape: 'arch', asset: 0, height: 200 },
    { shape: 'circle', asset: 1, height: 160 },
    { shape: 'rounded', asset: 2, height: 160 },
    { shape: 'square', asset: 3, height: 160 },
  ];
  const elements: Json[] = [];
  rows.forEach((row, i) => {
    (['cover', 'contain'] as Fit[]).forEach((fit, col) => {
      elements.push(
        photo(`shape_${row.shape}_${fit}`, {
          x: col === 0 ? 24 : 206,
          y: 24 + i * 224,
          width: 160,
          heightPx: row.height,
          frameShape: row.shape,
          cornerRadiusPx: row.shape === 'rounded' ? 28 : undefined,
          borderWidthPx: 4,
          borderColor: '#C9A84C',
          shadow: 'soft',
          bgColor: '#E8DCC8',
          fit,
          imageAssetOrder: row.asset,
        }),
      );
    });
  });
  return {
    ...BASE,
    renderRevision: 2,
    blocks: [
      coverBlock(),
      {
        id: 'blk_shapes',
        kind: 'custom',
        label: 'Bentuk foto',
        height: { mode: 'fixed', px: 24 * 2 + 4 * 224 },
        background: { type: 'color', color: '#fbf7ef' },
        elements,
      },
    ],
  };
}

export function photoShapesAssets(): Record<number, string> {
  return {
    0: photoDataUrl(160, 40, 10), // 4:1
    1: photoDataUrl(60, 180, 130), // 1:3
    2: transparentDataUrl(100), // transparent PNG
    3: photoDataUrl(200, 150, 260), // 200 px wide
  };
}

/** Revision 2: three square cover photos of the same wide image, focalX 0 / 50 / 100 (left, middle, right). */
export function photoFocalConfig(): Json {
  const elements = [0, 50, 100].map((focalX, i) =>
    photo(`focal_${focalX}`, {
      x: 100,
      y: 24 + i * 184,
      width: 160,
      heightPx: 160,
      frameShape: 'square',
      fit: 'cover',
      focalX,
      focalY: 50,
      imageAssetOrder: 0,
    }),
  );
  return {
    ...BASE,
    renderRevision: 2,
    blocks: [
      coverBlock(),
      {
        id: 'blk_focal',
        kind: 'custom',
        label: 'Fokus foto',
        height: { mode: 'fixed', px: 24 * 2 + 3 * 184 - 24 },
        background: { type: 'color', color: '#fbf7ef' },
        elements,
      },
    ],
  };
}

/** 300x100 image in three clear thirds: red (left), green (middle), blue (right). */
export function photoFocalAssets(): Record<number, string> {
  return {
    0: makePngDataUrl(
      300,
      100,
      (x) => (x < 100 ? [200, 40, 40, 255] : x < 200 ? [40, 160, 70, 255] : [40, 80, 200, 255]),
      false,
    ),
  };
}

const TEXT_EFFECTS = ['none', 'shadow', 'lift', 'hollow', 'outline', 'echo', 'neon', 'bg'] as const;

/** Revision 2: one text per effect on a dark background. */
export function textEffectsConfig(): Json {
  return {
    ...BASE,
    renderRevision: 2,
    blocks: [
      coverBlock(),
      {
        id: 'blk_effects',
        kind: 'custom',
        label: 'Efek teks',
        height: { mode: 'auto' },
        background: { type: 'color', color: '#1b1612' },
        elements: TEXT_EFFECTS.map((effect) => ({
          id: `text_${effect}`,
          kind: 'text',
          label: effect,
          positionMode: 'flow',
          width: 320,
          zIndex: 1,
          opacity: 1,
          text: `Efek ${effect}`,
          fontSizePx: 34,
          fontWeight: 'bold',
          color: '#f3d9a4',
          bgColor: effect === 'bg' ? '#8b3a2a' : undefined,
          textEffect: effect,
          enterTrigger: 'off',
          animation: 'none',
          marginTopPx: 18,
          marginBottomPx: 18,
        })),
      },
    ],
  };
}

/**
 * Snapshot of `createBlankStudioConfig()` (web-admin, Task 10): catalog theme, cover + empty custom block.
 * Static because web-invitation cannot import web-admin; the Playwright spec asserts this stays in sync
 * (block ids are random per call, so they are ignored there).
 */
export function coverBlankConfig(): Json {
  return {
    version: 1,
    theme: { primaryColor: '#1d3e33', secondaryColor: '#c59a58', backgroundColor: '#f8f4ee', textColor: '#211c18' },
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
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
    layoutMode: 'blocks',
    renderRevision: 2,
    blocks: [
      { id: 'blk_cover', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
      { id: 'blk_custom', kind: 'custom', label: 'Bagian Baru', height: { mode: 'auto' }, elements: [] },
    ],
  };
}

/** Video asset URL the renderer resolves but a fixture never loads (poster only, deterministic snapshots). */
const FIXTURE_VIDEO_URL = '/templates/fixture-never-fetched.mp4';

/** Revision 2: an `autoplay` and a `tap` video element, each with a poster and no playable source. */
export function videoElementConfig(): Json {
  const video = (id: string, over: Json): Json => ({
    id,
    kind: 'video',
    label: id,
    positionMode: 'flow',
    width: 320,
    heightPx: 200,
    zIndex: 1,
    opacity: 1,
    enterTrigger: 'off',
    animation: 'none',
    videoFit: 'cover',
    cornerRadiusPx: 16,
    marginTopPx: 20,
    ...over,
  });
  return {
    ...BASE,
    renderRevision: 2,
    blocks: [
      coverBlock(),
      {
        id: 'blk_video',
        kind: 'custom',
        label: 'Video',
        height: { mode: 'auto' },
        background: { type: 'color', color: '#f8f4ee' },
        elements: [
          video('video_autoplay', { videoAssetOrder: 0, videoMode: 'autoplay' }),
          video('video_tap', { videoAssetOrder: 1, videoMode: 'tap', marginBottomPx: 20 }),
        ],
      },
    ],
  };
}

/** Revision 2: a fixed block with a video background (poster only), a dark overlay and a text on top. */
export function videoBackgroundConfig(): Json {
  return {
    ...BASE,
    renderRevision: 2,
    blocks: [
      coverBlock(),
      {
        id: 'blk_videobg',
        kind: 'custom',
        label: 'Latar video',
        height: { mode: 'fixed', px: 420 },
        background: {
          type: 'video',
          videoAssetOrder: 0,
          color: '#1b1612',
          overlay: { direction: 'even', color: '#000000', opacity: 0.45, reach: 60 },
        },
        elements: [
          {
            id: 'videobg_text',
            kind: 'text',
            label: 'Teks',
            positionMode: 'free',
            x: 30,
            y: 170,
            width: 330,
            zIndex: 2,
            opacity: 1,
            text: 'Di atas latar video',
            fontSizePx: 30,
            fontWeight: 'bold',
            textAlign: 'center',
            color: '#ffffff',
            enterTrigger: 'off',
            animation: 'none',
          },
        ],
      },
    ],
  };
}

/** Resolve a named fixture; `null` for unknown names. Builds fresh objects on every call. */
export function getFixture(name: string): FixtureDefinition | null {
  switch (name) {
    case 'photo-rev1':
      return { config: photoRev1Config(), assets: photoRev1Assets(), opened: true };
    case 'photo-shapes':
      return { config: photoShapesConfig(), assets: photoShapesAssets(), opened: true };
    case 'photo-focal':
      return { config: photoFocalConfig(), assets: photoFocalAssets(), opened: true };
    case 'text-effects':
      return { config: textEffectsConfig(), assets: {}, opened: true };
    case 'cover-blank':
      return { config: coverBlankConfig(), assets: {}, opened: false };
    case 'video-element':
      return {
        config: videoElementConfig(),
        assets: {},
        posters: { 0: photoDataUrl(160, 100, 200), 1: photoDataUrl(160, 100, 20) },
        videos: { 0: FIXTURE_VIDEO_URL, 1: FIXTURE_VIDEO_URL },
        opened: true,
      };
    case 'video-background':
      return {
        config: videoBackgroundConfig(),
        assets: {},
        posters: { 0: photoDataUrl(100, 160, 120) },
        videos: { 0: FIXTURE_VIDEO_URL },
        opened: true,
      };
    default:
      return galleryFixture(name);
  }
}

/** Interactive resize test: one revision-2 photo rotated 45 degrees (not a screenshot fixture). */
export function resizeRotatedConfig(): Json {
  return {
    ...BASE,
    renderRevision: 2,
    blocks: [
      coverBlock(),
      {
        id: 'blk_resize',
        kind: 'custom',
        label: 'Ubah ukuran',
        height: { mode: 'fixed', px: 520 },
        elements: [
          photo('resize_photo', {
            x: 120,
            y: 150,
            width: 150,
            heightPx: 150,
            rotation: 45,
            frameShape: 'square',
            borderWidthPx: 3,
            borderColor: '#C9A84C',
            fit: 'cover',
            imageAssetOrder: 0,
          }),
        ],
      },
    ],
  };
}

const GALLERY_LAYOUT_BY_NAME: Record<string, string> = {
  'gallery-slide': 'slide',
  'gallery-slide-preview': 'slidePreview',
  'gallery-slide-down4': 'slideDown4',
  'gallery-slide-left4': 'slideLeft4',
  'gallery-grid2': 'grid2',
  'gallery-grid3': 'grid3',
  'gallery-masonry': 'masonry',
};

/** Sample photo sizes: mixed ratios so masonry has uneven columns (CSS scales them down). */
const GALLERY_SIZES: ReadonlyArray<readonly [number, number]> = [
  [60, 90],
  [90, 60],
  [60, 60],
  [60, 100],
  [100, 60],
];

function galleryAssets(count: number): Record<number, string> {
  const out: Record<number, string> = {};
  for (let i = 0; i < count; i++) {
    const [w, h] = GALLERY_SIZES[i % GALLERY_SIZES.length];
    out[i] = photoDataUrl(w, h, (i * 47) % 360);
  }
  return out;
}

function galleryConfig(layout: string, count: number): Json {
  return {
    ...BASE,
    renderRevision: 2,
    blocks: [
      coverBlock(),
      {
        id: 'blk_gallery',
        kind: 'custom',
        label: 'Galeri',
        height: { mode: 'auto' },
        background: { type: 'color', color: '#f8f4ee' },
        elements: [
          {
            id: 'gallery_widget',
            kind: 'widget',
            widgetKey: 'gallery',
            label: 'Galeri',
            positionMode: 'flow',
            width: 360,
            zIndex: 1,
            opacity: 1,
            enterTrigger: 'off',
            animation: 'none',
            galleryLayout: layout,
            galleryAutoplay: false,
            sampleImageOrders: Array.from({ length: count }, (_, i) => i),
          },
        ],
      },
    ],
  };
}

/** Preview samples max out at 24 (BLOCK_LIMITS.maxImageAssets), so the "many photos" edge is 24 (6 pages of 4). */
const GALLERY_EDGE_BY_NAME: Record<string, readonly [string, number]> = {
  'gallery-edge-0': ['grid3', 0],
  'gallery-edge-1': ['grid3', 1],
  'gallery-edge-2': ['grid3', 2],
  'gallery-edge-24': ['slideDown4', 24],
};

function galleryFixture(name: string): FixtureDefinition | null {
  const layout = GALLERY_LAYOUT_BY_NAME[name];
  if (layout) return { config: galleryConfig(layout, 5), assets: galleryAssets(5), opened: true, preview: true };
  const e = GALLERY_EDGE_BY_NAME[name];
  if (!e) return null;
  return { config: galleryConfig(e[0], e[1]), assets: galleryAssets(e[1]), opened: true, preview: true };
}
