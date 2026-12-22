import test from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CanvasElement } from '../utils/template-studio-model';
import { BlocksElementAtur, ElementTabBody, PhotoStyleFields } from './studio-element-inspector';
import { TextStyleFields } from './studio/text-style-fields';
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
    else if (el.type === PhotoStyleFields || el.type === GalleryFields || el.type === TextStyleFields) {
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
