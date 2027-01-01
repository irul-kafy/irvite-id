/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { TemplateConfigDto } from './dto/template-config.dto';
import { validateTemplateConfig } from './utils/config-validator';
import {
  parseTemplateAssetMetadata,
  parseTemplatePackageManifest,
} from './template-package';
import { TemplatesService } from './templates.service';
import { TemplateVersionsService } from './template-versions.service';
import { SaveDraftVersionDto } from './dto/template-version.dto';

export const el = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  kind: 'text',
  label: 'Teks',
  scope: 'page',
  positionMode: 'free',
  x: 20,
  y: 40,
  width: 200,
  zIndex: 1,
  opacity: 1,
  text: 'Halo',
  ...extra,
});

export const blocksConfig = (overrides: Record<string, unknown> = {}): any => ({
  version: 1,
  theme: {
    primaryColor: '#111827',
    secondaryColor: '#4b5563',
    backgroundColor: '#f9fafb',
    textColor: '#111827',
  },
  typography: { headingFont: 'INTER', bodyFont: 'INTER' },
  sections: [
    { id: 'eventDetails', enabled: true, order: 1, variant: 'default' },
  ],
  layoutMode: 'blocks',
  blocks: [
    {
      id: 'blk_cover',
      kind: 'cover',
      label: 'Sampul',
      height: { mode: 'screen' },
      elements: [el('el_1', { anchorY: 'bottom' })],
    },
    {
      id: 'blk_ev',
      kind: 'eventDetails',
      label: 'Detail',
      height: { mode: 'auto' },
      elements: [],
    },
  ],
  ...overrides,
});

const toDto = (raw: unknown) => plainToInstance(TemplateConfigDto, raw);
const dtoErrors = (raw: unknown) =>
  validateSync(toDto(raw) as object, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

describe('blocks DTO', () => {
  it('accepts a full blocks config', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].background = {
      type: 'image',
      imageAssetOrder: 23,
      fit: 'cover',
      overlay: {
        direction: 'bottom',
        color: '#000000',
        opacity: 0.5,
        reach: 60,
      },
    };
    cfg.blocks[1].background = {
      type: 'gradient',
      gradient: { from: '#ffffff', to: '#000000', angle: 180 },
    };
    cfg.blocks[1].height = { mode: 'fixed', px: 600 };
    cfg.blocks[1].elements = [
      el('el_s', {
        kind: 'shape',
        shapeKind: 'arch',
        fillColor: '#ff0000',
        heightPx: 100,
        marginTopPx: 4,
        marginBottomPx: 4,
      }),
      el('el_g', {
        kind: 'gradientOverlay',
        gradient: { from: '#ffffff', to: '#000000', angle: 90 },
        fallbackText: 'x',
        stickyTopPx: 16,
      }),
      el('el_w', {
        kind: 'widget',
        widgetKey: 'map',
        bindingKey: 'locationName',
      }),
    ];
    expect(dtoErrors(cfg)).toHaveLength(0);
  });

  it('accepts renderRevision 1 or 2 and rejects other values', () => {
    expect(dtoErrors(blocksConfig({ renderRevision: 2 }))).toHaveLength(0);
    expect(dtoErrors(blocksConfig({ renderRevision: 1 }))).toHaveLength(0);
    expect(dtoErrors(blocksConfig({ renderRevision: 3 })).length).toBeGreaterThan(0);
  });

  it('accepts photo style fields and rejects bad ones', () => {
    const withEl = (props: Record<string, unknown>) => {
      const cfg = blocksConfig();
      cfg.blocks[0].elements[0] = { ...cfg.blocks[0].elements[0], ...props };
      return cfg;
    };
    expect(
      dtoErrors(
        withEl({
          frameShape: 'rounded',
          cornerRadiusPx: 24,
          borderWidthPx: 3,
          borderColor: '#C9A84C40',
          fit: 'contain',
          shadow: 'soft',
          bgColor: '#C9A84C14',
        }),
      ),
    ).toHaveLength(0);
    expect(dtoErrors(withEl({ borderColor: '#12345' })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ fit: 'fill' })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ cornerRadiusPx: 201 })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ borderWidthPx: 41 })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ color: '#C9A84C40' })).length).toBeGreaterThan(0);
  });

  it('accepts photo focal point 0..100 and rejects values above 100', () => {
    const withEl = (extra: Record<string, unknown>) => {
      const cfg = blocksConfig();
      Object.assign(cfg.blocks[0].elements[0], extra);
      return cfg;
    };
    expect(dtoErrors(withEl({ focalX: 0, focalY: 100 }))).toHaveLength(0);
    expect(dtoErrors(withEl({ focalX: 101 })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ focalY: -1 })).length).toBeGreaterThan(0);
  });

  it('accepts gallery fields and rejects bad ones', () => {
    const withEl = (extra: Record<string, unknown>) => {
      const cfg = blocksConfig();
      Object.assign(cfg.blocks[0].elements[0], extra);
      return cfg;
    };
    expect(
      dtoErrors(
        withEl({
          galleryLayout: 'slidePreview',
          galleryAspect: '4:5',
          galleryGapPx: 12,
          galleryRadiusPx: 16,
          galleryAutoplay: true,
          galleryIntervalSec: 5,
          galleryDots: true,
          galleryArrows: false,
          galleryShowTitle: true,
          galleryTitle: 'Galeri Kami',
          sampleImageOrders: [0, 5, 23],
        }),
      ),
    ).toHaveLength(0);
    expect(dtoErrors(withEl({ galleryLayout: 'carousel' })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ galleryAspect: '2:1' })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ galleryGapPx: 30 })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ galleryRadiusPx: 33 })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ galleryIntervalSec: 1 })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ galleryIntervalSec: 11 })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ galleryTitle: 'x'.repeat(61) })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ sampleImageOrders: [24] })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ sampleImageOrders: [1.5] })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ sampleImageOrders: [2, 2] })).length).toBeGreaterThan(0);
    expect(
      dtoErrors(withEl({ sampleImageOrders: Array.from({ length: 25 }, (_, i) => i) })).length,
    ).toBeGreaterThan(0);
  });

  it('accepts video element fields and rejects bad ones', () => {
    const withEl = (extra: Record<string, unknown>) => {
      const cfg = blocksConfig();
      Object.assign(cfg.blocks[0].elements[0], { kind: 'video', ...extra });
      return cfg;
    };
    expect(
      dtoErrors(withEl({ videoAssetOrder: 2, videoMode: 'tap', videoFit: 'contain' })),
    ).toHaveLength(0);
    expect(dtoErrors(withEl({ videoAssetOrder: 3 })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ videoMode: 'loop' })).length).toBeGreaterThan(0);
    expect(dtoErrors(withEl({ videoFit: 'fill' })).length).toBeGreaterThan(0);
  });

  it('accepts a video block background and rejects order 3', () => {
    const ok = blocksConfig();
    ok.blocks[0].background = { type: 'video', videoAssetOrder: 0 };
    expect(dtoErrors(ok)).toHaveLength(0);
    const bad = blocksConfig();
    bad.blocks[0].background = { type: 'video', videoAssetOrder: 3 };
    expect(dtoErrors(bad).length).toBeGreaterThan(0);
  });

  it('rejects a non-hex color in a block element', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements[0].color = 'red';
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
  });

  it.each([
    ['imageAssetOrder 24', { type: 'image', imageAssetOrder: 24 }],
    [
      'overlay opacity 2',
      {
        type: 'color',
        overlay: {
          direction: 'bottom',
          color: '#000000',
          opacity: 2,
          reach: 50,
        },
      },
    ],
    [
      'overlay reach 5',
      {
        type: 'color',
        overlay: {
          direction: 'bottom',
          color: '#000000',
          opacity: 1,
          reach: 5,
        },
      },
    ],
    [
      'gradient angle 400',
      {
        type: 'gradient',
        gradient: { from: '#000000', to: '#ffffff', angle: 400 },
      },
    ],
    ['bad bg color', { type: 'color', color: 'javascript:1' }],
  ])('rejects background with %s', (_n, bg) => {
    const cfg = blocksConfig();
    cfg.blocks[0].background = bg;
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
  });

  it('rejects fixed height outside 120..2400', () => {
    const cfg = blocksConfig();
    cfg.blocks[1].height = { mode: 'fixed', px: 100 };
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
  });

  it('accepts auto height with minPx and rejects minPx 50', () => {
    const ok = blocksConfig();
    ok.blocks[1].height = { mode: 'auto', minPx: 380 };
    expect(dtoErrors(ok)).toEqual([]);
    const bad = blocksConfig();
    bad.blocks[1].height = { mode: 'auto', minPx: 50 };
    expect(dtoErrors(bad).length).toBeGreaterThan(0);
  });

  it('rejects 17 blocks and 41 elements per block at DTO level', () => {
    const many = blocksConfig();
    many.blocks = Array.from({ length: 17 }, (_, i) => ({
      id: `b${i}`,
      kind: 'custom',
      label: 'x',
      height: { mode: 'auto' },
      elements: [],
    }));
    expect(dtoErrors(many).length).toBeGreaterThan(0);
    const dense = blocksConfig();
    dense.blocks[0].elements = Array.from({ length: 41 }, (_, i) =>
      el(`e${i}`),
    );
    expect(dtoErrors(dense).length).toBeGreaterThan(0);
  });

  it('allows pixel positions for block elements but legacy still bounded by validator', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements[0].x = 300;
    cfg.blocks[0].elements[0].y = 2000;
    expect(dtoErrors(cfg)).toHaveLength(0);
  });

  it('accepts the studio clamp extremes (x/y -200, x 366, y 2600)', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements = [
      el('el_a', { x: -200, y: -200 }),
      el('el_b', { x: 366, y: 2600 }),
    ];
    expect(dtoErrors(cfg)).toHaveLength(0);
    cfg.blocks[0].elements[0].x = -201;
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
  });

  it('accepts new binding keys and the map/rsvp widget keys', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements = [
      el('a', { bindingKey: 'partnerOneName' }),
      el('b', { bindingKey: 'eventTime' }),
      el('c', { kind: 'widget', widgetKey: 'rsvp' }),
      el('d', { kind: 'widget', widgetKey: 'rsvpQr' }),
    ];
    expect(dtoErrors(cfg)).toHaveLength(0);
  });

  it('accepts the couple data bindings, story and schedule (Fase F4)', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements = [
      ...[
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
      ].map((bindingKey) => el(bindingKey, { bindingKey })),
      el('w1', { kind: 'widget', widgetKey: 'story' }),
      el('w2', { kind: 'widget', widgetKey: 'schedule' }),
    ];
    expect(dtoErrors(cfg)).toHaveLength(0);
    for (const bad of [
      { bindingKey: 'clientPortalKey' },
      { kind: 'widget', widgetKey: 'stories' },
    ]) {
      cfg.blocks[0].elements = [el('x', bad)];
      expect(dtoErrors(cfg).length).toBeGreaterThan(0);
    }
  });

  it('accepts element imageAssetOrder 0..23 and rejects 24, -1 and 1.5', () => {
    const ok = blocksConfig();
    ok.blocks[0].elements = [
      el('p0', { kind: 'photoFrame', imageAssetOrder: 0 }),
      el('p23', { kind: 'photoFrame', imageAssetOrder: 23 }),
    ];
    expect(dtoErrors(ok)).toHaveLength(0);
    for (const bad of [24, -1, 1.5]) {
      const cfg = blocksConfig();
      cfg.blocks[0].elements = [
        el('p', { kind: 'photoFrame', imageAssetOrder: bad }),
      ];
      expect(dtoErrors(cfg).length).toBeGreaterThan(0);
    }
  });
});

describe('validateTemplateConfig blocks mode', () => {
  const run = (cfg: any) => () =>
    validateTemplateConfig(cfg as TemplateConfigDto);

  it('passes a valid blocks config', () => {
    expect(run(blocksConfig())).not.toThrow();
  });

  it('rejects 17 blocks', () => {
    const cfg = blocksConfig();
    for (let i = 0; i < 14; i++) {
      cfg.blocks.push({
        id: `b${i}`,
        kind: 'custom',
        label: 'x',
        height: { mode: 'auto' },
        elements: [],
      });
    }
    expect(run(cfg)).not.toThrow();
    cfg.blocks.push({
      id: 'b99',
      kind: 'custom',
      label: 'x',
      height: { mode: 'auto' },
      elements: [],
    });
    expect(run(cfg)).toThrow('Maximum 16 blocks allowed');
  });

  it('rejects cover at index 1', () => {
    const cfg = blocksConfig();
    cfg.blocks.reverse();
    expect(run(cfg)).toThrow(
      'Exactly one cover block is required and it must be first',
    );
  });

  it('rejects two cover blocks', () => {
    const cfg = blocksConfig();
    cfg.blocks.push({ ...cfg.blocks[0], id: 'blk_c2' });
    expect(run(cfg)).toThrow(
      'Exactly one cover block is required and it must be first',
    );
  });

  it('accepts a cover plus custom block without eventDetails', () => {
    const cfg = blocksConfig();
    cfg.blocks = [
      cfg.blocks[0],
      {
        id: 'blk_custom',
        kind: 'custom',
        label: 'Bagian',
        height: { mode: 'auto' },
        elements: [],
      },
    ];
    expect(run(cfg)).not.toThrow();
  });

  it('accepts a hidden eventDetails block', () => {
    const hidden = blocksConfig();
    hidden.blocks[1].hidden = true;
    expect(run(hidden)).not.toThrow();
  });

  it('still rejects custom before cover', () => {
    const cfg = blocksConfig();
    cfg.blocks = [
      {
        id: 'blk_custom',
        kind: 'custom',
        label: 'Bagian',
        height: { mode: 'auto' },
        elements: [],
      },
      cfg.blocks[0],
    ];
    expect(run(cfg)).toThrow(
      'Exactly one cover block is required and it must be first',
    );
  });

  it('rejects the same widget used twice', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements = [el('w1', { kind: 'widget', widgetKey: 'rsvp' })];
    cfg.blocks[1].elements = [el('w2', { kind: 'widget', widgetKey: 'rsvp' })];
    expect(run(cfg)).toThrow('Widget rsvp can be used only once');
  });

  it.each(['story', 'schedule'])('allows %s only once', (widgetKey) => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements = [el('w1', { kind: 'widget', widgetKey })];
    expect(run(cfg)).not.toThrow();
    cfg.blocks[1].elements = [el('w2', { kind: 'widget', widgetKey })];
    expect(run(cfg)).toThrow(`Widget ${widgetKey} can be used only once`);
  });

  it('treats legacy rsvpQr and rsvp as the same widget', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements = [el('w1', { kind: 'widget', widgetKey: 'rsvp' })];
    cfg.blocks[1].elements = [
      el('w2', { kind: 'widget', widgetKey: 'rsvpQr' }),
    ];
    expect(run(cfg)).toThrow('Widget rsvp can be used only once');
  });

  it('rejects more than 240 elements total', () => {
    const cfg = blocksConfig();
    cfg.blocks = [cfg.blocks[0], cfg.blocks[1]];
    for (let b = 0; b < 7; b++) {
      cfg.blocks.push({
        id: `b${b}`,
        kind: 'custom',
        label: 'x',
        height: { mode: 'auto' },
        elements: Array.from({ length: 35 }, (_, i) => el(`e${b}_${i}`)),
      });
    }
    expect(run(cfg)).toThrow('Maximum 240 elements allowed');
  });

  it('rejects more than 40 elements in one block', () => {
    const cfg = blocksConfig();
    cfg.blocks[0].elements = Array.from({ length: 41 }, (_, i) => el(`e${i}`));
    expect(run(cfg)).toThrow('Maximum 40 elements per block allowed');
  });

  it('rejects fixed heights outside the range', () => {
    const cfg = blocksConfig();
    cfg.blocks[1].height = { mode: 'fixed', px: 3000 };
    expect(run(cfg)).toThrow(
      'Fixed block height must be between 120 and 2400 px',
    );
  });

  it('allows ~200KB blocks configs and rejects ~300KB', () => {
    const big = (kb: number) => {
      const cfg = blocksConfig();
      cfg.blocks[0].label = 'x'.repeat(kb * 1024);
      return cfg;
    };
    expect(run(big(200))).not.toThrow();
    expect(run(big(300))).toThrow('Template configuration exceeds 256KB limit');
  });

  it('keeps legacy 64KB limit and legacy percent ranges', () => {
    const legacy = blocksConfig({ layoutMode: undefined, blocks: undefined });
    legacy.sampleData = { introText: 'x' };
    legacy.catalogMeta = { tagline: 'y'.repeat(70 * 1024) };
    expect(run(legacy)).toThrow('Template configuration exceeds 64KB limit');

    const legacyEl = blocksConfig({ layoutMode: 'legacy', blocks: undefined });
    legacyEl.canvasElements = [el('el_1', { x: 300 })];
    expect(run(legacyEl)).toThrow(BadRequestException);
    legacyEl.canvasElements = [el('el_1', { x: 50, y: 50, width: 80 })];
    expect(run(legacyEl)).not.toThrow();
    legacyEl.canvasElements = [el('el_1', { x: 50, y: 50, width: 2 })];
    expect(run(legacyEl)).toThrow(BadRequestException);
  });

  it('still requires legacy sections in blocks mode', () => {
    const cfg = blocksConfig({ sections: [] });
    expect(run(cfg)).toThrow('The eventDetails section must be present');
  });
});

describe('converted legacy preset (web-admin legacyConfigToBlocks output)', () => {
  // Produced by the web-admin converter from the default catalog preset with its legacy
  // canvasElements hydrated (what the studio saves after opening a legacy template).
  const converted = (): any =>
    JSON.parse(
      readFileSync(
        join(__dirname, '__fixtures__', 'converted-default-preset.json'),
        'utf8',
      ),
    );

  it('is a blocks config that still carries the legacy canvasElements', () => {
    const cfg = converted();
    expect(cfg.layoutMode).toBe('blocks');
    expect(cfg.blocks[0].kind).toBe('cover');
    expect(cfg.canvasElements.length).toBeGreaterThan(0);
  });

  it('passes the DTO whitelist and validateTemplateConfig', () => {
    const cfg = converted();
    expect(dtoErrors(cfg)).toHaveLength(0);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  });
});

describe('template package: image slot', () => {
  it('accepts image slot orders 0..23 and rejects 24', () => {
    const ok = parseTemplateAssetMetadata(
      JSON.stringify([{ fieldName: 'asset_0', slot: 'image', order: 23 }]),
    );
    expect(ok[0]).toMatchObject({ slot: 'image', order: 23 });
    expect(() =>
      parseTemplateAssetMetadata(
        JSON.stringify([{ fieldName: 'asset_0', slot: 'image', order: 24 }]),
      ),
    ).toThrow(BadRequestException);
  });

  it('accepts the cover and the inner catalog picture (thumbnail 0 and 1)', () => {
    const meta = [
      { fieldName: 'asset_0', slot: 'thumbnail', order: 0 },
      { fieldName: 'asset_1', slot: 'thumbnail', order: 1 },
    ];
    expect(parseTemplateAssetMetadata(JSON.stringify(meta))).toEqual(meta);
  });

  it.each([
    ['thumbnail', 2],
    ['background', 1],
    ['music', 1],
  ])('still rejects %s with order %i', (slot, order) => {
    expect(() =>
      parseTemplateAssetMetadata(
        JSON.stringify([{ fieldName: 'asset_0', slot, order }]),
      ),
    ).toThrow(BadRequestException);
  });

  const manifestWith = (assets: unknown) =>
    JSON.stringify({
      schemaVersion: 1,
      name: 'Blocks',
      themeCode: 'BLOCKS_TPL',
      renderer: 'GENERIC',
      config: blocksConfig(),
      assets,
    });

  it('accepts 24 images and rejects 25', () => {
    const paths = (n: number) =>
      Array.from({ length: n }, (_, i) => `images/${i}.png`);
    expect(
      parseTemplatePackageManifest(manifestWith({ images: paths(24) })).assets
        ?.images,
    ).toHaveLength(24);
    expect(() =>
      parseTemplatePackageManifest(manifestWith({ images: paths(25) })),
    ).toThrow(BadRequestException);
  });
});

describe('flag gate for blocks', () => {
  const original = process.env.TEMPLATE_STUDIO_V2;
  afterEach(() => {
    if (original === undefined) delete process.env.TEMPLATE_STUDIO_V2;
    else process.env.TEMPLATE_STUDIO_V2 = original;
  });

  const makeService = () => {
    const prisma: any = {
      template: {
        create: jest.fn().mockResolvedValue({ id: 't1' }),
        update: jest.fn().mockResolvedValue({ id: 't1' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 't1',
          renderer: 'GENERIC',
          _count: { events: 0 },
        }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(),
    };
    return { prisma, service: new TemplatesService(prisma, {} as never) };
  };

  it('create rejects blocks with flag off, accepts with flag on', async () => {
    const { service, prisma } = makeService();
    const dto: any = { name: 'x', themeCode: 'X_TPL', config: blocksConfig() };
    delete process.env.TEMPLATE_STUDIO_V2;
    await expect(service.create(dto)).rejects.toThrow(
      'Block layout requires TEMPLATE_STUDIO_V2',
    );
    expect(prisma.template.create).not.toHaveBeenCalled();
    process.env.TEMPLATE_STUDIO_V2 = 'true';
    await expect(service.create(dto)).resolves.toBeDefined();
  });

  it('update rejects blocks with flag off, accepts with flag on', async () => {
    const { service, prisma } = makeService();
    const dto: any = { config: blocksConfig() };
    delete process.env.TEMPLATE_STUDIO_V2;
    await expect(service.update('t1', dto)).rejects.toThrow(
      'Block layout requires TEMPLATE_STUDIO_V2',
    );
    expect(prisma.template.update).not.toHaveBeenCalled();
    process.env.TEMPLATE_STUDIO_V2 = '1';
    await expect(service.update('t1', dto)).resolves.toBeDefined();
  });

  it('legacy configs are never gated', async () => {
    const { service } = makeService();
    delete process.env.TEMPLATE_STUDIO_V2;
    const dto: any = {
      name: 'x',
      themeCode: 'X_TPL',
      config: blocksConfig({ layoutMode: 'legacy', blocks: undefined }),
    };
    await expect(service.create(dto)).resolves.toBeDefined();
  });

  it('import package rejects blocks with flag off', async () => {
    const prisma: any = {
      template: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(),
    };
    const service = new TemplatesService(prisma, {} as never);
    delete process.env.TEMPLATE_STUDIO_V2;
    const manifest = JSON.stringify({
      schemaVersion: 1,
      name: 'Blocks',
      themeCode: 'B_TPL',
      renderer: 'GENERIC',
      config: blocksConfig(),
    });
    await expect(service.importPackage(manifest, '[]', [])).rejects.toThrow(
      'Block layout requires TEMPLATE_STUDIO_V2',
    );
  });

  it('version draft save rejects blocks with flag off', async () => {
    const prisma: any = { templateVersion: { updateMany: jest.fn() } };
    const service = new TemplateVersionsService(prisma);
    delete process.env.TEMPLATE_STUDIO_V2;
    await expect(
      service.saveDraft('t1', 'v1', {
        config: blocksConfig(),
        expectedUpdatedAt: new Date().toISOString(),
      } as any),
    ).rejects.toThrow('Block layout requires TEMPLATE_STUDIO_V2');
    expect(prisma.templateVersion.updateMany).not.toHaveBeenCalled();
  });
});

describe('upload limits', () => {
  it('keeps multer parts >= files + fields on both upload routes', () => {
    const {
      PACKAGE_UPLOAD_LIMITS,
      ASSET_UPLOAD_LIMITS,
    } = require('./templates.controller');
    for (const l of [PACKAGE_UPLOAD_LIMITS, ASSET_UPLOAD_LIMITS]) {
      expect(l.files).toBe(42);
      expect(l.parts).toBeGreaterThanOrEqual(l.files + l.fields);
    }
  });
});

describe('image slot through the service', () => {
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  const file = (name: string) =>
    ({ fieldname: name, size: png.length, buffer: png }) as Express.Multer.File;

  const makeTx = () => ({
    $queryRaw: jest.fn().mockResolvedValue([]),
    templateAsset: {
      findUnique: jest.fn().mockResolvedValue(null),
      delete: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    template: {
      findUnique: jest.fn().mockResolvedValue({ renderer: 'CODED' }),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation(({ data }) => ({ id: 'tpl-1', ...data })),
      update: jest.fn().mockResolvedValue({ id: 't1', assets: [] }),
    },
  });
  const makeService = () => {
    const tx = makeTx();
    const prisma: any = {
      template: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 't1', _count: { events: 0 } }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      templateAsset: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn().mockImplementation((cb) => cb(tx)),
    };
    const storage: any = {
      generateKey: jest.fn().mockReturnValue('media/x.png'),
      writeFile: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    return { tx, storage, service: new TemplatesService(prisma, storage) };
  };

  it('replaceAssets stores slot image order 23 and rejects order 24', async () => {
    const { tx, service } = makeService();
    await service.replaceAssets(
      't1',
      JSON.stringify([{ fieldName: 'asset_0', slot: 'image', order: 23 }]),
      [file('asset_0')],
    );
    expect(tx.templateAsset.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ slot: 'image', order: 23 }),
    });
    await expect(
      service.replaceAssets(
        't1',
        JSON.stringify([{ fieldName: 'asset_0', slot: 'image', order: 24 }]),
        [file('asset_0')],
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('importPackage stores image assets and keeps layoutMode and blocks', async () => {
    const { tx, service } = makeService();
    process.env.TEMPLATE_STUDIO_V2 = 'true';
    try {
      const manifest = JSON.stringify({
        schemaVersion: 1,
        name: 'Blocks',
        themeCode: 'B_TPL',
        renderer: 'GENERIC',
        config: blocksConfig(),
        assets: { images: ['images/0.png', 'images/1.png'] },
      });
      await service.importPackage(
        manifest,
        JSON.stringify([
          { fieldName: 'asset_0', slot: 'image', order: 0 },
          { fieldName: 'asset_1', slot: 'image', order: 1 },
        ]),
        [file('asset_0'), file('asset_1')],
      );
    } finally {
      delete process.env.TEMPLATE_STUDIO_V2;
    }
    const created = tx.template.create.mock.calls[0][0].data.config;
    expect(created.layoutMode).toBe('blocks');
    expect(created.blocks).toHaveLength(2);
    expect(created.blocks[0].kind).toBe('cover');
    const rows = tx.templateAsset.createMany.mock.calls[0][0].data;
    expect(rows.map((r: any) => [r.slot, r.order])).toEqual([
      ['image', 0],
      ['image', 1],
    ]);
  });
});

describe('studio saves blocks through template versions', () => {
  const original = process.env.TEMPLATE_STUDIO_V2;
  beforeEach(() => {
    process.env.TEMPLATE_STUDIO_V2 = 'true';
  });
  afterEach(() => {
    if (original === undefined) delete process.env.TEMPLATE_STUDIO_V2;
    else process.env.TEMPLATE_STUDIO_V2 = original;
  });

  const updatedAt = new Date('2026-12-12T10:00:00.000Z');

  it('SaveDraftVersionDto keeps blocks under whitelist + forbidNonWhitelisted', () => {
    const dto = plainToInstance(SaveDraftVersionDto, {
      config: blocksConfig(),
      expectedUpdatedAt: updatedAt.toISOString(),
    });
    expect(
      validateSync(dto as object, {
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    ).toEqual([]);
    expect((dto.config as any).blocks).toHaveLength(2);
  });

  it('saveDraft stores a blocks config with the flag on', async () => {
    const prisma: any = {
      templateVersion: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirst: jest.fn().mockResolvedValue({
          id: 'v1',
          versionNo: 2,
          status: 'DRAFT',
          updatedAt,
        }),
      },
    };
    const service = new TemplateVersionsService(prisma);
    const body: SaveDraftVersionDto = {
      config: blocksConfig(),
      expectedUpdatedAt: updatedAt.toISOString(),
    };
    await service.saveDraft('t1', 'v1', body);
    const call = prisma.templateVersion.updateMany.mock.calls[0][0];
    expect(call.where).toEqual(
      expect.objectContaining({ id: 'v1', status: 'DRAFT', updatedAt }),
    );
    expect(call.data.config.layoutMode).toBe('blocks');
  });

  it('saveDraft applies the same 256 KB blocks limit as template update', async () => {
    const prisma: any = { templateVersion: { updateMany: jest.fn() } };
    const service = new TemplateVersionsService(prisma);
    const big = blocksConfig();
    big.blocks[1].elements = [el('el_big', { text: 'x'.repeat(270 * 1024) })];
    await expect(
      service.saveDraft('t1', 'v1', {
        config: big,
        expectedUpdatedAt: updatedAt.toISOString(),
      } as any),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.templateVersion.updateMany).not.toHaveBeenCalled();
  });

  it('publishVersion promotes a blocks draft and copies it to templates.config', async () => {
    const config = blocksConfig();
    const prisma: any = {
      templateVersion: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'v1',
          versionNo: 2,
          status: 'DRAFT',
          config,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({
          id: 'v1',
          versionNo: 2,
          status: 'PUBLISHED',
        }),
      },
      template: { update: jest.fn().mockResolvedValue({ id: 't1' }) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    prisma.$transaction = jest.fn((cb: (tx: any) => unknown) =>
      Promise.resolve(cb(prisma)),
    );
    const service = new TemplateVersionsService(prisma);
    const published = await service.publishVersion('t1', 'v1', {}, {
      id: 'sa',
      email: 'sa@irvite.id',
      role: 'SUPER_ADMIN',
    } as any);
    expect(published.status).toBe('PUBLISHED');
    expect(prisma.template.update).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { config },
    });
  });

  describe('Fase C1: groupId validation', () => {
    it('accepts valid groupId on block elements and preserves legacy elements without groupId', () => {
      const cfg = blocksConfig();
      cfg.blocks[0].elements = [
        el('e1', { groupId: 'grp_hero_1' }),
        el('e2', { groupId: 'grp-hero-1' }),
        el('e3'),
      ];
      expect(dtoErrors(cfg)).toEqual([]);
    });

    it('rejects groupId with unsafe characters or length > 80', () => {
      const badChars = blocksConfig();
      badChars.blocks[0].elements = [el('e1', { groupId: 'grp<script>' })];
      expect(dtoErrors(badChars).length).toBeGreaterThan(0);

      const tooLong = blocksConfig();
      tooLong.blocks[0].elements = [el('e1', { groupId: 'g'.repeat(81) })];
      expect(dtoErrors(tooLong).length).toBeGreaterThan(0);
    });
  });
});

describe('Fase C2: ornament libraryKey validation', () => {
  const ornament = (id: string, extra: Record<string, unknown> = {}) =>
    el(id, {
      kind: 'ornament',
      label: 'Hiasan',
      text: undefined,
      width: 120,
      heightPx: 104,
      ...extra,
    });
  const withElements = (elements: unknown[]) => {
    const cfg = blocksConfig();
    cfg.blocks[1].elements = elements;
    return cfg;
  };

  it('accepts a known libraryKey on an ornament, and ornaments without it', () => {
    const cfg = withElements([
      ornament('o1', { libraryKey: 'bunga-melati', color: '#8a6d3b' }),
      ornament('o2', { assetOrder: 0 }),
    ]);
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  });

  it('rejects a malformed libraryKey in the DTO', () => {
    for (const bad of ['Bunga', 'a/b', 'x'.repeat(61), '', 12]) {
      const cfg = withElements([ornament('o1', { libraryKey: bad })]);
      expect(dtoErrors(cfg).length).toBeGreaterThan(0);
    }
  });

  it('rejects libraryKey on a text element with 400', () => {
    const cfg = withElements([el('t1', { libraryKey: 'bunga-melati' })]);
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      BadRequestException,
    );
  });

  it('rejects a well-formed key that is not in the library with 400', () => {
    const cfg = withElements([ornament('o1', { libraryKey: 'bunga-tidak-ada' })]);
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      BadRequestException,
    );
  });

  it('rejects libraryKey on legacy canvas elements', () => {
    const cfg = blocksConfig();
    delete cfg.layoutMode;
    delete cfg.blocks;
    cfg.canvasElements = [
      {
        id: 'c1',
        kind: 'ornament',
        label: 'Orn',
        scope: 'page',
        x: 10,
        y: 10,
        width: 20,
        zIndex: 1,
        opacity: 1,
        libraryKey: 'bunga-melati',
      },
    ];
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      BadRequestException,
    );
  });
});

describe('Fase D1: element interaction validation', () => {
  const withElements = (elements: unknown[]) => {
    const cfg = blocksConfig();
    cfg.blocks[1].elements = elements;
    return cfg;
  };
  const withInteraction = (
    interaction: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ) => withElements([el('t1', { interaction, ...extra })]);
  const photo = (interaction: Record<string, unknown>) =>
    withElements([
      el('p1', {
        kind: 'photoFrame',
        label: 'Foto',
        text: undefined,
        imageAssetOrder: 0,
        interaction,
      }),
    ]);
  /** Rejected by the DTO, or (if the DTO passes) by the validator with the given message. */
  const rejected = (cfg: unknown, message?: RegExp) => {
    if (dtoErrors(cfg).length > 0) return;
    expect(message).toBeDefined();
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(message);
  };
  const dtoRejects = (cfg: unknown) =>
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
  /** Rejected by the validator even when the DTO is bypassed (stored configs). */
  const validatorRejects = (cfg: unknown, message: RegExp) => {
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      BadRequestException,
    );
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(message);
  };
  const accepted = (cfg: unknown) => {
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  };

  it('accepts a full openLink interaction on a text element', () => {
    accepted(
      withInteraction({
        action: 'openLink',
        url: 'https://example.com/a?b=1',
        press: 'shrink',
        pressEffect: 'bounce',
      }),
    );
  });

  it('accepts the params-free and optional-param actions', () => {
    accepted(withInteraction({ action: 'openInvitation' }));
    accepted(withInteraction({ action: 'addToCalendar' }));
    accepted(withInteraction({ action: 'maps' }));
    accepted(withInteraction({ action: 'maps', query: 'Gedung Serbaguna' }));
    accepted(
      withInteraction({ action: 'whatsapp', phone: '+62 812-3456', message: 'Halo' }),
    );
    accepted(withInteraction({ action: 'copyText', text: 'a\nb 🎉' }));
    accepted(withInteraction({ action: 'jumpToBlock', blockId: 'blk_ev' }));
  });

  it('rejects unsafe or malformed openLink urls', () => {
    for (const url of [
      'javascript:alert(1)',
      'data:text/html,x',
      'http://x.com',
      '//evil.com',
      'https://a b.com',
      'https://',
      'https:///evil.com',
      'https://@a.com',
    ]) {
      validatorRejects(
        withInteraction({ action: 'openLink', url }),
        /Element t1 interaction needs a valid https url/,
      );
    }
  });

  it('rejects credentials, uppercase scheme, leading space and control chars in url', () => {
    for (const url of [
      'https://user:pw@example.com',
      'https://user@example.com',
      'HTTPS://example.com',
      ' https://example.com',
      'https://exa\u0007mple.com',
      'https://example.com/a\nb',
    ]) {
      validatorRejects(
        withInteraction({ action: 'openLink', url }),
        /Element t1 interaction needs a valid https url/,
      );
    }
  });

  it('accepts unfinished interactions: absent or empty url/phone/blockId/text', () => {
    for (const action of [
      'openLink',
      'whatsapp',
      'jumpToBlock',
      'copyText',
    ]) {
      accepted(withInteraction({ action }));
    }
    accepted(withInteraction({ action: 'openLink', url: '' }));
    accepted(withInteraction({ action: 'whatsapp', phone: '' }));
    accepted(withInteraction({ action: 'jumpToBlock', blockId: '' }));
    accepted(withInteraction({ action: 'copyText', text: '' }));
    accepted(
      withInteraction({
        action: 'maps',
        query: '',
        message: '',
        url: '',
        phone: '',
        blockId: '',
        text: '',
      }),
    );
  });

  it('caps jumpToBlock blockId at 64 chars, the element/block id cap (M-7)', () => {
    accepted(withInteraction({ action: 'jumpToBlock', blockId: 'b'.repeat(64) }));
    validatorRejects(
      withInteraction({ action: 'jumpToBlock', blockId: 'b'.repeat(65) }),
      /Element t1 interaction has an invalid blockId/,
    );
    dtoRejects(withInteraction({ action: 'jumpToBlock', blockId: 'b'.repeat(65) }));
  });

  it('rejects missing or bad params per action', () => {
    validatorRejects(
      withInteraction({ action: 'jumpToBlock', blockId: 'a b' }),
      /Element t1 interaction has an invalid blockId/,
    );
    validatorRejects(
      withInteraction({ action: 'whatsapp', phone: 'abc' }),
      /Element t1 interaction has an invalid phone/,
    );
    dtoRejects(withInteraction({ action: 'whatsapp', phone: 'abc' }));
    dtoRejects(withInteraction({ action: 'jumpToBlock', blockId: 'a b' }));
    dtoRejects(withInteraction({ press: 'shrink' }));
    dtoRejects(withInteraction({ action: 'openInvitation', press: 'glow' }));
    dtoRejects(withInteraction({ action: 'openInvitation', pressEffect: 'wobble' }));
  });

  it('rejects over-long text and url', () => {
    dtoRejects(withInteraction({ action: 'copyText', text: 'x'.repeat(501) }));
    dtoRejects(
      withInteraction({
        action: 'openLink',
        url: 'https://example.com/' + 'a'.repeat(481),
      }),
    );
    accepted(withInteraction({ action: 'copyText', text: 'x'.repeat(500) }));
  });

  it('allows zoomPhoto only on photoFrame', () => {
    rejected(
      withInteraction({ action: 'zoomPhoto' }),
      /Element t1 can use zoomPhoto only on a photoFrame/,
    );
    accepted(photo({ action: 'zoomPhoto' }));
  });

  it('rejects interaction on a widget element', () => {
    const cfg = withElements([
      el('w1', {
        kind: 'widget',
        label: 'RSVP',
        text: undefined,
        widgetKey: 'rsvp',
        interaction: { action: 'openInvitation' },
      }),
    ]);
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      /cannot use interaction/,
    );
  });

  it('rejects interaction on a video element', () => {
    const cfg = withElements([
      el('v1', {
        kind: 'video',
        label: 'Video',
        text: undefined,
        videoAssetOrder: 0,
        interaction: { action: 'openInvitation' },
      }),
    ]);
    validatorRejects(cfg, /Element v1 is a video and cannot use interaction/);
  });

  it('validator alone rejects unknown action and bad press/pressEffect', () => {
    validatorRejects(
      withInteraction({ action: 'teleport' }),
      /Element t1 has an unknown interaction action/,
    );
    dtoRejects(withInteraction({ action: 'teleport' }));
    validatorRejects(
      withInteraction({ action: 'openInvitation', press: 'glow' }),
      /Element t1 has an invalid interaction press$/,
    );
    validatorRejects(
      withInteraction({ action: 'openInvitation', pressEffect: 'wobble' }),
      /Element t1 has an invalid interaction pressEffect/,
    );
    validatorRejects(
      withInteraction({ action: 'copyText', text: 'x'.repeat(501) }),
      /Element t1 interaction text must be a string of at most 500/,
    );
    validatorRejects(
      withInteraction({ action: 'maps', query: 'q'.repeat(201) }),
      /Element t1 interaction query must be a string of at most 200/,
    );
    validatorRejects(
      withInteraction({ action: 'whatsapp', message: 'm'.repeat(501) }),
      /Element t1 interaction message must be a string of at most 500/,
    );
    validatorRejects(
      withInteraction({ action: 'openLink', url: 12 }),
      /Element t1 interaction url must be a string/,
    );
  });

  it('rejects interaction on legacy canvas elements', () => {
    const cfg = blocksConfig();
    delete cfg.layoutMode;
    delete cfg.blocks;
    cfg.canvasElements = [
      {
        id: 'c1',
        kind: 'text',
        label: 'Teks',
        scope: 'page',
        x: 10,
        y: 10,
        width: 20,
        zIndex: 1,
        opacity: 1,
        interaction: { action: 'openInvitation' },
      },
    ];
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      /cannot use interaction/,
    );
  });

  it('names the element in the error message', () => {
    const cfg = withInteraction({ action: 'zoomPhoto' });
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(/Element t1 /);
  });
});

describe('Fase D2: popup, startHidden, openPopup, toggleElements validation', () => {
  const popupBlock = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    kind: 'popup',
    label: 'Popup',
    height: { mode: 'auto' },
    elements: [],
    ...extra,
  });
  const withPopups = (n: number, extra: Record<string, unknown> = {}) => {
    const cfg = blocksConfig();
    for (let i = 0; i < n; i++) cfg.blocks.push(popupBlock(`pop_${i}`, extra));
    return cfg;
  };
  const withEl = (extra: Record<string, unknown>) => {
    const cfg = blocksConfig();
    cfg.blocks[1].elements = [el('t1', extra)];
    return cfg;
  };
  const accepted = (cfg: unknown) => {
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  };

  it('accepts up to 5 popup blocks', () => {
    accepted(withPopups(5));
  });

  it('rejects a 6th popup block', () => {
    expect(() => validateTemplateConfig(toDto(withPopups(6)))).toThrow(
      /Maximum 5 popup blocks/,
    );
  });

  it('rejects popup with hidden true', () => {
    const cfg = withPopups(1, { hidden: true });
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      /popup block cannot be hidden/,
    );
  });

  it('accepts a finished openPopup and toggleElements', () => {
    accepted(withEl({ interaction: { action: 'openPopup', popupBlockId: 'pop_0' } }));
    accepted(
      withEl({
        interaction: { action: 'toggleElements', targetIds: ['a', 'b_2', 'c-3'] },
      }),
    );
  });

  it('accepts openPopup with empty popupBlockId (unfinished)', () => {
    accepted(withEl({ interaction: { action: 'openPopup' } }));
    accepted(withEl({ interaction: { action: 'openPopup', popupBlockId: '' } }));
    accepted(withEl({ interaction: { action: 'toggleElements' } }));
    accepted(withEl({ interaction: { action: 'toggleElements', targetIds: [] } }));
  });

  it('rejects a malformed popupBlockId', () => {
    const cfg = withEl({ interaction: { action: 'openPopup', popupBlockId: 'a b' } });
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      /invalid popupBlockId/,
    );
  });

  it('caps popupBlockId and targetIds at 64 chars, the element/block id cap (M-7)', () => {
    accepted(withEl({ interaction: { action: 'openPopup', popupBlockId: 'p'.repeat(64) } }));
    accepted(withEl({ interaction: { action: 'toggleElements', targetIds: ['t'.repeat(64)] } }));
    const cfg = withEl({ interaction: { action: 'openPopup', popupBlockId: 'p'.repeat(65) } });
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(/invalid popupBlockId/);
  });

  it('rejects toggleElements with 11 targetIds', () => {
    const targetIds = Array.from({ length: 11 }, (_, i) => `e${i}`);
    const cfg = withEl({ interaction: { action: 'toggleElements', targetIds } });
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(/at most 10 ids/);
  });

  it('rejects targetIds with an invalid id', () => {
    for (const bad of ['a b', '', 'x'.repeat(65), 7]) {
      const cfg = withEl({
        interaction: { action: 'toggleElements', targetIds: ['ok', bad] },
      });
      expect(dtoErrors(cfg).length).toBeGreaterThan(0);
      expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
        /invalid target id/,
      );
    }
  });

  it('accepts startHidden boolean and rejects a string', () => {
    accepted(withEl({ startHidden: true }));
    accepted(withEl({ startHidden: false }));
    const cfg = withEl({ startHidden: 'yes' });
    expect(dtoErrors(cfg).length).toBeGreaterThan(0);
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      /startHidden must be a boolean/,
    );
  });

  it('allows startHidden on widget and video elements', () => {
    const cfg = blocksConfig();
    cfg.blocks[1].elements = [
      el('w1', { kind: 'widget', widgetKey: 'rsvp', text: undefined, startHidden: true }),
    ];
    accepted(cfg);
  });
});

describe('text style fields (Fase E1)', () => {
  const withEl = (extra: Record<string, unknown>, revision: 1 | 2 = 2) => {
    const cfg = blocksConfig({ renderRevision: revision });
    cfg.blocks[1].elements = [el('t1', extra)];
    return cfg;
  };
  const accepted = (cfg: unknown) => {
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  };

  it('accepts every text style field at its bounds', () => {
    accepted(
      withEl({
        letterSpacingPx: -5,
        lineHeight: 0.8,
        textTransform: 'capitalize',
        textDecoration: 'line-through',
        textShadowColor: '#00000080',
        textShadowX: -50,
        textShadowY: -50,
        textShadowBlur: 0,
        fontSizePx: 8,
      }),
    );
    accepted(
      withEl({
        letterSpacingPx: 40,
        lineHeight: 3,
        textTransform: 'capitalize',
        textDecoration: 'line-through',
        textShadowColor: '#00000080',
        textShadowX: 50,
        textShadowY: 50,
        textShadowBlur: 80,
        fontSizePx: 160,
      }),
    );
  });

  it.each([
    ['letterSpacingPx', -5.5],
    ['letterSpacingPx', 40.5],
    ['lineHeight', 0.79],
    ['lineHeight', 3.01],
    ['textShadowX', 51],
    ['textShadowY', -51],
    ['textShadowBlur', -1],
    ['textShadowBlur', 81],
    ['fontSizePx', 7],
    ['fontSizePx', 161],
  ])('rejects out-of-range text style number %s = %s', (key, value) => {
    expect(dtoErrors(withEl({ [key]: value })).length).toBeGreaterThan(0);
  });

  it.each([
    ['textTransform', 'small-caps'],
    ['textDecoration', 'overline'],
    ['textShadowColor', '#000'],
    ['textShadowColor', 'rgba(0,0,0,.5)'],
    ['textShadowColor', '#0000008'],
  ])('rejects bad enum or color %s = %s', (key, value) => {
    expect(dtoErrors(withEl({ [key]: value })).length).toBeGreaterThan(0);
  });

  it('revision 1 blocks reject the new text fields and sizes outside 10-72', () => {
    for (const extra of [
      { letterSpacingPx: 1 },
      { lineHeight: 1.5 },
      { textTransform: 'uppercase' },
      { textDecoration: 'underline' },
      { textShadowColor: '#000000' },
      { textShadowX: 1 },
      { textShadowY: 1 },
      { textShadowBlur: 1 },
    ]) {
      expect(() =>
        validateTemplateConfig(toDto(withEl(extra, 1))),
      ).toThrow(/revision 2/);
    }
    expect(() =>
      validateTemplateConfig(toDto(withEl({ fontSizePx: 100 }, 1))),
    ).toThrow(/font size must be 10/);
    expect(() =>
      validateTemplateConfig(toDto(withEl({ fontSizePx: 9 }, 1))),
    ).toThrow(/font size must be 10/);
    expect(() =>
      validateTemplateConfig(toDto(withEl({ fontSizePx: 72 }, 1))),
    ).not.toThrow();
    expect(() =>
      validateTemplateConfig(toDto(withEl({ fontSizePx: 10 }, 1))),
    ).not.toThrow();
  });

  it('revision 2 keeps accepting 8-160', () => {
    accepted(withEl({ fontSizePx: 160, letterSpacingPx: 2 }, 2));
  });

  it('rejects text style fields on non-text elements', () => {
    const cfg = withEl({ kind: 'button', letterSpacingPx: 1 });
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      'Element t1 can use letterSpacingPx only as text',
    );
  });

  it('legacy canvas elements reject text style fields and keep the 10-72 size', () => {
    const legacy = (extra: Record<string, unknown>) => {
      const cfg = blocksConfig({ layoutMode: 'legacy', blocks: undefined });
      cfg.canvasElements = [el('c1', { x: 50, y: 50, width: 80, ...extra })];
      return cfg;
    };
    expect(() =>
      validateTemplateConfig(toDto(legacy({ lineHeight: 1.5 }))),
    ).toThrow('Canvas element c1 cannot use lineHeight');
    expect(() =>
      validateTemplateConfig(toDto(legacy({ fontSizePx: 100 }))),
    ).toThrow('Canvas element c1 font size must be 10–72 px');
    expect(() =>
      validateTemplateConfig(toDto(legacy({ fontSizePx: 72 }))),
    ).not.toThrow();
  });

  it('config without the new fields validates exactly as before', () => {
    accepted(blocksConfig());
  });
});

describe('Detail Acara optional (Fase E3)', () => {
  const section = (id: string, order: number, enabled = true) => ({
    id,
    enabled,
    order,
    variant: 'default',
  });
  const cover = () => blocksConfig().blocks[0];
  const passes = (cfg: unknown) => {
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  };

  it('rev 2 blocks may omit or disable eventDetails section', () => {
    passes(blocksConfig({ renderRevision: 2, sections: [] }));
    passes(
      blocksConfig({
        renderRevision: 2,
        sections: [section('eventDetails', 1, false)],
      }),
    );
    passes(
      blocksConfig({
        renderRevision: 2,
        sections: [section('greeting', 1)],
      }),
    );
  });

  it('rev 2 blocks without an eventDetails block or widget pass', () => {
    passes(blocksConfig({ renderRevision: 2, blocks: [cover()] }));
    passes(
      blocksConfig({
        renderRevision: 2,
        blocks: [
          cover(),
          {
            id: 'blk_c',
            kind: 'custom',
            label: 'Bagian',
            height: { mode: 'auto' },
            elements: [
              el('w', {
                kind: 'widget',
                widgetKey: 'countdown',
                positionMode: 'flow',
              }),
            ],
          },
        ],
      }),
    );
  });

  it('rev 1 and legacy still require eventDetails', () => {
    for (const rev of [{}, { renderRevision: 1 }]) {
      expect(() =>
        validateTemplateConfig(toDto(blocksConfig({ ...rev, sections: [] }))),
      ).toThrow('The eventDetails section must be present');
      expect(() =>
        validateTemplateConfig(
          toDto(
            blocksConfig({
              ...rev,
              sections: [section('eventDetails', 1, false)],
            }),
          ),
        ),
      ).toThrow('The eventDetails section must be enabled');
    }
  });

  it('rev 2 still rejects a second eventDetails widget', () => {
    const widgetBlock = (id: string) => ({
      id,
      kind: 'custom',
      label: 'Bagian',
      height: { mode: 'auto' },
      elements: [
        el(`${id}_w`, {
          kind: 'widget',
          widgetKey: 'eventDetails',
          positionMode: 'flow',
        }),
      ],
    });
    const cfg = blocksConfig({
      renderRevision: 2,
      blocks: [cover(), widgetBlock('b1'), widgetBlock('b2')],
    });
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      'Widget eventDetails can be used only once',
    );
  });

  it('rev 2 still rejects duplicate section ids and orders', () => {
    expect(() =>
      validateTemplateConfig(
        toDto(
          blocksConfig({
            renderRevision: 2,
            sections: [section('greeting', 1), section('greeting', 2)],
          }),
        ),
      ),
    ).toThrow('Duplicate section ID found: greeting');
    expect(() =>
      validateTemplateConfig(
        toDto(
          blocksConfig({
            renderRevision: 2,
            sections: [section('greeting', 1), section('rsvp', 1)],
          }),
        ),
      ),
    ).toThrow('Duplicate section order found: 1');
  });
});

describe('Sampul bebas (Fase E4)', () => {
  const passes = (cfg: unknown) => {
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  };
  const withCoverElements = (
    elements: unknown[],
    overrides: Record<string, unknown> = {},
  ) => {
    const cfg = blocksConfig(overrides);
    cfg.blocks[0].elements = elements;
    return cfg;
  };

  it('rev 2 accepts an empty cover', () => {
    passes(withCoverElements([], { renderRevision: 2 }));
  });

  it('rev 2 accepts a cover without an opener', () => {
    passes(withCoverElements([el('t1')], { renderRevision: 2 }));
  });

  it('rev 1 also accepts an empty cover', () => {
    passes(withCoverElements([]));
  });

  it('cover is still required and first', () => {
    const base = blocksConfig({ renderRevision: 2 });
    const [cover, other] = base.blocks;
    expect(() =>
      validateTemplateConfig(toDto({ ...base, blocks: [other] })),
    ).toThrow('Exactly one cover block is required and it must be first');
    expect(() =>
      validateTemplateConfig(toDto({ ...base, blocks: [other, cover] })),
    ).toThrow('Exactly one cover block is required and it must be first');
  });
});

describe('widget style (Fase E2)', () => {
  const withWidget = (
    widgetStyle: unknown,
    {
      revision = 2,
      widgetKey = 'rsvp',
      kind = 'widget',
    }: { revision?: 1 | 2; widgetKey?: string; kind?: string } = {},
  ) => {
    const cfg = blocksConfig({ renderRevision: revision });
    cfg.blocks[1].elements = [
      el('w1', {
        kind,
        label: 'Widget',
        ...(kind === 'widget' ? { widgetKey } : {}),
        widgetStyle,
      }),
    ];
    return cfg;
  };
  const accepted = (cfg: unknown) => {
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  };
  const colors = {
    textColor: '#112233',
    accentColor: '#AABBCC',
    backgroundColor: '#11223380',
    borderColor: '#FFFFFF',
    fontFamily: 'LORA',
  };

  it('accepts every field at its bounds', () => {
    accepted(
      withWidget({ ...colors, borderWidthPx: 0, cornerRadiusPx: 0 }),
    );
    accepted(
      withWidget({ ...colors, borderWidthPx: 20, cornerRadiusPx: 80 }),
    );
  });

  it.each([
    'eventDetails',
    'countdown',
    'map',
    'rsvp',
    'rsvpQr',
    'guestQr',
    'gift',
    'wishes',
    'story',
    'schedule',
  ])('accepts all styleable widgets: %s', (widgetKey) => {
    accepted(withWidget({ textColor: '#112233' }, { widgetKey }));
  });

  it('accepts an empty widgetStyle', () => {
    accepted(withWidget({}));
  });

  it.each([
    ['borderWidthPx', -1],
    ['borderWidthPx', 21],
    ['borderWidthPx', NaN],
    ['cornerRadiusPx', -1],
    ['cornerRadiusPx', 81],
    ['textColor', '#11223380'],
    ['textColor', 'red'],
    ['accentColor', '#abc'],
    ['backgroundColor', 'rgba(0,0,0,.5)'],
    ['borderColor', '#1234567'],
    ['fontFamily', 'COMIC'],
    ['boxShadow', 'x'],
  ])('rejects bad values %s = %s', (key, value) => {
    expect(dtoErrors(withWidget({ [key]: value })).length).toBeGreaterThan(0);
  });

  it('rejects the gallery and other kinds', () => {
    expect(() =>
      validateTemplateConfig(
        toDto(withWidget({ textColor: '#112233' }, { widgetKey: 'gallery' })),
      ),
    ).toThrow(
      'Element w1 can use widgetStyle only as a widget other than gallery',
    );
    expect(() =>
      validateTemplateConfig(
        toDto(withWidget({ textColor: '#112233' }, { kind: 'text' })),
      ),
    ).toThrow(
      'Element w1 can use widgetStyle only as a widget other than gallery',
    );
  });

  it('rejects revision 1', () => {
    expect(() =>
      validateTemplateConfig(
        toDto(withWidget({ textColor: '#112233' }, { revision: 1 })),
      ),
    ).toThrow('Element w1 can use widgetStyle only on revision 2');
    const noRevision = withWidget({ textColor: '#112233' });
    delete noRevision.renderRevision;
    expect(() => validateTemplateConfig(toDto(noRevision))).toThrow(
      'Element w1 can use widgetStyle only on revision 2',
    );
  });

  it.each([[null], [[]]])('rejects a non-object %j', (value) => {
    expect(() => validateTemplateConfig(toDto(withWidget(value)))).toThrow(
      'Element w1 has an invalid widgetStyle',
    );
  });

  it('legacy canvas elements reject it', () => {
    const cfg = blocksConfig({ layoutMode: 'legacy', blocks: undefined });
    cfg.canvasElements = [
      el('c1', {
        x: 50,
        y: 50,
        width: 80,
        kind: 'widget',
        widgetKey: 'rsvp',
        widgetStyle: { textColor: '#112233' },
      }),
    ];
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(
      'Canvas element c1 cannot use widgetStyle',
    );
  });

  it('config without widgetStyle validates exactly as before', () => {
    accepted(blocksConfig());
  });
});

/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call */
describe('menu navigasi dan musik (Fase D3)', () => {
  const toggle = (id: string, extra: Record<string, unknown> = {}) =>
    el(id, {
      kind: 'musicToggle',
      label: 'Musik',
      width: 48,
      text: undefined,
      ...extra,
    });
  const nav = (id: string, extra: Record<string, unknown> = {}) =>
    el(id, {
      kind: 'navMenu',
      label: 'Menu',
      width: 390,
      text: undefined,
      navItems: [{ blockId: 'blk_ev', label: 'Acara' }],
      ...extra,
    });
  const withEls = (
    els: unknown[],
    extra: Record<string, unknown> = { renderRevision: 2 },
    blockIndex = 1,
  ) => {
    const cfg = blocksConfig(extra);
    cfg.blocks[blockIndex].elements = els;
    return cfg;
  };
  const accepted = (cfg: unknown) => {
    expect(dtoErrors(cfg)).toEqual([]);
    expect(() => validateTemplateConfig(toDto(cfg))).not.toThrow();
  };
  const rejectedByValidator = (cfg: unknown, message: string | RegExp) => {
    expect(() => validateTemplateConfig(toDto(cfg))).toThrow(message);
  };
  const withPopup = (els: unknown[]) => {
    const cfg = blocksConfig({ renderRevision: 2 });
    cfg.blocks.push({
      id: 'pop_1',
      kind: 'popup',
      label: 'Popup',
      height: { mode: 'auto' },
      elements: els,
    });
    return cfg;
  };
  const allIcons = [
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
  ];

  describe('musicToggle', () => {
    it.each([
      ['inline', 'circle'],
      ['topLeft', 'square'],
      ['topRight', 'none'],
      ['bottomLeft', 'circle'],
      ['bottomRight', 'square'],
    ])('accepts dock %s with shape %s', (musicDock, musicShape) => {
      accepted(withEls([toggle('m1', { musicDock, musicShape })]));
    });

    it('accepts a full toggle with width 24 and 96 and a translucent background', () => {
      const full = {
        musicDock: 'bottomRight',
        musicShape: 'circle',
        musicIconColor: '#112233',
        musicBgColor: '#11223380',
      };
      accepted(withEls([toggle('m1', { ...full, width: 24 })]));
      accepted(withEls([toggle('m1', { ...full, width: 96 })]));
    });

    it('accepts a bare toggle', () => {
      accepted(withEls([toggle('m1')]));
    });

    it.each([
      ['musicIconColor', '#11223380'],
      ['musicIconColor', 'red'],
      ['musicBgColor', 'red'],
      ['musicBgColor', '#12345'],
      ['musicDock', 'center'],
      ['musicShape', 'star'],
    ])('DTO rejects %s = %s', (key, value) => {
      expect(
        dtoErrors(withEls([toggle('m1', { [key]: value })])).length,
      ).toBeGreaterThan(0);
    });

    it.each([23, 97])('validator rejects width %s', (width) => {
      rejectedByValidator(
        withEls([toggle('m1', { width })]),
        'Element m1 width must be between 24 and 96 px',
      );
    });

    it('accepts up to 3 toggles in total and rejects a fourth', () => {
      accepted(withEls([toggle('m1'), toggle('m2'), toggle('m3')]));
      const cfg = withEls([toggle('m1'), toggle('m2')]);
      cfg.blocks[0].elements.push(toggle('m3'), toggle('m4'));
      rejectedByValidator(cfg, 'Maximum 3 music toggles allowed');
    });

    it('rejects a toggle inside a popup', () => {
      rejectedByValidator(
        withPopup([toggle('m1')]),
        'Element m1 cannot be inside a popup block',
      );
    });

    it('rejects interaction on a toggle', () => {
      rejectedByValidator(
        withEls([
          toggle('m1', {
            interaction: { action: 'music', musicMode: 'toggle' },
          }),
        ]),
        'Element m1 is a musicToggle and cannot use interaction',
      );
    });
  });

  describe('navMenu', () => {
    it('accepts a full nav with 8 items and every icon', () => {
      const navItems = allIcons.slice(0, 8).map((icon, i) => ({
        blockId: `blk_${i}`,
        label: `Item ${i}`,
        icon,
      }));
      accepted(
        withEls([
          nav('n1', {
            navItems,
            navDock: 'top',
            navLayout: 'row',
            navTextColor: '#112233',
            navActiveColor: '#AABBCC',
            navBgColor: '#11223380',
            navFontFamily: 'LORA',
            navFontSize: 18,
          }),
        ]),
      );
      for (const icon of allIcons) {
        accepted(
          withEls([
            nav('n1', { navItems: [{ blockId: 'blk_ev', label: 'A', icon }] }),
          ]),
        );
      }
    });

    it('accepts empty items, absent items and a blockId no block has', () => {
      accepted(withEls([nav('n1', { navItems: [] })]));
      accepted(withEls([nav('n1', { navItems: undefined })]));
      accepted(
        withEls([
          nav('n1', { navItems: [{ blockId: 'gone_1', label: 'Hilang' }] }),
        ]),
      );
    });

    const item = (extra: Record<string, unknown>) => ({
      blockId: 'blk_ev',
      label: 'Acara',
      ...extra,
    });
    it.each([
      ['9 items', { navItems: Array.from({ length: 9 }, () => item({})) }],
      ['empty label', { navItems: [item({ label: '' })] }],
      ['blank label', { navItems: [item({ label: '   ' })] }],
      ['25 char label', { navItems: [item({ label: 'x'.repeat(25) })] }],
      ['blockId with space', { navItems: [item({ blockId: 'a b' })] }],
      ['65 char blockId', { navItems: [item({ blockId: 'a'.repeat(65) })] }],
      ['empty blockId', { navItems: [item({ blockId: '' })] }],
      ['unknown icon', { navItems: [item({ icon: 'star' })] }],
      ['font size 9', { navFontSize: 9 }],
      ['font size 19', { navFontSize: 19 }],
      ['bad bg colour', { navBgColor: 'red' }],
      ['alpha text colour', { navTextColor: '#11223380' }],
      ['alpha active colour', { navActiveColor: '#11223380' }],
      ['unknown font', { navFontFamily: 'COMIC' }],
      ['bad dock', { navDock: 'left' }],
      ['bad layout', { navLayout: 'grid' }],
    ])('DTO rejects %s', (_name, extra) => {
      expect(dtoErrors(withEls([nav('n1', extra)])).length).toBeGreaterThan(0);
    });

    it('rejects a second nav, even in another block', () => {
      const cfg = withEls([nav('n1')]);
      cfg.blocks.push({
        id: 'blk_more',
        kind: 'custom',
        label: 'Lain',
        height: { mode: 'auto' },
        elements: [nav('n2')],
      });
      rejectedByValidator(cfg, 'Only one navMenu is allowed');
    });

    it('rejects nav in a popup and in the cover', () => {
      rejectedByValidator(
        withPopup([nav('n1')]),
        'Element n1 cannot be inside a popup block',
      );
      rejectedByValidator(
        withEls([nav('n1')], { renderRevision: 2 }, 0),
        'Element n1 cannot be inside the cover',
      );
    });

    it('rejects interaction on a nav', () => {
      rejectedByValidator(
        withEls([nav('n1', { interaction: { action: 'openInvitation' } })]),
        'Element n1 is a navMenu and cannot use interaction',
      );
    });

    it('rejects a present item that is malformed (validator, without the DTO)', () => {
      const cfg = withEls([
        nav('n1', { navItems: [{ blockId: 'a b', label: 'x' }] }),
      ]);
      rejectedByValidator(cfg, 'Element n1 has an invalid navItems entry');
    });
  });

  describe('music action', () => {
    const withAction = (interaction: Record<string, unknown>, extra = {}) =>
      withEls([el('b1', { kind: 'button', interaction })], {
        renderRevision: 2,
        ...extra,
      });

    it.each(['play', 'pause', 'toggle'])(
      'accepts musicMode %s',
      (musicMode) => {
        accepted(withAction({ action: 'music', musicMode }));
      },
    );

    it('DTO rejects an unknown musicMode', () => {
      expect(
        dtoErrors(withAction({ action: 'music', musicMode: 'stop' })).length,
      ).toBeGreaterThan(0);
    });

    it('rejects the action without musicMode', () => {
      rejectedByValidator(
        withAction({ action: 'music' }),
        'Element b1 interaction music needs a musicMode',
      );
    });

    it('rejects the action on revision 1', () => {
      rejectedByValidator(
        withAction(
          { action: 'music', musicMode: 'toggle' },
          { renderRevision: 1 },
        ),
        'Element b1 can use the music action only on revision 2',
      );
    });
  });

  describe('template music option', () => {
    it('accepts autoplayOnOpen on revision 2', () => {
      accepted(
        blocksConfig({ renderRevision: 2, music: { autoplayOnOpen: true } }),
      );
      accepted(blocksConfig({ renderRevision: 2, music: {} }));
    });

    it('DTO rejects a non-boolean autoplayOnOpen', () => {
      expect(
        dtoErrors(
          blocksConfig({ renderRevision: 2, music: { autoplayOnOpen: 'yes' } }),
        ).length,
      ).toBeGreaterThan(0);
    });

    it('rejects music on revision 1, without a revision and in legacy', () => {
      rejectedByValidator(
        blocksConfig({ renderRevision: 1, music: { autoplayOnOpen: true } }),
        'music can be used only on revision 2',
      );
      rejectedByValidator(
        blocksConfig({ music: { autoplayOnOpen: true } }),
        'music can be used only on revision 2',
      );
      rejectedByValidator(
        blocksConfig({
          layoutMode: 'legacy',
          blocks: undefined,
          music: { autoplayOnOpen: true },
        }),
        'music can be used only on revision 2',
      );
    });
  });

  describe('revision 1 and legacy', () => {
    it.each(['musicToggle', 'navMenu'])(
      'rejects %s on revision 1 blocks',
      (kind) => {
        const make = kind === 'musicToggle' ? toggle : nav;
        rejectedByValidator(
          withEls([make('x1')], { renderRevision: 1 }),
          `Element x1 can use ${kind} only on revision 2`,
        );
        rejectedByValidator(
          withEls([make('x1')], {}),
          `Element x1 can use ${kind} only on revision 2`,
        );
      },
    );

    it.each(['musicToggle', 'navMenu'])(
      'rejects %s in legacy canvasElements',
      (kind) => {
        const cfg = blocksConfig({ layoutMode: 'legacy', blocks: undefined });
        cfg.canvasElements = [
          el('c1', { kind, x: 50, y: 50, width: 80, text: undefined }),
        ];
        rejectedByValidator(cfg, `Canvas element c1 cannot be a ${kind}`);
      },
    );
  });

  it('config without any D3 field validates exactly as before', () => {
    accepted(blocksConfig({ renderRevision: 2 }));
    accepted(blocksConfig());
  });
});
