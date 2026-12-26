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
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let GenericTheme: typeof import('../themes/generic').default;
before(async () => {
  GenericTheme = (await import('../themes/generic')).default;
});

const EMPTY = 'Belum diisi';
const full = {
  partnerOneName: 'Raka',
  partnerTwoName: 'Sinta',
  partnerOneFullName: 'Raka Pratama, S.T.',
  partnerTwoFullName: 'Sinta Dewi, S.Psi.',
  partnerOneFamily: 'Putra dari Bapak A\nIbu B',
  partnerTwoFamily: 'Putri dari Bapak C',
  statement: 'Kutipan kasih',
  prayer: 'Doa restu',
  prayerSource: 'QS. Ar-Rum: 21',
  timeZone: 'Asia/Jakarta',
  ceremonies: [
    { title: 'Akad', startDateTime: '2026-10-18T08:00', endDateTime: '2026-10-18T10:00', venue: 'Masjid Agung', address: 'Jl. Merdeka 1', mapsUrl: 'https://maps.app.goo.gl/abc' },
    { title: 'Resepsi', startDateTime: '2026-10-18T11:00', venue: 'Gedung Serbaguna', address: 'Jl. Sudirman 2', mapsUrl: 'javascript:alert(1)' },
  ],
  story: [{ year: '2020', title: 'Bertemu', description: 'Di kampus <b>biru</b>.' }],
  giftAccounts: [{ bankName: 'BCA', accountNumber: '123', accountHolder: 'Raka' }],
};
const couple = { partnerOneName: 'Raka', partnerTwoName: 'Sinta' };

const el = (id: string, extra: Record<string, unknown>) => ({
  id, label: id, kind: 'text', scope: 'page', positionMode: 'flow', x: 0, y: 0, width: 300, zIndex: 1, opacity: 1, ...extra,
});
const bound = (bindingKey: string, extra: Record<string, unknown> = {}) => el(`t-${bindingKey}`, { bindingKey, ...extra });
const widget = (widgetKey: string, extra: Record<string, unknown> = {}) => el(`w-${widgetKey}`, { kind: 'widget', widgetKey, ...extra });
const block = (id: string, elements: unknown[], extra: Record<string, unknown> = {}) => ({
  id, kind: 'custom', label: id, height: { mode: 'auto' }, elements, ...extra,
});

function page(blocks: unknown[], content: Record<string, unknown>, opts: { event?: object; media?: unknown[]; props?: object } = {}) {
  return renderToStaticMarkup(
    React.createElement(GenericTheme, {
      data: {
        event: {
          title: 'Raka & Sinta', description: null, eventDate: '2026-10-18T01:00:00Z', locationDetails: null, slug: 'raka', content, ...opts.event,
        },
        template: {
          themeCode: 'GENERIC',
          config: {
            version: 1,
            layoutMode: 'blocks',
            renderRevision: 2,
            theme: { primaryColor: '#7a1f3d', secondaryColor: '#555555', backgroundColor: '#fff8f0', textColor: '#222222' },
            blocks: [block('cover', [], { kind: 'cover', height: { mode: 'screen' } }), ...blocks],
          },
          assets: [],
        },
        media: opts.media ?? [],
      },
      ...opts.props,
    } as any),
  );
}
const studio = { isPreview: true, realData: true, previewFocus: 'page', onSelectLayer: () => undefined };
const EMPTY_WIDGETS = ['map', 'gift', 'story', 'schedule'];

describe('couple data on the page (Fase F4)', () => {
  it('shows every new text', () => {
    const texts: Record<string, string> = {
      partnerOneFullName: 'Raka Pratama, S.T.',
      partnerTwoFullName: 'Sinta Dewi, S.Psi.',
      partnerOneFamily: 'Putra dari Bapak A\nIbu B',
      partnerTwoFamily: 'Putri dari Bapak C',
      statement: 'Kutipan kasih',
      prayer: 'Doa restu',
      prayerSource: 'QS. Ar-Rum: 21',
      secondEventName: 'Resepsi',
      secondEventTime: '11:00 WIB',
      secondEventVenue: 'Gedung Serbaguna',
      secondEventAddress: 'Jl. Sudirman 2',
    };
    const html = page([block('b', Object.keys(texts).map((k) => bound(k)))], full);
    for (const text of Object.values(texts)) assert.ok(html.includes(`>${text}</div>`), text);
    assert.match(html, /white-space:pre-line[^>]*>Putra dari/);
  });

  it('shows the story and escapes what the couple typed', () => {
    const html = page([block('b', [widget('story')])], full);
    assert.match(html, /Cerita Kami/);
    assert.match(html, />2020</);
    assert.match(html, />Bertemu</);
    assert.match(html, /Di kampus &lt;b&gt;biru&lt;\/b&gt;\./);
  });

  it('shows every ceremony with a safe map link only', () => {
    const html = page([block('b', [widget('schedule')])], full);
    assert.match(html, /Susunan Acara/);
    assert.match(html, />Akad</);
    assert.match(html, />Minggu, 18 Oktober 2026</);
    assert.match(html, />08:00 – 10:00 WIB</);
    assert.match(html, />Resepsi</);
    assert.match(html, />Gedung Serbaguna</);
    assert.equal((html.match(/<a /g) ?? []).length, 1);
    assert.match(html, /<a [^>]*href="https:\/\/maps\.app\.goo\.gl\/abc"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
    assert.doesNotMatch(html, /javascript:/);
  });

  it('both new widgets take the widget style', () => {
    const widgetStyle = { textColor: '#112233', accentColor: '#C9A84C', borderColor: '#445566' };
    const html = page([block('b', [widget('story', { widgetStyle }), widget('schedule', { widgetStyle })])], full);
    assert.equal((html.match(/class="gt-ws /g) ?? []).length, 2);
    assert.match(html, /<h2 class="gt-section-title [^"]*" style="color:#C9A84C">Cerita Kami/);
    assert.match(html, /border-color:#445566/);
  });
});

describe('empty couple data (Fase F4)', () => {
  const texts = ['partnerOneFullName', 'secondEventName', 'eventTime', 'locationName'];
  const blocks = () => [block('b', [el('judul', { bindingKey: 'none', text: 'Judul' }), ...texts.map((k) => bound(k)), ...EMPTY_WIDGETS.map((k) => widget(k))])];

  it('a guest sees none of the empty elements', () => {
    const html = page(blocks(), couple);
    assert.match(html, /data-element-id="judul"/);
    for (const k of texts) assert.doesNotMatch(html, new RegExp(`data-element-id="t-${k}"`));
    for (const k of EMPTY_WIDGETS) assert.doesNotMatch(html, new RegExp(`data-element-id="w-${k}"`));
    assert.doesNotMatch(html, new RegExp(EMPTY));
  });

  it('the studio shows "Belum diisi" in each of them, so they can be selected', () => {
    const html = page(blocks(), couple, { props: studio });
    for (const k of texts) assert.match(html, new RegExp(`data-element-id="t-${k}"`));
    for (const k of EMPTY_WIDGETS) assert.match(html, new RegExp(`data-element-id="w-${k}"`));
    assert.equal((html.match(new RegExp(EMPTY, 'g')) ?? []).length, texts.length + EMPTY_WIDGETS.length);
  });

  it('Coba looks like the invitation', () => {
    assert.doesNotMatch(page(blocks(), couple, { props: { ...studio, interactionsLive: true } }), new RegExp(EMPTY));
  });

  it('fallback text still shows, spaces do not count', () => {
    const html = page([block('b', [bound('partnerOneFullName', { fallbackText: 'Menyusul' }), bound('prayer', { fallbackText: '  ' })])], couple);
    assert.match(html, />Menyusul</);
    assert.doesNotMatch(html, /data-element-id="t-prayer"/);
  });

  it('text the author typed is never treated as data', () => {
    assert.match(page([block('b', [el('kosong', { bindingKey: 'none', text: '' })])], couple), /data-element-id="kosong"/);
  });

  it('a block with only empty data takes no room, but stays a menu target', () => {
    const html = page(
      [
        block('hampa', [widget('story'), bound('prayer')]),
        block('hiasan', [widget('story2' as string, { widgetKey: 'schedule' }), el('g', { kind: 'divider' })]),
        block('polos', []),
      ],
      couple,
    );
    assert.match(html, /id="blk-hampa"[^>]*min-height:0/);
    assert.doesNotMatch(html, /id="blk-hiasan"[^>]*min-height:0/);
    assert.doesNotMatch(html, /id="blk-polos"[^>]*min-height:0/);
    assert.doesNotMatch(page([block('hampa', [widget('story')])], couple, { props: studio }), /id="blk-hampa"[^>]*min-height:0/);
    assert.doesNotMatch(page([block('hampa', [widget('story')], { height: { mode: 'screen' } })], couple), /id="blk-hampa"[^>]*min-height:0/);
  });

  it('malformed content does not break the page', () => {
    const html = page([block('b', [widget('story'), widget('schedule'), bound('secondEventTime')])], { ...couple, story: 'x', ceremonies: [null, 4] });
    assert.match(html, /id="blk-b"/);
    assert.doesNotMatch(html, /Cerita Kami|Susunan Acara/);
  });

  it('QRIS alone never shows a sample bank account', () => {
    const html = page([block('b', [widget('gift')])], couple, { media: [{ type: 'PHOTO', slot: 'qris', order: 0, src: '/media/qris.png' }] });
    assert.match(html, /Amplop Digital/);
    assert.doesNotMatch(html, /1234567890|Bank Central Asia|Nama Pasangan/);
  });

  it('map links are not links while editing', () => {
    const editing = page([block('b', [widget('schedule')])], full, { props: studio });
    assert.match(editing, /Buka peta/);
    assert.doesNotMatch(editing, /<a /);
  });
});

describe('event-lists.css', () => {
  it('long words wrap inside the card', () => {
    assert.match(readFileSync(path.join(__dirname, 'event-lists.css'), 'utf8'), /overflow-wrap: anywhere/);
  });
  it('the dark theme colours the new cards like the others', () => {
    const css = readFileSync(path.join(__dirname, '../themes/generic-theme.css'), 'utf8');
    assert.match(css, /\.gt-theme--midnight \.gt-gift__card, \.gt-theme--midnight \.gt-list__card \{/);
  });
  it('the widget style reaches the new cards', () => {
    const css = readFileSync(path.join(__dirname, 'widget-style.css'), 'utf8');
    for (const field of ['gt-ws--bg', 'gt-ws--border-width', 'gt-ws--border-color', 'gt-ws--radius']) {
      assert.match(css, new RegExp(`\\.gt-ws\\.${field} \\.gt-list__card`), field);
    }
  });
});
