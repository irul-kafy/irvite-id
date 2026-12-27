import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { StudioAssetItem } from '../components/studio/use-studio-assets';
import { FIXED_CATALOG_TEMPLATES } from './catalog-registry';
import { buildOrigin, originChanges, planReset, type OriginDesign, type ResetPart } from './origin-diff';
import { moveBlock, removeBlock, updateBlock, validateBlocks, type StudioBlock, type StudioBlockKind } from './studio-blocks';
import { buildStudioInitial, createBlankStudioConfig } from './studio-initial';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

const el = (id: string, extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id, kind: 'text', label: id, scope: 'page', positionMode: 'free', x: 10, y: 10, width: 100, zIndex: 1, opacity: 1, ...extra,
});
const block = (id: string, kind: StudioBlockKind, elements: CanvasElement[] = [], extra: Partial<StudioBlock> = {}): StudioBlock => ({
  id, kind, label: id, height: { mode: 'auto' }, elements, ...extra,
});
const asset = (id: string, slot: StudioAssetItem['slot'], order: number): StudioAssetItem => ({ id, slot, order, mimeType: 'x/y' });

const CONFIG: TemplateConfigV1 = {
  ...createBlankStudioConfig(),
  music: { autoplayOnOpen: true },
  blocks: [
    block('sampul', 'cover', [el('judul')], { height: { mode: 'screen' } }),
    block('foto', 'custom', [el('potret', { kind: 'photoFrame', imageAssetOrder: 0 })]),
    block('galeri', 'gallery', [el('isi-galeri', { kind: 'widget', widgetKey: 'gallery' })]),
    block('film', 'custom', [el('video', { kind: 'video', videoAssetOrder: 0 })]),
  ],
};
const ASSETS = [asset('f0', 'image', 0), asset('v0', 'video', 0), asset('p0', 'videoPoster', 0), asset('m0', 'music', 0)];
const filesOf = (assets: readonly StudioAssetItem[]) => new Map(assets.map((a) => [`${a.slot}:${a.order}`, a.id]));
const FILES = filesOf(ASSETS);
const origin = (): OriginDesign => buildOrigin({ config: structuredClone(CONFIG), assets: ASSETS }, CONFIG);
const editElement = (config: TemplateConfigV1, id: string, patch: Partial<CanvasElement>): TemplateConfigV1 => ({
  ...config,
  blocks: config.blocks!.map((b) => ({ ...b, elements: b.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
});
const marks = (config: TemplateConfigV1, files: ReadonlyMap<string, string> = FILES, from = origin()) => {
  const { blocks, added, removed, style, music, any } = originChanges(config, files, from);
  return { blocks: [...blocks], added: [...added], removed: removed.map((b) => b.id), style, music, any };
};
const CLEAN = { blocks: [], added: [], removed: [], style: false, music: false, any: false };
const done = (config: TemplateConfigV1, files: ReadonlyMap<string, string>, part: ResetPart, from = origin()) => {
  const plan = planReset(config, files, from, part);
  assert.ok(plan.ok, plan.ok ? '' : plan.message);
  const next = new Map(files);
  for (const { slot, order, asset: file } of plan.files) {
    if (file) next.set(`${slot}:${order}`, file.id);
    else next.delete(`${slot}:${order}`);
  }
  return { config: plan.config, files: next, changed: plan.files.map((f) => `${f.slot}:${f.order}=${f.asset?.id ?? 'kosong'}`) };
};
const refused = (config: TemplateConfigV1, files: ReadonlyMap<string, string>, part: ResetPart) => {
  const plan = planReset(config, files, origin(), part);
  assert.equal(plan.ok, false);
  return plan.ok ? '' : plan.message;
};

test('a design that was just opened has no marks', () => {
  assert.deepEqual(marks(CONFIG), CLEAN);
});

test('a design in the old format has no marks either, also after it was saved and opened again', () => {
  const stored = structuredClone(FIXED_CATALOG_TEMPLATES[0].config);
  const opened = buildStudioInitial('edit', 'x', structuredClone(stored)).editing.config;
  const from = buildOrigin({ config: stored, assets: [] }, opened);
  assert.deepEqual(marks(opened, new Map(), from), CLEAN);
  const greeting = opened.blocks!.find((b) => b.kind === 'greeting')!;
  const edited = updateBlock(opened, greeting.id, { label: 'Salam kami' });
  assert.deepEqual(marks(edited, new Map(), from).blocks, [greeting.id]);
  const later = buildOrigin({ config: stored, assets: [] }, removeBlock(edited, opened.blocks!.at(-1)!.id));
  assert.deepEqual(marks(edited, new Map(), later).blocks, [greeting.id]);
});

test('moving one element marks its own part only', () => {
  assert.deepEqual(marks(editElement(CONFIG, 'potret', { x: 40 })), { ...CLEAN, blocks: ['foto'], any: true });
});

test('hiding and showing again, key order and leftover groups are not changes', () => {
  assert.deepEqual(marks(updateBlock(CONFIG, 'foto', { hidden: false })), CLEAN);
  const turned = JSON.parse(JSON.stringify(CONFIG, Object.keys(flat(CONFIG)).reverse())) as TemplateConfigV1;
  assert.deepEqual(marks(turned), CLEAN);
  const grouped = editElement(CONFIG, 'potret', { groupId: 'g1' });
  assert.deepEqual(marks(CONFIG, FILES, buildOrigin({ config: grouped, assets: ASSETS }, CONFIG)), CLEAN);
});
function flat(value: unknown, keys: Record<string, true> = {}): Record<string, true> {
  if (Array.isArray(value)) value.forEach((v) => flat(v, keys));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { keys[k] = true; flat(v, keys); }
  return keys;
}

test('another file at the same position marks the part that shows it', () => {
  assert.deepEqual(marks(CONFIG, new Map(FILES).set('video:0', 'baru')).blocks, ['film']);
  assert.deepEqual(marks(CONFIG, new Map(FILES).set('image:0', 'baru')).blocks, ['foto']);
  assert.deepEqual(marks(CONFIG, new Map(FILES).set('image:7', 'tambahan')), CLEAN);
  assert.equal(marks(CONFIG, new Map(FILES).set('music:0', 'baru')).music, true);
});

test('the opening effect belongs to the cover; style and song are parts of their own', () => {
  assert.deepEqual(marks({ ...CONFIG, entrance: { style: 'curtain' } as unknown as TemplateConfigV1['entrance'] }).blocks, ['sampul']);
  assert.equal(marks({ ...CONFIG, theme: { ...CONFIG.theme, primaryColor: '#123456' } }).style, true);
  assert.equal(marks({ ...CONFIG, music: { autoplayOnOpen: false } }).music, true);
});

test('new, deleted and moved parts are told apart', () => {
  const extra = { ...CONFIG, blocks: [...CONFIG.blocks!, block('baru', 'custom')] };
  assert.deepEqual(marks(extra), { ...CLEAN, added: ['baru'], any: true });
  assert.deepEqual(marks(removeBlock(CONFIG, 'foto')), { ...CLEAN, removed: ['foto'], any: true });
  assert.deepEqual(marks(moveBlock(CONFIG, 'film', 1)), { ...CLEAN, any: true });
});

test('one part goes back without touching the others', () => {
  const edited = editElement(editElement(CONFIG, 'potret', { x: 40 }), 'video', { x: 40 });
  const back = done(edited, new Map(FILES).set('video:0', 'baru'), { kind: 'block', id: 'film' });
  assert.deepEqual(back.changed, ['video:0=v0']);
  assert.deepEqual(marks(back.config, back.files).blocks, ['foto']);
});

test('a deleted part returns to its place, a popup after all other parts', () => {
  const back = done(removeBlock(CONFIG, 'foto'), FILES, { kind: 'block', id: 'foto' });
  assert.deepEqual(back.config.blocks!.map((b) => b.id), ['sampul', 'foto', 'galeri', 'film']);
  const withPopup = { ...CONFIG, blocks: [...CONFIG.blocks!, block('jendela', 'popup')] };
  const from = buildOrigin({ config: withPopup, assets: ASSETS }, withPopup);
  const later = { ...CONFIG, blocks: [...removeBlock(CONFIG, 'film').blocks!, block('baru', 'custom')] };
  const plan = done(later, FILES, { kind: 'block', id: 'jendela' }, from);
  assert.deepEqual(plan.config.blocks!.map((b) => b.id), ['sampul', 'foto', 'galeri', 'baru', 'jendela']);
});

test('style and song go back on their own', () => {
  const edited = { ...editElement(CONFIG, 'potret', { x: 40 }), theme: { ...CONFIG.theme, primaryColor: '#123456' }, music: undefined };
  const files = new Map(FILES).set('music:0', 'baru');
  const style = done(edited, files, { kind: 'style' });
  assert.deepEqual(style.changed, []);
  assert.deepEqual(marks(style.config, style.files), { ...CLEAN, blocks: ['foto'], music: true, any: true });
  const song = done(edited, files, { kind: 'music' });
  assert.deepEqual(song.changed, ['music:0=m0']);
  assert.equal(marks(song.config, song.files).music, false);
});

test('the whole design goes back; extra photos stay, a song the origin never had goes', () => {
  const edited = {
    ...moveBlock(removeBlock(editElement(CONFIG, 'judul', { x: 1 }), 'galeri'), 'film', 1),
    theme: { ...CONFIG.theme, primaryColor: '#123456' },
  };
  const files = new Map([['image:0', 'baru'], ['image:5', 'tambahan']]);
  const back = done(edited, files, { kind: 'all' });
  assert.deepEqual(marks(back.config, back.files), CLEAN);
  assert.equal(back.files.get('image:5'), 'tambahan');
  const silent = buildOrigin({ config: CONFIG, assets: ASSETS.slice(0, 3) }, CONFIG);
  assert.deepEqual(done(CONFIG, FILES, { kind: 'all' }, silent).changed, ['music:0=kosong']);
});

test('a reset is always a new config, so it can be undone even when only a file changes', () => {
  const plan = planReset(CONFIG, new Map(FILES).set('music:0', 'baru'), origin(), { kind: 'music' });
  assert.ok(plan.ok && plan.config !== CONFIG);
});

test('a part that no longer fits is refused with the reason', () => {
  const shared = {
    ...CONFIG,
    blocks: [...removeBlock(CONFIG, 'film').blocks!, block('Cerita', 'custom', [el('lain', { kind: 'video', videoAssetOrder: 0 })])],
  };
  assert.equal(
    refused(shared, new Map(FILES).set('video:0', 'baru'), { kind: 'block', id: 'film' }),
    'Video 1 sekarang dipakai bagian “Cerita” dengan berkas lain. Ganti atau hapus dulu di sana.',
  );
  assert.ok(planReset(shared, FILES, origin(), { kind: 'block', id: 'film' }).ok);

  const elsewhere = {
    ...CONFIG,
    blocks: [...removeBlock(CONFIG, 'galeri').blocks!, block('Album', 'custom', [el('g2', { kind: 'widget', widgetKey: 'gallery' })])],
  };
  assert.equal(
    refused(elsewhere, FILES, { kind: 'block', id: 'galeri' }),
    'Galeri sekarang ada di bagian “Album”. Hapus dulu dari sana.',
  );

  const full = {
    ...CONFIG,
    blocks: [...removeBlock(CONFIG, 'foto').blocks!, ...Array.from({ length: 13 }, (_, i) => block(`b${i}`, 'custom'))],
  };
  assert.deepEqual(validateBlocks(full), []);
  assert.equal(refused(full, FILES, { kind: 'block', id: 'foto' }), 'Bagian ini belum bisa dikembalikan. Maksimal 16 bagian.');
});
