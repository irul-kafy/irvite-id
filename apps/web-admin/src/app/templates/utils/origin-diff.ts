/**
 * The design an event started from, against the one in the studio: which parts differ, and what
 * putting one back would take. Pure.
 */

import type { StudioAssetItem, StudioAssetSlot } from '../components/studio/use-studio-assets';
import { isBlocksConfig } from './legacy-to-blocks';
import { assetKey } from './load-stored-assets';
import { blockLabel, normalizeGroups, validateBlocks, WIDGET_LABELS, type StudioBlock } from './studio-blocks';
import { buildStudioInitial } from './studio-initial';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

export interface OriginDesign {
  config: TemplateConfigV1;
  files: ReadonlyMap<string, StudioAssetItem>;
}

export interface OriginChanges {
  /** Parts that differ from the origin. */
  blocks: ReadonlySet<string>;
  /** Parts the origin does not have. */
  added: ReadonlySet<string>;
  /** Parts of the origin that were deleted. */
  removed: StudioBlock[];
  style: boolean;
  music: boolean;
  any: boolean;
}

export type ResetPart = { kind: 'all' } | { kind: 'style' } | { kind: 'music' } | { kind: 'block'; id: string };

export interface FileChange {
  slot: StudioAssetSlot;
  order: number;
  /** null: the origin has no file here. */
  asset: StudioAssetItem | null;
}

export type ResetPlan = { ok: true; config: TemplateConfigV1; files: FileChange[] } | { ok: false; message: string };

/** `slot:order` to an id of the file there. */
type FileIds = ReadonlyMap<string, string>;
type FilePosition = Pick<FileChange, 'slot' | 'order'>;

const MUSIC: FilePosition = { slot: 'music', order: 0 };
const blocksOf = (config: TemplateConfigV1): StudioBlock[] => config.blocks ?? [];

// ── Comparing ──

/** For these, false says the same as absent. */
const OFF_BY_DEFAULT = new Set(['hidden', 'locked', 'flipX', 'flipY', 'startHidden', 'autoplayOnOpen']);

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, v]) => v !== undefined && !(v === false && OFF_BY_DEFAULT.has(key)))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, v]) => [key, sorted(v)]),
  );
}

// Blocks keep their identity until they are edited, so only edited ones are written out again.
const texts = new WeakMap<object, string>();
function textOf(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? '';
  let text = texts.get(value);
  if (text === undefined) {
    text = JSON.stringify(sorted(value));
    texts.set(value, text);
  }
  return text;
}
const same = (a: unknown, b: unknown): boolean => textOf(a) === textOf(b);
const sameMusic = (a: TemplateConfigV1, b: TemplateConfigV1): boolean => same(a.music ?? {}, b.music ?? {});

/** Every position whose file this part shows. */
function filesShownBy(block: StudioBlock): FilePosition[] {
  const shown = new Map<string, FilePosition>();
  const add = (slot: StudioAssetSlot, order: number | undefined) => {
    if (order !== undefined) shown.set(assetKey(slot, order), { slot, order });
  };
  const addVideo = (order: number | undefined) => {
    add('video', order);
    add('videoPoster', order);
  };
  const { background } = block;
  // Without a background of its own the cover shows the background file of the design.
  if (block.kind === 'cover' && (background?.type ?? 'none') === 'none') add('background', 0);
  if (background?.type === 'image') add('image', background.imageAssetOrder);
  if (background?.type === 'video') addVideo(background.videoAssetOrder);
  for (const element of block.elements) {
    add('image', element.imageAssetOrder);
    for (const order of element.sampleImageOrders ?? []) add('image', order);
    if (element.kind === 'video') addVideo(element.videoAssetOrder);
    if (element.kind === 'ornament' && !element.libraryKey) add('ornament', element.assetOrder);
  }
  return [...shown.values()];
}

const sameFile = (files: FileIds, origin: OriginDesign, { slot, order }: FilePosition): boolean =>
  files.get(assetKey(slot, order)) === origin.files.get(assetKey(slot, order))?.id;

/** What only a reset of the whole design puts back. */
const restOf = ({ layout, backgroundMedia, animatedLayers }: TemplateConfigV1) => ({ layout, backgroundMedia, animatedLayers });

export function originChanges(rawConfig: TemplateConfigV1, files: FileIds, origin: OriginDesign): OriginChanges {
  const config = normalizeGroups(rawConfig);
  const originBlocks = new Map(blocksOf(origin.config).map((b) => [b.id, b]));
  const changed = new Set<string>();
  const added = new Set<string>();
  for (const block of blocksOf(config)) {
    const from = originBlocks.get(block.id);
    if (!from) added.add(block.id);
    else if (
      !same(block, from) ||
      (block.kind === 'cover' && !same(config.entrance, origin.config.entrance)) ||
      !filesShownBy(from).every((at) => sameFile(files, origin, at))
    ) {
      changed.add(block.id);
    }
  }
  const present = new Set(blocksOf(config).map((b) => b.id));
  const removed = blocksOf(origin.config).filter((b) => !present.has(b.id));
  const style = !same(config.theme, origin.config.theme) || !same(config.typography, origin.config.typography);
  const music = !sameMusic(config, origin.config) || !sameFile(files, origin, MUSIC);
  const moved = blocksOf(config).some((b, i) => blocksOf(origin.config)[i]?.id !== b.id);
  return {
    blocks: changed,
    added,
    removed,
    style,
    music,
    any:
      changed.size + added.size + removed.length > 0 ||
      style ||
      music ||
      moved ||
      !same(restOf(config), restOf(origin.config)),
  };
}

// ── The origin ──

/**
 * Converting the old format gives parts and elements random ids, so the origin takes the ids of the
 * design that was opened: parts by kind, elements by id, else by label and kind.
 */
function withIdsOf(config: TemplateConfigV1, opened: TemplateConfigV1): TemplateConfigV1 {
  const free = [...blocksOf(opened)];
  const take = <T>(list: T[], ...tests: Array<(item: T) => boolean>): T | undefined => {
    for (const matches of tests) {
      const at = list.findIndex(matches);
      if (at >= 0) return list.splice(at, 1)[0];
    }
    return undefined;
  };
  return {
    ...config,
    blocks: blocksOf(config).map((block) => {
      const twin = take(free, (b) => b.kind === block.kind && b.label === block.label, (b) => b.kind === block.kind);
      if (!twin) return block;
      const kept = new Set(block.elements.map((e) => e.id));
      const others = twin.elements.filter((e) => !kept.has(e.id));
      const known = new Set(twin.elements.map((e) => e.id));
      const elements = block.elements.map((element): CanvasElement => {
        if (known.has(element.id)) return element;
        const match = take(others, (e) => e.label === element.label && e.kind === element.kind);
        return match ? { ...element, id: match.id } : element;
      });
      return { ...block, id: twin.id, elements };
    }),
  };
}

/** `opened`: the design as the studio opened it. */
export function buildOrigin(
  stored: { config: TemplateConfigV1; assets: readonly StudioAssetItem[] },
  opened: TemplateConfigV1,
): OriginDesign {
  const converted = normalizeGroups(buildStudioInitial('edit', 'Asal', stored.config).editing.config);
  return {
    config: isBlocksConfig(stored.config) ? converted : withIdsOf(converted, opened),
    files: new Map(stored.assets.map((a) => [assetKey(a.slot, a.order), a])),
  };
}

// ── Putting back ──

const FILE_NAMES: Record<StudioAssetSlot, string> = {
  thumbnail: 'Gambar katalog',
  background: 'Latar',
  ornament: 'Hiasan',
  image: 'Foto',
  music: 'Lagu',
  video: 'Video',
  videoPoster: 'Video',
};

function putBlockBack(config: TemplateConfigV1, origin: OriginDesign, block: StudioBlock): StudioBlock[] {
  const blocks = blocksOf(config);
  if (blocks.some((b) => b.id === block.id)) return blocks.map((b) => (b.id === block.id ? block : b));
  const originBlocks = blocksOf(origin.config);
  const isPopup = block.kind === 'popup';
  // After the nearest part that came before it; popups stay behind all other parts.
  const before = originBlocks
    .slice(0, originBlocks.indexOf(block))
    .filter((b) => (b.kind === 'popup') === isPopup)
    .map((b) => b.id);
  const after = blocks.findLastIndex((b) => before.includes(b.id));
  const lastFlow = blocks.findLastIndex((b) => b.kind !== 'popup');
  const at = (after >= 0 ? after : isPopup ? lastFlow : 0) + 1;
  return [...blocks.slice(0, at), block, ...blocks.slice(at)];
}

function widgetElsewhere(block: StudioBlock, others: readonly StudioBlock[]): string | null {
  const key = (e: CanvasElement) => (e.kind !== 'widget' ? undefined : e.widgetKey === 'rsvpQr' ? 'rsvp' : e.widgetKey);
  for (const element of block.elements) {
    const widget = key(element);
    const owner = widget && others.find((b) => b.elements.some((e) => key(e) === widget));
    if (widget && owner) return `${WIDGET_LABELS[widget]} sekarang ada di bagian “${blockLabel(owner)}”. Hapus dulu dari sana.`;
  }
  return null;
}

/**
 * The design with one part, or all of it, as it started. The config is always a new object, so the
 * reset is a step in the history even when only a file changes.
 */
export function planReset(config: TemplateConfigV1, files: FileIds, origin: OriginDesign, part: ResetPart): ResetPlan {
  const changesOf = (positions: readonly FilePosition[]): FileChange[] =>
    positions
      .filter((at) => !sameFile(files, origin, at))
      .map(({ slot, order }) => ({ slot, order, asset: origin.files.get(assetKey(slot, order)) ?? null }));

  if (part.kind === 'style') {
    const { theme, typography } = origin.config;
    return { ok: true, config: { ...config, theme, typography }, files: [] };
  }
  if (part.kind === 'music') {
    return { ok: true, config: { ...config, music: origin.config.music }, files: changesOf([MUSIC]) };
  }
  if (part.kind === 'all') {
    const stored = [...origin.files.values()].filter((a) => a.slot !== 'thumbnail');
    const positions = new Map<string, FilePosition>();
    for (const at of [...stored, ...blocksOf(origin.config).flatMap(filesShownBy), MUSIC]) {
      positions.set(assetKey(at.slot, at.order), at);
    }
    const { sampleData, catalogMeta } = config;
    return { ok: true, config: { ...origin.config, sampleData, catalogMeta }, files: changesOf([...positions.values()]) };
  }

  const block = blocksOf(origin.config).find((b) => b.id === part.id);
  if (!block) return { ok: false, message: 'Bagian ini tidak ada di desain asal.' };
  const others = blocksOf(config).filter((b) => b.id !== block.id);
  const taken = widgetElsewhere(block, others);
  if (taken) return { ok: false, message: taken };

  const changes = changesOf(filesShownBy(block));
  for (const { slot, order } of changes) {
    const owner = others.find((b) => filesShownBy(b).some((at) => at.slot === slot && at.order === order));
    if (owner) {
      return {
        ok: false,
        message: `${FILE_NAMES[slot]} ${order + 1} sekarang dipakai bagian “${blockLabel(owner)}” dengan berkas lain. Ganti atau hapus dulu di sana.`,
      };
    }
  }

  const next = normalizeGroups({
    ...config,
    ...(block.kind === 'cover' ? { entrance: origin.config.entrance } : {}),
    blocks: putBlockBack(config, origin, block),
  });
  const known = new Set(validateBlocks(config));
  const problem = validateBlocks(next).find((message) => !known.has(message));
  if (problem) return { ok: false, message: `Bagian ini belum bisa dikembalikan. ${problem}.` };
  return { ok: true, config: next, files: changes };
}
