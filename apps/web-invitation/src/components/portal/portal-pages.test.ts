import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDefaultMasterPricingConfig } from 'pricing';
import { ActivationView } from './activation-view';
import { activationChatUrl, packageTotal } from './activation';
import { AppearanceView } from './appearance-view';
import { ContentView } from './content-view';
import type { PortalEvent, PortalGroup } from './portal-api';
import { portalEvent, portalOrder } from './portal-fixture';
import { PortalContext } from './portal-context';
import { slugProblem } from './slug-form';

const groups: PortalGroup[] = [
  {
    key: 'mempelai',
    fields: [{ key: 'partnerOneName', label: 'Nama panggilan mempelai wanita', type: 'text', maxLength: 60 }],
    slots: [{ key: 'bride', label: 'Foto mempelai wanita', mediaType: 'PHOTO' }],
  },
  {
    key: 'acara',
    fields: [{ key: 'ceremonies', label: 'Rangkaian acara', type: 'repeater', maxItems: 1, fields: [{ key: 'title', label: 'Nama acara', type: 'text' }] }],
    slots: [],
  },
  { key: 'galeri', fields: [], slots: [{ key: 'gallery', label: 'Galeri foto', mediaType: 'PHOTO', multiple: true, maxItems: 6 }] },
];
const photo = (id: string, slot: string) => ({ id, slot, type: 'PHOTO' as const, order: 0, src: `/client/${id}` });

const draw = (view: React.ReactNode, over: Partial<PortalEvent>, drafts = {}) =>
  renderToStaticMarkup(
    createElement(
      PortalContext.Provider,
      {
        value: {
          event: portalEvent({ groups, ...over }),
          reload: async () => true,
          askToSignIn: () => {},
          previewVersion: 1,
          drafts,
          setDraft: () => {},
          tryThemeCode: null,
          setTryThemeCode: () => {},
          tryTemplateId: null,
          setTryTemplateId: () => {},
          previewOpen: false,
          setPreviewOpen: () => {},
          previewMode: 'hp',
          setPreviewMode: () => {},
          previewNote: null,
          setPreviewNote: () => {},
          previewWarn: false,
          setPreviewWarn: () => {},
        },
      },
      view,
    ),
  ).replace(/\u00a0/g, ' ');

describe('Isi data', () => {
  const content = (group: ComponentProps<typeof ContentView>['group'], over: Partial<PortalEvent> = {}, drafts = {}) =>
    draw(createElement(ContentView, { group }), over, drafts);

  it('shows the answers and photos of one part, with links to the others', () => {
    const html = content('mempelai', { media: [photo('m-1', 'bride')] });
    assert.match(html, /value="Rina"/);
    assert.match(html, /src="\/api-proxy\/client\/m-1"/);
    assert.match(html, /href="\/undangan-saya\/ev-1\/data\?bagian=acara"/);
    assert.match(html, />Simpan</);
    assert.doesNotMatch(html, /tamu/);
  });

  it('says on the button that guests see it once the invitation is live', () => {
    const html = content('mempelai', { isLive: true, isActivated: true });
    assert.match(html, /Simpan dan tampilkan ke tamu/);
  });

  it('keeps what was typed when the page is loaded again', () => {
    const html = content('mempelai', {}, { mempelai: { partnerOneName: 'Rina Ayu' } });
    assert.match(html, /value="Rina Ayu"/);
    assert.match(html, /Ada perubahan yang belum disimpan/);
  });

  it('renders the split sub-navigation with status indicators', () => {
    const html = content('mempelai');
    assert.match(html, /class="prt-duo/);
    assert.match(html, /class="prt-snav"/);
    assert.match(html, /Semua perubahan tersimpan/);
  });

  it('asks for the date itself only while there is no ceremony', () => {
    assert.match(content('acara'), /type="date"/);
    const planned = content('acara', { content: { ceremonies: [{ title: 'Akad' }] } });
    assert.doesNotMatch(planned, /type="date"/);
    assert.doesNotMatch(planned, /Tambah acara/, 'the design has room for one');
  });

  it('shows the photos this design has no place for', () => {
    const html = content('galeri', { media: [photo('m-9', 'story')], unusedMedia: ['m-9'] });
    assert.match(html, /Tidak dipakai desain ini/);
  });

  it('can only be read after the active time', () => {
    const html = content('mempelai', { readOnly: true });
    assert.match(html, /<fieldset[^>]*disabled/);
    assert.doesNotMatch(html, />Simpan|Pilih foto/);
  });

  it('asks for a design first', () => {
    assert.match(content('mempelai', { template: null, groups: [] }), /Pilih desain dulu/);
  });
});

describe('Tampilan', () => {
  const appearance = (over: Partial<PortalEvent> = {}) => draw(createElement(AppearanceView), over);

  it('lets a client change design, link name and WhatsApp picture before activation', () => {
    const html = appearance();
    for (const text of ['Desain', 'Nama link', 'Gambar WA', 'Aetheria']) {
      assert.ok(html.includes(text), text);
    }
  });

  it('locks design and link name afterwards, and says why', () => {
    const html = appearance({ isActivated: true, isLive: true });
    assert.doesNotMatch(html, /value="rina-budi"/);
    assert.match(html, /Hubungi admin/);
  });

  it('checks the link name before sending', () => {
    assert.equal(slugProblem('rina-budi-2027'), null);
    for (const slug of ['ab', '-rina', 'rina--budi', 'rina budi', 'a'.repeat(51)]) assert.ok(slugProblem(slug), slug);
  });
});

describe('Aktifkan', () => {
  const config = createDefaultMasterPricingConfig();
  const activation = (over: Partial<PortalEvent> = {}) => draw(createElement(ActivationView, { config }), over);

  it('offers the packages with their price', () => {
    const html = activation();
    for (const text of ['Sacred', 'Rp 149.000', 'Rakit Sendiri', 'Nomor WhatsApp']) assert.ok(html.includes(text), text);
    assert.match(html, /value="6281200000001"/);
  });

  it('leaves out packages the admin switched off', () => {
    const off = structuredClone(config);
    off.presetPackages.MAJESTIC.active = false;
    assert.doesNotMatch(draw(createElement(ActivationView, { config: off }), {}), /Majestic/);
  });

  it('shows the waiting order instead of the packages', () => {
    const html = activation({ order: portalOrder() });
    assert.match(html, /IRV-AAAAAA/);
    assert.doesNotMatch(html, /Rakit Sendiri/);
  });

  it('points to what is missing first', () => {
    const html = activation({ activationNeeds: { code: 'NAMES', message: 'Isi nama kedua mempelai dulu.' } });
    assert.match(html, /Isi nama kedua mempelai dulu\./);
    assert.match(html, /bagian=mempelai/);
    assert.doesNotMatch(html, /Rakit Sendiri/);
  });

  it('adds the chosen extras to the total', () => {
    const options = { extraPetugas: 1, extraHoursPerPetugas: 0, supervisor: 0 as const, akrilik: false, gladi: false, capacityTier: 50 as const };
    assert.equal(packageTotal('CUSTOM', { ...options, extraPetugas: 0 }, config), 149_000);
    assert.equal(packageTotal('CUSTOM', options, config), 229_000);
  });

  it('writes the order code into the chat', () => {
    process.env.NEXT_PUBLIC_WHATSAPP_NUMBER = '6281299998888';
    const url = activationChatUrl('Pernikahan Rina & Budi', portalOrder());
    assert.ok(url && decodeURIComponent(url).includes('IRV-AAAAAA'));
  });
});
