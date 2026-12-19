import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { TemplateConfigDto } from './template-config.dto';

const baseBlocksConfig = (elExtra: Record<string, unknown> = {}) => ({
  version: 1,
  theme: {
    primaryColor: '#111827',
    secondaryColor: '#4b5563',
    backgroundColor: '#f9fafb',
    textColor: '#111827',
  },
  typography: { headingFont: 'INTER', bodyFont: 'INTER' },
  sections: [{ id: 'eventDetails', enabled: true, order: 1, variant: 'default' }],
  layoutMode: 'blocks',
  blocks: [
    {
      id: 'blk_cover',
      kind: 'cover',
      label: 'Sampul',
      height: { mode: 'screen' },
      elements: [
        {
          id: 'el_1',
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
          ...elExtra,
        },
      ],
    },
    {
      id: 'blk_ev',
      kind: 'eventDetails',
      label: 'Detail',
      height: { mode: 'auto' },
      elements: [],
    },
  ],
});

const baseAnimatedLayersConfig = (layerExtra: Record<string, unknown> = {}) => ({
  version: 1,
  theme: {
    primaryColor: '#111827',
    secondaryColor: '#4b5563',
    backgroundColor: '#f9fafb',
    textColor: '#111827',
  },
  typography: { headingFont: 'INTER', bodyFont: 'INTER' },
  sections: [{ id: 'eventDetails', enabled: true, order: 1, variant: 'default' }],
  animatedLayers: [
    {
      id: 'orn_1',
      assetOrder: 0,
      label: 'Bunga',
      scope: 'cover',
      x: 10,
      y: 20,
      width: 30,
      zIndex: 2,
      opacity: 1,
      animation: 'none',
      durationSec: 6,
      ...layerExtra,
    },
  ],
});

const dtoErrors = (raw: unknown) =>
  validateSync(plainToInstance(TemplateConfigDto, raw) as object, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

describe('enterDurationSec & enterDistancePx DTO validation', () => {
  describe('blocks[].elements[] (CanvasElementDto)', () => {
    it('accepts omitted fields and boundary values', () => {
      expect(dtoErrors(baseBlocksConfig())).toHaveLength(0);
      expect(
        dtoErrors(baseBlocksConfig({ enterDurationSec: 0.2, enterDistancePx: 0 })),
      ).toHaveLength(0);
      expect(
        dtoErrors(baseBlocksConfig({ enterDurationSec: 0.8, enterDistancePx: 24 })),
      ).toHaveLength(0);
      expect(
        dtoErrors(baseBlocksConfig({ enterDurationSec: 3, enterDistancePx: 120 })),
      ).toHaveLength(0);
    });

    it('rejects enterDurationSec outside 0.2..3', () => {
      expect(dtoErrors(baseBlocksConfig({ enterDurationSec: 0.1 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseBlocksConfig({ enterDurationSec: 0 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseBlocksConfig({ enterDurationSec: -1 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseBlocksConfig({ enterDurationSec: 3.1 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseBlocksConfig({ enterDurationSec: 5 })).length).toBeGreaterThan(0);
    });

    it('rejects enterDistancePx outside 0..120', () => {
      expect(dtoErrors(baseBlocksConfig({ enterDistancePx: -1 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseBlocksConfig({ enterDistancePx: 121 })).length).toBeGreaterThan(0);
    });
  });

  describe('animatedLayers[] (AnimatedLayerConfigDto)', () => {
    it('accepts omitted fields and boundary values', () => {
      expect(dtoErrors(baseAnimatedLayersConfig())).toHaveLength(0);
      expect(
        dtoErrors(baseAnimatedLayersConfig({ enterDurationSec: 0.2, enterDistancePx: 0 })),
      ).toHaveLength(0);
      expect(
        dtoErrors(baseAnimatedLayersConfig({ enterDurationSec: 0.8, enterDistancePx: 24 })),
      ).toHaveLength(0);
      expect(
        dtoErrors(baseAnimatedLayersConfig({ enterDurationSec: 3, enterDistancePx: 120 })),
      ).toHaveLength(0);
    });

    it('rejects enterDurationSec outside 0.2..3', () => {
      expect(dtoErrors(baseAnimatedLayersConfig({ enterDurationSec: 0.1 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseAnimatedLayersConfig({ enterDurationSec: 0 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseAnimatedLayersConfig({ enterDurationSec: -1 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseAnimatedLayersConfig({ enterDurationSec: 3.1 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseAnimatedLayersConfig({ enterDurationSec: 5 })).length).toBeGreaterThan(0);
    });

    it('rejects enterDistancePx outside 0..120', () => {
      expect(dtoErrors(baseAnimatedLayersConfig({ enterDistancePx: -1 })).length).toBeGreaterThan(0);
      expect(dtoErrors(baseAnimatedLayersConfig({ enterDistancePx: 121 })).length).toBeGreaterThan(0);
    });
  });
});
