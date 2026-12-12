/* eslint-disable @typescript-eslint/no-explicit-any */
// Node test runner: stub CSS imports and next/font (only usable inside Next).
require.extensions['.css'] = (module: any) => {
  module.exports = {};
};
const fontPath = require.resolve('next/font/google');
const fakeFont = (name: string) => () => ({ className: `font-${name}` });
require.cache[fontPath] = {
  id: fontPath,
  filename: fontPath,
  loaded: true,
  exports: {
    Inter: fakeFont('inter'),
    Playfair_Display: fakeFont('playfair'),
    Lora: fakeFont('lora'),
    Montserrat: fakeFont('montserrat'),
  },
} as any;

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let GenericTheme: typeof import('../themes/generic').default;

before(async () => {
  GenericTheme = (await import('../themes/generic')).default;
});

const FIXTURE_DIR = path.join(__dirname, '__fixtures__');

/** Countdown values depend on "now"; everything else is deterministic. */
function stabilize(html: string): string {
  return html.replace(/(gt-countdown__value">)\d+/g, '$1#');
}

function matchFixture(name: string, html: string) {
  const file = path.join(FIXTURE_DIR, `${name}.html`);
  const stable = stabilize(html);
  if (process.env.UPDATE_FIXTURES === '1' || !existsSync(file)) {
    writeFileSync(file, stable, 'utf8');
  }
  assert.equal(stable, readFileSync(file, 'utf8'));
}

const baseEvent = {
  title: 'Pernikahan Raka & Sinta',
  description: 'Deskripsi acara',
  eventDate: '2026-10-18T00:00:00Z',
  locationDetails: 'Gedung Serbaguna, Jakarta',
  slug: 'raka-sinta',
  content: {
    partnerOneName: 'Raka',
    partnerTwoName: 'Sinta',
    timeZone: 'Asia/Makassar',
    ceremonies: [
      { title: 'Akad', startDateTime: '2026-10-18T08:30', venue: 'Masjid Agung', address: 'Jl. Merdeka 1' },
    ],
    giftAccounts: [{ bankName: 'BCA', accountNumber: '123', accountName: 'Raka' }],
  },
};

const assets = [
  { slot: 'background', src: '/templates/bg.jpg', order: 0, mimeType: 'image/jpeg' },
  { slot: 'ornament', src: '/templates/orn0.png', order: 0, mimeType: 'image/png' },
  { slot: 'image', src: '/templates/img0.jpg', order: 0, mimeType: 'image/jpeg' },
];

const legacyConfig = {
  version: 1,
  theme: { primaryColor: '#7a1f3d', secondaryColor: '#555555', backgroundColor: '#fff8f0', textColor: '#222222' },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
  sections: [
    { id: 'hero', enabled: true, order: 1, variant: 'default' },
    { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
    { id: 'location', enabled: true, order: 3, variant: 'default' },
    { id: 'greeting', enabled: true, order: 4, variant: 'default' },
    { id: 'rsvp', enabled: true, order: 5, variant: 'default' },
    { id: 'gallery', enabled: true, order: 6, variant: 'default' },
    { id: 'guestQr', enabled: true, order: 7, variant: 'default' },
    { id: 'countdown', enabled: true, order: 8, variant: 'default' },
    { id: 'closing', enabled: true, order: 9, variant: 'default' },
  ],
};

const legacyCanvasConfig = {
  ...legacyConfig,
  canvasElements: [
    { id: 'c1', kind: 'text', label: 'Judul', scope: 'cover', x: 50, y: 30, width: 80, zIndex: 2, opacity: 1, bindingKey: 'coupleTitle' },
    { id: 'c2', kind: 'button', label: 'Buka', scope: 'cover', x: 50, y: 80, width: 50, zIndex: 3, opacity: 1, buttonAction: 'open-cover', text: 'Buka' },
    { id: 'p1', kind: 'photoFrame', label: 'Foto', scope: 'page', x: 50, y: 20, width: 60, zIndex: 1, opacity: 1 },
    { id: 'p2', kind: 'text', label: 'Intro', scope: 'page', x: 50, y: 60, width: 80, zIndex: 1, opacity: 1, bindingKey: 'introText' },
    { id: 'p3', kind: 'ornament', label: 'Orn', scope: 'page', x: 10, y: 10, width: 20, zIndex: 1, opacity: 1, assetOrder: 0 },
  ],
};

function render(props: Record<string, unknown>) {
  return renderToStaticMarkup(React.createElement(GenericTheme, props as any));
}

describe('GenericTheme legacy output is unchanged', () => {
  it('default config, public mode (cover shown)', () => {
    matchFixture(
      'legacy-default-public',
      render({ data: { event: baseEvent, template: { themeCode: 'GENERIC', config: null } } }),
    );
  });

  it('full legacy config, preview, personal guest', () => {
    matchFixture(
      'legacy-full-preview',
      render({
        data: {
          event: baseEvent,
          template: { themeCode: 'GENERIC', config: legacyConfig, assets },
          media: [],
          guest: { name: 'Budi', customGreeting: 'Halo', maxPax: 2 },
          invitation: { customMessage: 'Datang ya' },
          rsvp: { response: 'PENDING', pax: null, canRespond: true },
        },
        uniqueCode: 'abc123',
        isPreview: true,
        mode: 'PERSONAL',
      }),
    );
  });

  it('legacy canvas config, cover and page', () => {
    const data = {
      event: baseEvent,
      template: { themeCode: 'GENERIC', config: legacyCanvasConfig, assets },
      media: [],
    };
    matchFixture('legacy-canvas-cover', render({ data, isPreview: true, previewFocus: 'cover' }));
    matchFixture('legacy-canvas-page', render({ data, isPreview: true, previewFocus: 'page', selectedLayerId: 'p2' }));
  });
});
