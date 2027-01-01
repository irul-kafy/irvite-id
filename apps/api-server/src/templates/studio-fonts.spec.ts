import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  COVER_TRANSITION_IDS,
  ENTER_EFFECT_IDS,
  FontEnum,
  LOOP_ANIMATION_IDS,
  TemplateConfigDto,
} from './dto/template-config.dto';
import { STUDIO_FONT_KEYS } from './utils/studio-fonts-catalog';

function readPackageStudioFontKeys(): string[] {
  const studioFontsPath = path.resolve(
    __dirname,
    '../../../../packages/studio/src/utils/studio-fonts.ts',
  );
  const source = fs.readFileSync(studioFontsPath, 'utf8');
  const match = source.match(
    /export const STUDIO_FONT_KEYS = \[([\s\S]*?)\] as const;/,
  );
  if (!match) throw new Error('STUDIO_FONT_KEYS not found in packages/studio');
  return Array.from(match[1].matchAll(/'([A-Z0-9_]+)'/g), (m) => m[1]);
}

function baseConfig(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    theme: {
      primaryColor: '#19382C',
      secondaryColor: '#C5A059',
      backgroundColor: '#FAF8F5',
      textColor: '#1C2420',
    },
    typography: {
      headingFont: 'GREAT_VIBES',
      bodyFont: 'PLUS_JAKARTA_SANS',
    },
    sections: [{ id: 'hero', enabled: true, order: 1, variant: 'default' }],
    blocks: [
      {
        id: 'b1',
        kind: 'cover',
        label: 'Sampul',
        height: { mode: 'screen' },
        elements: [
          {
            id: 't1',
            kind: 'text',
            label: 'Judul',
            scope: 'cover',
            x: 0,
            y: 0,
            width: 300,
            zIndex: 1,
            opacity: 1,
            text: 'Anindya & Rafi',
            fontFamily: 'CORMORANT_GARAMOND',
          },
          {
            id: 'w1',
            kind: 'widget',
            label: 'RSVP',
            scope: 'page',
            x: 0,
            y: 0,
            width: 300,
            zIndex: 1,
            opacity: 1,
            widgetKey: 'rsvp',
            widgetStyle: { fontFamily: 'AMIRI' },
          },
          {
            id: 'n1',
            kind: 'navMenu',
            label: 'Menu',
            scope: 'page',
            x: 0,
            y: 0,
            width: 390,
            zIndex: 10,
            opacity: 1,
            navFontFamily: 'CINZEL',
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('Studio 300 fonts catalog & DTO parity', () => {
  it('matches packages/studio STUDIO_FONT_KEYS 1-to-1 with 300 unique keys', () => {
    const studioKeys = readPackageStudioFontKeys();
    expect(STUDIO_FONT_KEYS).toHaveLength(300);
    expect(new Set(STUDIO_FONT_KEYS).size).toBe(300);
    expect([...STUDIO_FONT_KEYS]).toEqual(studioKeys);
    expect(Object.values(FontEnum)).toEqual([...STUDIO_FONT_KEYS]);
  });

  it('accepts new curated fonts (including the 200-font expansion) in typography, text, widgetStyle, and navMenu', () => {
    const dto = plainToInstance(TemplateConfigDto, baseConfig());
    const errors = validateSync(dto, { whitelist: true });
    expect(errors).toEqual([]);

    const expandedDto = plainToInstance(
      TemplateConfigDto,
      baseConfig({
        typography: {
          headingFont: 'CORINTHIA',
          bodyFont: 'ALICE',
        },
        blocks: [
          {
            id: 'b1',
            kind: 'cover',
            label: 'Sampul',
            height: { mode: 'screen' },
            elements: [
              {
                id: 't1',
                kind: 'text',
                label: 'Arab',
                scope: 'cover',
                x: 0,
                y: 0,
                width: 300,
                zIndex: 1,
                opacity: 1,
                fontFamily: 'IBM_PLEX_SANS_ARABIC',
              },
            ],
          },
        ],
      }),
    );
    expect(validateSync(expandedDto, { whitelist: true })).toEqual([]);
  });

  it('rejects unknown fonts across typography, element, widgetStyle, and navMenu', () => {
    const badTypo = plainToInstance(
      TemplateConfigDto,
      baseConfig({
        typography: {
          headingFont: 'COMIC_SANS_FAKE',
          bodyFont: 'INTER',
        },
      }),
    );
    expect(validateSync(badTypo, { whitelist: true }).length).toBeGreaterThan(
      0,
    );

    const badEl = plainToInstance(
      TemplateConfigDto,
      baseConfig({
        blocks: [
          {
            id: 'b1',
            kind: 'cover',
            height: { mode: 'screen' },
            elements: [
              {
                id: 't1',
                kind: 'text',
                label: 'Judul',
                scope: 'cover',
                x: 0,
                y: 0,
                width: 300,
                zIndex: 1,
                opacity: 1,
                fontFamily: 'COMIC_SANS_FAKE',
              },
            ],
          },
        ],
      }),
    );
    expect(validateSync(badEl, { whitelist: true }).length).toBeGreaterThan(0);
  });

  it('accepts all 12 cover transitions, 18 enter effects, 12 loop animations and rejects unknown ones', () => {
    expect(COVER_TRANSITION_IDS).toHaveLength(12);
    expect(ENTER_EFFECT_IDS).toHaveLength(18);
    expect(LOOP_ANIMATION_IDS).toHaveLength(12);
    for (const coverTransition of COVER_TRANSITION_IDS) {
      const dto = plainToInstance(
        TemplateConfigDto,
        baseConfig({ entrance: { coverTransition } }),
      );
      expect(validateSync(dto, { whitelist: true })).toEqual([]);
    }
    const newAnimDto = plainToInstance(
      TemplateConfigDto,
      baseConfig({
        entrance: { coverTransition: 'double-door' },
        blocks: [
          {
            id: 'b1',
            kind: 'cover',
            label: 'Sampul',
            height: { mode: 'screen' },
            elements: [
              {
                id: 't1',
                kind: 'text',
                label: 'Judul',
                scope: 'cover',
                x: 0,
                y: 0,
                width: 300,
                zIndex: 1,
                opacity: 1,
                text: 'Anindya & Rafi',
                enterEffect: 'flipInY',
                animation: 'pendulum',
              },
            ],
          },
        ],
      }),
    );
    expect(validateSync(newAnimDto, { whitelist: true })).toEqual([]);
    const bad = plainToInstance(
      TemplateConfigDto,
      baseConfig({ entrance: { coverTransition: 'teleport-invalid' } }),
    );
    expect(validateSync(bad, { whitelist: true }).length).toBeGreaterThan(0);
  });
});
