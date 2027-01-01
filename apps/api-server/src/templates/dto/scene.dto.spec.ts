import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { validateTemplateConfig } from '../utils/config-validator';
import { TemplateConfigDto } from './template-config.dto';

const SCENE = {
  screens: 8,
  horizonPct: 61.2,
  tilt: 40,
  holds: [
    { from: 14, to: 22 },
    { from: 46, to: 58 },
  ],
};

const element = (extra: Record<string, unknown> = {}) => ({
  id: 'el_1',
  kind: 'photoFrame',
  label: 'Istana',
  scope: 'page',
  positionMode: 'free',
  x: 20,
  y: 40,
  width: 200,
  zIndex: 1,
  opacity: 1,
  ...extra,
});

const sceneBlock = (extra: Record<string, unknown> = {}) => ({
  id: 'blk_scene',
  kind: 'custom',
  label: 'Panggung',
  height: { mode: 'screen' },
  scene: SCENE,
  elements: [element({ scene: { at: 0, passAt: 63.5 } })],
  ...extra,
});

const config = (
  blocks: Array<Record<string, unknown>>,
  extra: Record<string, unknown> = {},
) => ({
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
  renderRevision: 2,
  blocks: [
    {
      id: 'blk_cover',
      kind: 'cover',
      label: 'Sampul',
      height: { mode: 'screen' },
      elements: [],
    },
    ...blocks,
  ],
  ...extra,
});

/** True when the whole config passes the DTO and the business rules, as on save and import. */
function accepted(raw: Record<string, unknown>): boolean {
  const dto = plainToInstance(TemplateConfigDto, raw);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length > 0) return false;
  try {
    validateTemplateConfig(dto);
    return true;
  } catch {
    return false;
  }
}

describe('Panggung 3D config', () => {
  it('accepts a scene with depth, timing, doors and stops', () => {
    expect(
      accepted(
        config([
          sceneBlock({
            elements: [
              element({ scene: { at: 0, passAt: 63.5 } }),
              element({
                id: 'el_2',
                scene: {
                  at: 46,
                  passAt: 63.5,
                  from: 40,
                  to: 64,
                  open: { side: 'left', from: 46, to: 54 },
                },
              }),
              element({ id: 'el_3', kind: 'text', text: 'Halo' }),
            ],
          }),
        ]),
      ),
    ).toBe(true);
  });

  it('keeps every scene field after the whitelist', () => {
    const scene = {
      at: 46,
      passAt: 63.5,
      from: 40,
      to: 64,
      open: { side: 'up', from: 46, to: 54 },
    };
    const dto = plainToInstance(
      TemplateConfigDto,
      config([sceneBlock({ elements: [element({ scene })] })]),
    );
    expect(validateSync(dto, { whitelist: true })).toEqual([]);
    const block = dto.blocks?.[1];
    expect(block?.scene).toMatchObject(SCENE);
    expect(block?.elements[0]?.scene).toMatchObject(scene);
  });

  it('accepts the standUp enter effect', () => {
    expect(
      accepted(
        config([
          sceneBlock({ elements: [element({ enterEffect: 'standUp' })] }),
        ]),
      ),
    ).toBe(true);
  });

  it.each([
    ['too short', { ...SCENE, screens: 1 }],
    ['too long', { ...SCENE, screens: 13 }],
    ['part of a screen', { ...SCENE, screens: 2.5 }],
    ['horizon out of range', { ...SCENE, horizonPct: 90 }],
    ['tilt out of range', { ...SCENE, tilt: 101 }],
    ['stop backwards', { ...SCENE, holds: [{ from: 30, to: 20 }] }],
    [
      'stops overlap',
      {
        ...SCENE,
        holds: [
          { from: 10, to: 30 },
          { from: 20, to: 40 },
        ],
      },
    ],
    [
      'too many stops',
      {
        ...SCENE,
        holds: Array.from({ length: 7 }, (_, i) => ({
          from: i * 10,
          to: i * 10 + 5,
        })),
      },
    ],
    ['missing numbers', { screens: 5 }],
    ['unknown field', { ...SCENE, speed: 2 }],
    ['null', null],
  ])('refuses a block scene: %s', (_name, scene) => {
    expect(accepted(config([sceneBlock({ scene })]))).toBe(false);
  });

  it.each([
    ['at below 0', { at: -1 }],
    ['at above 100', { at: 101 }],
    ['passed before it is shown', { at: 20, passAt: 20 }],
    ['passed too far away', { at: 20, passAt: 1001 }],
    ['camera stands still all the way', { at: 47, passAt: 50 }],
    ['gone before it appears', { at: 1, from: 30, to: 20 }],
    ['gone at once', { at: 1, to: 0 }],
    ['door backwards', { at: 1, open: { side: 'left', from: 20, to: 10 } }],
    ['unknown door side', { at: 1, open: { side: 'down', from: 1, to: 10 } }],
    ['unknown field', { at: 1, depth: 5 }],
    ['null', null],
  ])('refuses an element scene: %s', (_name, scene) => {
    expect(
      accepted(config([sceneBlock({ elements: [element({ scene })] })])),
    ).toBe(false);
  });

  it('refuses a scene where it cannot run', () => {
    expect(accepted(config([sceneBlock({ kind: 'popup' })]))).toBe(false);
    expect(accepted(config([sceneBlock({ height: { mode: 'auto' } })]))).toBe(
      false,
    );
    expect(accepted(config([sceneBlock()], { renderRevision: 1 }))).toBe(false);
    expect(
      accepted(
        config(
          ['a', 'b', 'c', 'd'].map((id) => sceneBlock({ id, elements: [] })),
        ),
      ),
    ).toBe(false);
    const cover = config([]);
    cover.blocks[0].scene = SCENE;
    expect(accepted(cover)).toBe(false);
  });

  it('refuses element depth without a scene, in the flow, or on a docked menu', () => {
    const scene = { at: 0, passAt: 40 };
    expect(
      accepted(
        config([
          sceneBlock({ scene: undefined, elements: [element({ scene })] }),
        ]),
      ),
    ).toBe(false);
    expect(
      accepted(
        config([
          sceneBlock({ elements: [element({ positionMode: 'flow', scene })] }),
        ]),
      ),
    ).toBe(false);
    const music = (extra: Record<string, unknown>) =>
      accepted(
        config([
          sceneBlock({
            elements: [
              element({
                kind: 'musicToggle',
                width: 48,
                musicDock: 'bottomRight',
                ...extra,
              }),
            ],
          }),
        ]),
      );
    expect(music({})).toBe(true);
    expect(music({ musicDock: 'inline', scene })).toBe(true);
    expect(music({ scene })).toBe(false);
  });

  it('refuses scene on a legacy canvas element', () => {
    const raw = config([], {
      layoutMode: undefined,
      renderRevision: undefined,
      blocks: undefined,
      canvasElements: [element({ scene: { at: 0, passAt: 40 } })],
    });
    expect(accepted(raw)).toBe(false);
  });
});
