import test from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CanvasElement } from '../utils/template-studio-model';
import { BlocksElementAtur, ElementTabBody, PhotoStyleFields } from './studio-element-inspector';
import { TextStyleFields } from './studio/text-style-fields';
import { FONT_FAMILY_OPTIONS, WidgetStyleFields } from './studio/widget-style-fields';
import { FontPicker } from './studio/font-picker';
import { STUDIO_FONT_KEYS } from '../utils/studio-fonts';
import { TEXT_SHADOW_DEFAULT } from '../utils/text-style';
import { ChipRow, ColorBox } from './studio/inspector-controls';
import { GalleryFields } from './studio/gallery-fields';
import { Slider, Toggle } from './studio/inspector-controls';
import { UploadPhotoButton } from './studio/panel-assets';

function photo(extra: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id: 'el-1', kind: 'photoFrame', label: 'Foto', x: 0, y: 0, width: 200, heightPx: 200,
    ...extra,
  } as CanvasElement;
}

function findSliders(node: unknown, out: Array<React.ReactElement<Record<string, unknown>>> = []) {
  if (Array.isArray(node)) node.forEach((n) => findSliders(n, out));
  else if (React.isValidElement(node)) {
    const el = node as React.ReactElement<Record<string, unknown>>;
    if (el.type === Slider) out.push(el);
    else if (el.type === PhotoStyleFields || el.type === GalleryFields || el.type === TextStyleFields || el.type === WidgetStyleFields) {
      // The photo section is a hook-free local component: expand it to reach its sliders.
      findSliders((el.type as (p: unknown) => unknown)(el.props), out);
    }
    findSliders(el.props.children, out);
  }
  return out;
}

test('photo Gaya tab shows the two pan sliders (default 50) and the hint', () => {
  const html = renderToStaticMarkup(
    React.createElement(ElementTabBody, { element: photo(), tab: 'gaya', onPatch: () => {} }),
  );
  assert.match(html, /Geser foto mendatar/);
  assert.match(html, /Geser foto tegak/);
  assert.match(html, /50%/);
  assert.match(html, /Dobel-klik foto di HP untuk menggeser langsung\./);
});

test('pan sliders patch focalX / focalY with separate merge keys', () => {
  const calls: Array<[Partial<CanvasElement>, string | undefined]> = [];
  const tree = ElementTabBody({
    element: photo({ focalX: 20, focalY: 70 }),
    tab: 'gaya',
    onPatch: (p, k) => calls.push([p, k]),
  });
  const sliders = findSliders(tree);
  const horizontal = sliders.find((s) => s.props.label === 'Geser foto mendatar');
  const vertical = sliders.find((s) => s.props.label === 'Geser foto tegak');
  assert.ok(horizontal && vertical);
  assert.strictEqual(horizontal.props.value, 20);
  assert.strictEqual(vertical.props.value, 70);
  (horizontal.props.onChange as (v: number) => void)(33);
  (vertical.props.onChange as (v: number) => void)(44);
  assert.deepStrictEqual(calls, [
    [{ focalX: 33 }, 'focalx-el-1'],
    [{ focalY: 44 }, 'focaly-el-1'],
  ]);
});

test('contain fit disables both sliders and shows the not-applicable hint', () => {
  const html = renderToStaticMarkup(
    React.createElement(ElementTabBody, { element: photo({ fit: 'contain' }), tab: 'gaya', onPatch: () => {} }),
  );
  assert.strictEqual((html.match(/type="range"[^>]*disabled/g) ?? []).length, 2);
  assert.match(html, /Tidak berlaku untuk Utuh \(contain\)/);
  assert.doesNotMatch(html, /Dobel-klik/);
});

function gaya(element: CanvasElement, naturalSize?: { w: number; h: number } | null): string {
  return renderToStaticMarkup(
    React.createElement(ElementTabBody, { element, tab: 'gaya', onPatch: () => {}, photoNaturalSize: naturalSize }),
  );
}
const disabledCount = (html: string) => (html.match(/type="range"[^>]*disabled/g) ?? []).length;

test('landscape image in a square frame: only the horizontal slider is enabled', () => {
  const tree = ElementTabBody({ element: photo(), tab: 'gaya', onPatch: () => {}, photoNaturalSize: { w: 400, h: 200 } });
  const sliders = findSliders(tree);
  assert.strictEqual(sliders.find((s) => s.props.label === 'Geser foto mendatar')?.props.disabled, false);
  assert.strictEqual(sliders.find((s) => s.props.label === 'Geser foto tegak')?.props.disabled, true);
  assert.match(gaya(photo(), { w: 400, h: 200 }), /Dobel-klik/);
});

test('image that fits the frame: both sliders disabled and the fit hint replaces the double-click hint', () => {
  const html = gaya(photo({ width: 240, heightPx: 160 }), { w: 3000, h: 2000 });
  assert.strictEqual(disabledCount(html), 2);
  assert.match(html, /Foto sudah pas dengan bingkai\. Ubah ukuran atau bentuk bingkai untuk memotong\./);
  assert.doesNotMatch(html, /Dobel-klik/);
});

test('unknown natural size (Otomatis) keeps both sliders enabled', () => {
  const html = gaya(photo(), null);
  assert.strictEqual(disabledCount(html), 0);
  assert.match(html, /Dobel-klik/);
});

test('double-click hint is hidden for flow/sticky or locked photos', () => {
  assert.doesNotMatch(gaya(photo({ positionMode: 'flow' }), null), /Dobel-klik/);
  assert.doesNotMatch(gaya(photo({ positionMode: 'sticky' }), null), /Dobel-klik/);
  assert.doesNotMatch(gaya(photo({ locked: true }), null), /Dobel-klik/);
  assert.match(gaya(photo({ positionMode: 'free' }), null), /Dobel-klik/);
});

test('upload finishing after the element is gone does not patch or toast', async () => {
  for (const exists of [false, true]) {
    const patches: unknown[] = [];
    let toasts = 0;
    const tree = ElementTabBody({
      element: photo(), tab: 'isi', onPatch: (p) => patches.push(p),
      images: [], onUploadImage: async () => 3, onPhotoReplaced: () => { toasts += 1; },
      elementStillExists: () => exists,
    });
    const btn = findByType(tree, UploadPhotoButton)[0];
    assert.ok(btn);
    (btn.props.onFile as (f: File) => void)({} as File);
    await new Promise((r) => setTimeout(r, 0));
    assert.strictEqual(patches.length, exists ? 1 : 0, `exists=${exists}`);
    assert.strictEqual(toasts, exists ? 1 : 0);
  }
});

function findByType(node: unknown, type: unknown, out: Array<React.ReactElement<Record<string, unknown>>> = []) {
  if (Array.isArray(node)) node.forEach((n) => findByType(n, type, out));
  else if (React.isValidElement(node)) {
    const el = node as React.ReactElement<Record<string, unknown>>;
    if (el.type === type) out.push(el);
    findByType(el.props.children, type, out);
  }
  return out;
}

function gallery(extra: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id: 'g-1', kind: 'widget', widgetKey: 'gallery', label: 'Galeri', x: 0, y: 0, width: 390, positionMode: 'flow',
    ...extra,
  } as CanvasElement;
}

function render(element: CanvasElement, tab: 'isi' | 'gaya') {
  return renderToStaticMarkup(React.createElement(ElementTabBody, { element, tab, onPatch: () => {} }));
}

test('gallery without a layout shows the layout tiles and the legacy hint', () => {
  const html = render(gallery(), 'isi');
  assert.match(html, /Tata letak/);
  assert.match(html, /Kisi 2 kolom/);
  assert.match(html, /Galeri lama\. Pilih tata letak untuk memakai galeri baru\./);
  assert.match(html, /Unggah foto di Aset untuk dipakai sebagai contoh\./);
});

test('grid2 gallery has no autoplay controls; slide has them', () => {
  const grid = render(gallery({ galleryLayout: 'grid2' }), 'gaya');
  assert.doesNotMatch(grid, /Putar otomatis/);
  assert.match(grid, /Jarak/);
  const slide = render(gallery({ galleryLayout: 'slide' }), 'gaya');
  assert.match(slide, /Putar otomatis/);
  assert.match(slide, /Titik penanda/);
  assert.match(slide, /Panah/);
});

test('gallery sliders patch with their merge keys', () => {
  const calls: Array<[Partial<CanvasElement>, string | undefined]> = [];
  const gaya = ElementTabBody({ element: gallery({ galleryLayout: 'grid2' }), tab: 'gaya', onPatch: (p, k) => calls.push([p, k]) });
  const sliders = findSliders(gaya);
  (sliders.find((s) => s.props.label === 'Jarak')!.props.onChange as (v: number) => void)(12);
  (sliders.find((s) => s.props.label === 'Sudut')!.props.onChange as (v: number) => void)(4);
  assert.deepStrictEqual(calls, [
    [{ galleryGapPx: 12 }, 'gallery-gap-g-1'],
    [{ galleryRadiusPx: 4 }, 'gallery-radius-g-1'],
  ]);
});

test('gallery hint is hidden once a layout is chosen', () => {
  assert.doesNotMatch(render(gallery({ galleryLayout: 'masonry' }), 'isi'), /Galeri lama/);
});

test('changing layout clears an aspect the new layout does not offer', () => {
  const calls: Array<Partial<CanvasElement>> = [];
  const tree = GalleryFields({ element: gallery({ galleryLayout: 'slide', galleryAspect: 'original' }), part: 'isi', onPatch: (p) => calls.push(p) });
  const buttons: Array<React.ReactElement<Record<string, unknown>>> = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (React.isValidElement(n)) {
      const el = n as React.ReactElement<Record<string, unknown>>;
      if (el.type === 'button' && el.props['aria-pressed'] !== undefined) buttons.push(el);
      walk(el.props.children);
    }
  };
  walk(tree);
  const grid = buttons.find((b) => b.props.children === 'Kisi 2 kolom')!;
  (grid.props.onClick as () => void)();
  assert.deepStrictEqual(calls[0], { galleryLayout: 'grid2', galleryAspect: undefined });
});

test('dots default on for slide, slidePreview and slideDown4 (matches the renderer); arrows only for slide/slidePreview', () => {
  const toggles = (layout: CanvasElement['galleryLayout']) => {
    const tree = GalleryFields({ element: gallery({ galleryLayout: layout }), part: 'gaya', onPatch: () => {} });
    const found: Array<React.ReactElement<Record<string, unknown>>> = [];
    const walk = (n: unknown) => {
      if (Array.isArray(n)) n.forEach(walk);
      else if (React.isValidElement(n)) {
        const el = n as React.ReactElement<Record<string, unknown>>;
        if (el.type === Toggle) found.push(el);
        walk(el.props.children);
      }
    };
    walk(tree);
    const checked = (label: string) => found.find((t) => t.props.label === label)!.props.checked;
    return { dots: checked('Titik penanda'), arrows: checked('Panah') };
  };
  assert.deepStrictEqual(toggles('slide'), { dots: true, arrows: true });
  assert.deepStrictEqual(toggles('slidePreview'), { dots: true, arrows: true });
  assert.deepStrictEqual(toggles('slideDown4'), { dots: true, arrows: false });
  assert.deepStrictEqual(toggles('slideLeft4'), { dots: false, arrows: false });
});

test('Atur: "Posisi" is hidden for a flow gallery, shown for one in free/sticky mode so it can be set back', () => {
  const atur = (element: CanvasElement) =>
    renderToStaticMarkup(
      React.createElement(BlocksElementAtur, {
        block: { id: 'b-1', kind: 'gallery', label: 'Galeri', height: { mode: 'auto' }, elements: [element] } as never,
        element,
        dispatch: () => {},
      }),
    );
  assert.doesNotMatch(atur(gallery({ positionMode: 'flow' })), /Posisi/);
  assert.match(atur(gallery({ positionMode: 'free' })), /Posisi/);
  assert.match(atur(gallery({ positionMode: 'sticky' } as Partial<CanvasElement>)), /Posisi/);
  assert.match(atur(photo({ positionMode: 'flow' })), /Posisi/);
});

test('review I3: a locked element disables X/Y/Lebar/Tinggi/Rotasi in Atur and points to the Lapisan panel', () => {
  const block = { id: 'b-1', kind: 'custom', label: 'Bagian', height: { mode: 'fixed', px: 600 }, elements: [] } as never;
  const atur = (element: CanvasElement) =>
    renderToStaticMarkup(React.createElement(BlocksElementAtur, { block, element, dispatch: () => {} }));
  const disabledCount = (html: string) => (html.match(/disabled=""/g) ?? []).length;

  const free = photo({ positionMode: 'free', zIndex: 1, opacity: 1 });
  const unlockedHtml = atur(free);
  const lockedHtml = atur({ ...free, locked: true });
  assert.doesNotMatch(unlockedHtml, /Elemen terkunci\. Buka kunci di panel Lapisan\./);
  assert.match(lockedHtml, /Elemen terkunci\. Buka kunci di panel Lapisan\./);
  // X, Y, Lebar, Tinggi number boxes + Lebar and Rotasi sliders.
  assert.ok(disabledCount(lockedHtml) - disabledCount(unlockedHtml) >= 6, `${disabledCount(lockedHtml)} vs ${disabledCount(unlockedHtml)}`);

  const flow = photo({ positionMode: 'flow', zIndex: 1, opacity: 1 });
  assert.strictEqual(disabledCount(atur({ ...flow, locked: true })) - disabledCount(atur(flow)), 1);
  assert.match(atur({ ...flow, locked: true }), /Elemen terkunci\. Buka kunci di panel Lapisan\./);
});

test('Atur: "Awal tersembunyi" shows at revision 2 only and patches startHidden (Fase D2)', () => {
  const block = { id: 'b-1', kind: 'custom', label: 'Bagian', height: { mode: 'auto' }, elements: [] } as never;
  const el = photo({ positionMode: 'free', zIndex: 1, opacity: 1 });
  const html = (startHiddenAvailable?: boolean, element = el) =>
    renderToStaticMarkup(React.createElement(BlocksElementAtur, { block, element, dispatch: () => {}, startHiddenAvailable }));
  assert.doesNotMatch(html(), /Awal tersembunyi/);
  assert.match(html(true), /Awal tersembunyi/);
  assert.match(html(true), /Tampilkan\/sembunyikan elemen/);

  const findToggle = (element: CanvasElement, calls: unknown[]) => {
    const tree = BlocksElementAtur({ block, element, dispatch: (a) => calls.push(a), startHiddenAvailable: true });
    let found: React.ReactElement<Record<string, unknown>> | null = null;
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) n.forEach(walk);
      else if (React.isValidElement(n)) {
        const e = n as React.ReactElement<Record<string, unknown>>;
        if (e.type === Toggle && e.props.label === 'Awal tersembunyi') found = e;
        walk(e.props.children);
      }
    };
    walk(tree);
    assert.ok(found, 'toggle present');
    return found as React.ReactElement<Record<string, unknown>>;
  };
  const calls: Array<{ patch?: Partial<CanvasElement> }> = [];
  const off = findToggle(el, calls);
  assert.strictEqual(off.props.checked, false);
  (off.props.onChange as (v: boolean) => void)(true);
  const on = findToggle({ ...el, startHidden: true }, calls);
  assert.strictEqual(on.props.checked, true);
  (on.props.onChange as (v: boolean) => void)(false);
  assert.deepStrictEqual(calls.map((c) => c.patch), [{ startHidden: true }, { startHidden: undefined }]);
});

function txt(extra: Partial<CanvasElement> = {}): CanvasElement {
  return { id: 't-1', kind: 'text', label: 'Teks', x: 0, y: 0, width: 200, ...extra } as CanvasElement;
}
const gayaRev = (element: CanvasElement, rev: 1 | 2) =>
  renderToStaticMarkup(
    React.createElement(ElementTabBody, { element, tab: 'gaya', onPatch: () => {}, config: { renderRevision: rev } as never }),
  );

test('rev 2 text shows Jarak huruf, Tinggi baris, Huruf, Garis, Bayangan, Tebal', () => {
  const html = gayaRev(txt(), 2);
  for (const l of ['Jarak huruf', 'Tinggi baris', 'Huruf', 'Garis', 'Bayangan', 'Tebal']) assert.match(html, new RegExp(l));
});

test('rev 1 hides new text controls but keeps Tebal', () => {
  const html = gayaRev(txt(), 1);
  assert.match(html, /Tebal/);
  for (const l of ['Jarak huruf', 'Tinggi baris', 'Bayangan']) assert.doesNotMatch(html, new RegExp(l));
});

test('button shows no text style controls', () => {
  const html = gayaRev(txt({ kind: 'button' }), 2);
  assert.doesNotMatch(html, /Jarak huruf/);
  assert.doesNotMatch(html, /Tebal/);
});

test('size slider range is 8–160 on rev 2 and 10–72 on rev 1', () => {
  assert.match(gayaRev(txt(), 2), /min="8" max="160"/);
  assert.match(gayaRev(txt(), 1), /min="10" max="72"/);
});

test('text style sliders pass stable merge keys', () => {
  const calls: Array<[Partial<CanvasElement>, string | undefined]> = [];
  const tree = TextStyleFields({ element: txt({ textShadowColor: '#00000080' }), onPatch: (p, k) => calls.push([p, k]) });
  for (const s of findSliders(tree)) (s.props.onChange as (v: number) => void)(5);
  assert.deepStrictEqual(
    calls.map(([, k]) => k),
    ['letter-t-1', 'line-t-1', 'shadow-alpha-t-1', 'shadow-x-t-1', 'shadow-y-t-1', 'shadow-blur-t-1'],
  );
  const color = findByType(tree, ColorBox)[0];
  (color.props.onChange as (v: string) => void)('#ff0000');
  assert.strictEqual(calls[calls.length - 1][1], 'shadow-color-t-1');
});

test('Bayangan toggle on writes TEXT_SHADOW_DEFAULT, off clears the four fields in one patch', () => {
  const calls: Array<Partial<CanvasElement>> = [];
  const off = findByType(TextStyleFields({ element: txt(), onPatch: (p) => calls.push(p) }), Toggle)[0];
  (off.props.onChange as (v: boolean) => void)(true);
  assert.deepStrictEqual(calls[0], { ...TEXT_SHADOW_DEFAULT });
  const on = findByType(TextStyleFields({ element: txt({ textShadowColor: '#000000' }), onPatch: (p) => calls.push(p) }), Toggle)[0];
  (on.props.onChange as (v: boolean) => void)(false);
  assert.deepStrictEqual(calls[1], { textShadowColor: undefined, textShadowX: undefined, textShadowY: undefined, textShadowBlur: undefined });
});

test('color change keeps alpha', () => {
  const calls: Array<Partial<CanvasElement>> = [];
  const tree = TextStyleFields({ element: txt({ textShadowColor: '#00000080' }), onPatch: (p) => calls.push(p) });
  (findByType(tree, ColorBox)[0].props.onChange as (v: string) => void)('#ff0000');
  assert.strictEqual(String(calls[0].textShadowColor).toUpperCase(), '#FF000080');
});

test('chips patch without mergeKey', () => {
  const calls: Array<[Partial<CanvasElement>, string | undefined]> = [];
  const tree = TextStyleFields({ element: txt(), onPatch: (p, k) => calls.push([p, k]) });
  const chips = findByType(tree, ChipRow);
  (chips[0].props.onChange as (v: string) => void)('uppercase');
  (chips[1].props.onChange as (v: string) => void)('none');
  assert.deepStrictEqual(calls, [[{ textTransform: 'uppercase' }, undefined], [{ textDecoration: undefined }, undefined]]);
});

test('BlocksElementAtur: eventDetails widget delete is enabled at revision 2 only (Fase E3)', () => {
  const block = { id: 'b-1', kind: 'eventDetails', label: 'Detail', height: { mode: 'auto' }, elements: [] } as never;
  const el = { id: 'ev', kind: 'widget', widgetKey: 'eventDetails', label: 'Detail acara', positionMode: 'flow', x: 0, y: 0, width: 390 } as CanvasElement;
  const html = (eventDetailsOptional?: boolean) =>
    renderToStaticMarkup(React.createElement(BlocksElementAtur, { block, element: el, dispatch: () => {}, eventDetailsOptional }));
  assert.doesNotMatch(html(true), /disabled=""[^>]*>Hapus</);
  assert.match(html(), /disabled=""[^>]*>Hapus</);
  assert.match(html(), /Detail acara wajib ada dan tidak bisa dihapus/);
});

const THEME = { primaryColor: '#7A1F3D', secondaryColor: '#555555', backgroundColor: '#FFF8F0', textColor: '#222222' };
function widgetEl(widgetKey: string | undefined, extra: Partial<CanvasElement> = {}, kind: CanvasElement['kind'] = 'widget'): CanvasElement {
  return { id: 'w-1', kind, widgetKey, label: 'RSVP', positionMode: 'flow', x: 0, y: 0, width: 390, ...extra } as CanvasElement;
}
const gayaWidget = (element: CanvasElement, config?: unknown) =>
  renderToStaticMarkup(
    React.createElement(ElementTabBody, { element, tab: 'gaya', onPatch: () => {}, config: config as never }),
  );
const cfg2 = { renderRevision: 2, theme: THEME };

test('rev 2 rsvp shows Gaya widget and hides Warna Elemen / Teks', () => {
  const html = gayaWidget(widgetEl('rsvp'), cfg2);
  assert.match(html, /Gaya widget/);
  for (const l of ['Warna teks', 'Warna aksen', 'Warna latar', 'Warna garis', 'Tebal garis', 'Sudut membulat', 'Font']) {
    assert.match(html, new RegExp(l), l);
  }
  assert.doesNotMatch(html, /Warna Elemen \/ Teks/);
});

test('no Gaya widget on revision 1, gallery, text or without config', () => {
  const none = [
    gayaWidget(widgetEl('rsvp'), { renderRevision: 1, theme: THEME }),
    gayaWidget(widgetEl('gallery'), cfg2),
    gayaWidget(widgetEl(undefined, { kind: 'text' }, 'text'), cfg2),
    gayaWidget(widgetEl('rsvp')),
  ];
  for (const html of none) {
    assert.doesNotMatch(html, /Gaya widget/);
    assert.match(html, /Warna Elemen \/ Teks/);
  }
});

type WsCall = [Partial<CanvasElement>, string | undefined];
function wsFields(element: CanvasElement, calls: WsCall[] = []) {
  return WidgetStyleFields({ element, theme: THEME, onPatch: (p, k) => calls.push([p, k]) });
}
const toggleOf = (tree: unknown, label: string) => {
  const t = findByType(tree, Toggle).find((x) => x.props.label === label);
  assert.ok(t, `toggle ${label}`);
  return t.props.onChange as (v: boolean) => void;
};

test('toggles write the theme colour and clear back to undefined', () => {
  const calls: WsCall[] = [];
  toggleOf(wsFields(widgetEl('rsvp'), calls), 'Warna teks')(true);
  toggleOf(wsFields(widgetEl('rsvp'), calls), 'Warna aksen')(true);
  toggleOf(wsFields(widgetEl('rsvp'), calls), 'Warna latar')(true);
  toggleOf(wsFields(widgetEl('rsvp'), calls), 'Warna garis')(true);
  assert.deepStrictEqual(calls, [
    [{ widgetStyle: { textColor: THEME.textColor } }, undefined],
    [{ widgetStyle: { accentColor: THEME.primaryColor } }, undefined],
    [{ widgetStyle: { backgroundColor: '#FFFFFF' } }, undefined],
    [{ widgetStyle: { borderColor: THEME.primaryColor } }, undefined],
  ]);
  calls.length = 0;
  toggleOf(wsFields(widgetEl('rsvp', { widgetStyle: { textColor: '#112233' } }), calls), 'Warna teks')(false);
  assert.deepStrictEqual(calls, [[{ widgetStyle: undefined }, undefined]]);
});

test('changing one field keeps the others', () => {
  const calls: WsCall[] = [];
  const tree = wsFields(widgetEl('rsvp', { widgetStyle: { textColor: '#112233', borderWidthPx: 2 } }), calls);
  const radius = findSliders(tree).find((s) => s.props.label === 'Sudut membulat');
  assert.ok(radius);
  (radius.props.onChange as (v: number) => void)(30);
  assert.deepStrictEqual(calls[0][0], { widgetStyle: { textColor: '#112233', borderWidthPx: 2, cornerRadiusPx: 30 } });
});

test('background colour change keeps alpha, 100 % strength writes 6 digits', () => {
  const calls: WsCall[] = [];
  const tree = wsFields(widgetEl('rsvp', { widgetStyle: { backgroundColor: '#00000080' } }), calls);
  const box = findByType(tree, ColorBox).find((c) => c.props.label === 'Warna latar');
  assert.ok(box);
  (box.props.onChange as (v: string) => void)('#ff0000');
  assert.strictEqual(String((calls[0][0].widgetStyle as { backgroundColor: string }).backgroundColor), '#FF000080');
  const strength = findSliders(tree).find((s) => s.props.label === 'Kekuatan latar');
  assert.ok(strength);
  assert.strictEqual(strength.props.value, 50);
  (strength.props.onChange as (v: number) => void)(100);
  assert.strictEqual((calls[1][0].widgetStyle as { backgroundColor: string }).backgroundColor, '#000000');
});

test('border colour change keeps an existing alpha', () => {
  const calls: WsCall[] = [];
  const tree = wsFields(widgetEl('rsvp', { widgetStyle: { borderColor: '#44556680' } }), calls);
  const box = findByType(tree, ColorBox).find((c) => c.props.label === 'Warna garis');
  assert.ok(box);
  (box.props.onChange as (v: string) => void)('#ff0000');
  assert.strictEqual((calls[0][0].widgetStyle as { borderColor: string }).borderColor, '#FF000080');
});

test('Kekuatan latar shows only while Warna latar is on', () => {
  assert.ok(!findSliders(wsFields(widgetEl('rsvp'))).some((s) => s.props.label === 'Kekuatan latar'));
  assert.ok(findSliders(wsFields(widgetEl('rsvp', { widgetStyle: { backgroundColor: '#FFFFFF' } }))).some((s) => s.props.label === 'Kekuatan latar'));
});

test('sliders and colours pass the merge keys of the table', () => {
  const calls: WsCall[] = [];
  const tree = wsFields(
    widgetEl('rsvp', {
      widgetStyle: { textColor: '#112233', accentColor: '#C9A84C', backgroundColor: '#FFFFFF80', borderColor: '#445566' },
    }),
    calls,
  );
  for (const s of findSliders(tree)) (s.props.onChange as (v: number) => void)(5);
  for (const c of findByType(tree, ColorBox)) (c.props.onChange as (v: string) => void)('#ff0000');
  assert.deepStrictEqual(
    calls.map(([, k]) => k),
    [
      'ws-bg-alpha-w-1', 'ws-width-w-1', 'ws-radius-w-1',
      'ws-text-w-1', 'ws-accent-w-1', 'ws-bg-w-1', 'ws-border-w-1',
    ],
  );
});

test('unset sliders read Ikut tema and sit at 1 and 16; set to 0 reads 0 px', () => {
  const unset = findSliders(wsFields(widgetEl('rsvp')));
  const width = unset.find((s) => s.props.label === 'Tebal garis');
  const radius = unset.find((s) => s.props.label === 'Sudut membulat');
  assert.ok(width && radius);
  assert.strictEqual(width.props.value, 1);
  assert.strictEqual(radius.props.value, 16);
  assert.strictEqual((width.props.format as (v: number) => string)(1), 'Ikut tema');
  assert.strictEqual((radius.props.format as (v: number) => string)(16), 'Ikut tema');
  const zero = findSliders(wsFields(widgetEl('rsvp', { widgetStyle: { borderWidthPx: 0, cornerRadiusPx: 0 } })));
  assert.strictEqual((zero.find((s) => s.props.label === 'Tebal garis')!.props.format as (v: number) => string)(0), '0 px');
  assert.strictEqual((zero.find((s) => s.props.label === 'Sudut membulat')!.props.format as (v: number) => string)(0), '0 px');
});

test('slider ranges follow the shared limits', () => {
  const sliders = findSliders(wsFields(widgetEl('rsvp')));
  const width = sliders.find((s) => s.props.label === 'Tebal garis');
  const radius = sliders.find((s) => s.props.label === 'Sudut membulat');
  assert.deepStrictEqual([width!.props.min, width!.props.max], [0, 20]);
  assert.deepStrictEqual([radius!.props.min, radius!.props.max], [0, 80]);
});

test('font picker: Ikut tema plus heading/body and all 300 Google fonts, no merge key', () => {
  const html = renderToStaticMarkup(wsFields(widgetEl('rsvp')) as React.ReactElement);
  assert.match(html, /Ikut tema/);
  assert.strictEqual(FONT_FAMILY_OPTIONS.length, 302);
  assert.deepStrictEqual(
    FONT_FAMILY_OPTIONS.slice(0, 2).map((o) => o.id),
    ['heading', 'body'],
  );
  for (const key of STUDIO_FONT_KEYS) {
    assert.ok(
      FONT_FAMILY_OPTIONS.some((o) => o.id === key),
      `Missing font ${key}`,
    );
  }
  const calls: WsCall[] = [];
  const picker = findByType(wsFields(widgetEl('rsvp', { widgetStyle: { textColor: '#112233' } }), calls), FontPicker)[0];
  assert.ok(picker);
  assert.strictEqual(picker.props.allowInheritTheme, true);
  assert.strictEqual(picker.props.allowThemeRoles, true);
  (picker.props.onChange as (val: string) => void)('GREAT_VIBES');
  (picker.props.onChange as (val: string) => void)('');
  assert.deepStrictEqual(calls, [
    [{ widgetStyle: { textColor: '#112233', fontFamily: 'GREAT_VIBES' } }, undefined],
    [{ widgetStyle: { textColor: '#112233' } }, undefined],
  ]);
});

test('turning the last option off removes widgetStyle instead of saving {}', () => {
  const calls: WsCall[] = [];
  const picker = findByType(wsFields(widgetEl('rsvp', { widgetStyle: { fontFamily: 'LORA' } }), calls), FontPicker)[0];
  assert.ok(picker);
  (picker.props.onChange as (val: string) => void)('');
  assert.deepStrictEqual(calls, [[{ widgetStyle: undefined }, undefined]]);
});

test('reset: absent without a style; with one, a click clears it in one patch without a merge key', () => {
  const buttons = (el: CanvasElement, calls: WsCall[] = []) =>
    findByType(wsFields(el, calls), 'button').filter((b) => b.props.className === 'sx-linkbtn');
  assert.strictEqual(buttons(widgetEl('rsvp')).length, 0);
  assert.doesNotMatch(renderToStaticMarkup(wsFields(widgetEl('rsvp')) as React.ReactElement), /Kembalikan ke tema/);
  const calls: WsCall[] = [];
  const [btn] = buttons(widgetEl('rsvp', { widgetStyle: { textColor: '#112233', borderWidthPx: 3 } }), calls);
  assert.ok(btn);
  (btn.props.onClick as () => void)();
  assert.deepStrictEqual(calls, [[{ widgetStyle: undefined }, undefined]]);
});

test('navMenu and musicToggle inspector wires fields, hides Interaksi, and hides position/duplicate appropriately (Fase D3)', () => {
  const nav: CanvasElement = {
    id: 'nav_1', kind: 'navMenu', label: 'Menu', scope: 'page', positionMode: 'free',
    x: 0, y: 0, width: 390, zIndex: 10, opacity: 1, navDock: 'bottom', navLayout: 'column', navFontSize: 12, navItems: [],
  };
  const dockedToggle: CanvasElement = {
    id: 'mt_d', kind: 'musicToggle', label: 'Musik', scope: 'page', positionMode: 'free',
    x: 0, y: 0, width: 48, zIndex: 10, opacity: 1, musicDock: 'bottomRight', musicShape: 'circle',
  };
  const inlineToggle: CanvasElement = {
    ...dockedToggle, id: 'mt_i', musicDock: 'inline',
  };
  const blk = { id: 'b1', kind: 'custom' as const, label: 'Bagian 1', height: { mode: 'fixed' as const, px: 500 }, elements: [nav, dockedToggle, inlineToggle] };
  const config = {
    version: 1 as const,
    theme: { primaryColor: '#19382C', secondaryColor: '#C5A365', backgroundColor: '#FAF7F0', textColor: '#1C2420' },
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
    sections: [],
    layoutMode: 'blocks' as const,
    renderRevision: 2 as const,
    blocks: [blk],
  };

  const navGaya = renderToStaticMarkup(React.createElement(ElementTabBody, { element: nav, tab: 'gaya', config, onPatch: () => {} }));
  assert.match(navGaya, /Tata letak item/);
  assert.doesNotMatch(navGaya, /Warna Elemen \/ Teks/);
  assert.doesNotMatch(navGaya, /Urutan Layer \(Z-Index\)/);

  const navGerak = renderToStaticMarkup(React.createElement(ElementTabBody, { element: nav, tab: 'gerak', config, onPatch: () => {} }));
  assert.doesNotMatch(navGerak, /Interaksi/);

  const toggleGaya = renderToStaticMarkup(React.createElement(ElementTabBody, { element: dockedToggle, tab: 'gaya', config, onPatch: () => {} }));
  assert.match(toggleGaya, /Letak/);
  assert.match(toggleGaya, /Bentuk/);
  assert.doesNotMatch(toggleGaya, /Warna Elemen \/ Teks/);
  assert.doesNotMatch(toggleGaya, /Urutan Layer \(Z-Index\)/);

  const toggleGerak = renderToStaticMarkup(React.createElement(ElementTabBody, { element: inlineToggle, tab: 'gerak', config, onPatch: () => {} }));
  assert.doesNotMatch(toggleGerak, /Interaksi/);

  const navAtur = renderToStaticMarkup(React.createElement(BlocksElementAtur, { block: blk, element: nav, dispatch: () => {}, startHiddenAvailable: true }));
  assert.doesNotMatch(navAtur, /Letak &amp; ukuran/);
  assert.doesNotMatch(navAtur, /Duplikat/);
  assert.match(navAtur, /Awal tersembunyi/);
  assert.match(navAtur, /Hapus/);

  const dockedAtur = renderToStaticMarkup(React.createElement(BlocksElementAtur, { block: blk, element: dockedToggle, dispatch: () => {}, startHiddenAvailable: true }));
  assert.doesNotMatch(dockedAtur, /Letak &amp; ukuran/);
  assert.match(dockedAtur, /Duplikat/);
  assert.match(dockedAtur, /Hapus/);

  const inlineAtur = renderToStaticMarkup(React.createElement(BlocksElementAtur, { block: blk, element: inlineToggle, dispatch: () => {}, startHiddenAvailable: true }));
  assert.match(inlineAtur, /Letak &amp; ukuran/);
});
