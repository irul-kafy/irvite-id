/** Panggung 3D: studio operations and rules on blocks and elements. The maths lives in `scene-math.ts`. */

import type { CanvasElement, CanvasElementKind, TemplateConfigV1 } from './template-studio-model';
import { BLOCK_LIMITS, blockLabel, estimateFlowHeightPx, type StudioBlock } from './studio-blocks';
import { isFixedLayerElement } from './nav-music-rules';
import {
  SCENE_LIMITS,
  cameraGap,
  createCamera,
  layerState,
  normalizeBlockScene,
  usablePassAt,
  type BlockScene,
  type ElementScene,
} from './scene-math';

export * from './scene-math';

/** Kinds that get a depth on their own; text and controls stay stuck to the screen. */
const DEPTH_KINDS: ReadonlySet<CanvasElementKind> = new Set<CanvasElementKind>(['photoFrame', 'ornament', 'shape', 'video']);
const PICTURE_KINDS: ReadonlySet<CanvasElementKind> = new Set<CanvasElementKind>(['photoFrame', 'ornament', 'video']);
/** `passAt` of the nearest and the farthest picture when a scene is switched on. */
const NEAR_PASS = 30;
const FAR_PASS = 400;
/** More pictures than this on screen at once gets slow on a cheap phone. */
const MAX_PICTURES_AT_ONCE = 16;

const isFree = (el: CanvasElement): boolean => (el.positionMode ?? 'free') === 'free';

/** Elements that may carry scene settings. */
export function canHaveElementScene(el: CanvasElement): boolean {
  return isFree(el) && !isFixedLayerElement(el);
}

/** Blocks that can become a scene (the cover has its own opening effect, popups do not scroll). */
export function canBeScene(block: Pick<StudioBlock, 'kind'>): boolean {
  return block.kind !== 'cover' && block.kind !== 'popup';
}

export function sceneCount(config: TemplateConfigV1): number {
  return (config.blocks ?? []).filter((b) => b.scene !== undefined).length;
}

/** Switch a block to a scene: one screen tall, pictures get their depth from the layer order. */
export function enableScene(block: StudioBlock): StudioBlock {
  const pictures = block.elements
    .map((el, index) => ({ el, index }))
    .filter(({ el }) => canHaveElementScene(el) && DEPTH_KINDS.has(el.kind))
    .sort((a, b) => a.el.zIndex - b.el.zIndex || a.index - b.index);
  const depth = new Map(
    pictures.map(({ el }, i) => {
      const t = pictures.length === 1 ? 0.5 : i / (pictures.length - 1);
      return [el.id, Math.round(FAR_PASS * (NEAR_PASS / FAR_PASS) ** t)] as const;
    }),
  );
  return {
    ...block,
    height: { mode: 'screen' },
    scene: block.scene ?? normalizeBlockScene({}),
    elements: block.elements.map((el) => {
      const passAt = depth.get(el.id);
      return passAt === undefined || el.scene ? el : { ...el, scene: { at: 0, passAt } };
    }),
  };
}

function withoutElementScene(el: CanvasElement): CanvasElement {
  if (!('scene' in el)) return el;
  const copy = { ...el };
  delete copy.scene;
  return copy;
}

export function disableScene(block: StudioBlock): StudioBlock {
  const copy: StudioBlock = { ...block, elements: block.elements.map(withoutElementScene) };
  delete copy.scene;
  return copy;
}

/** Highest layer number an element may have. */
const FRONT_Z = 30;

/** Scene settings for an element added while the timeline stands at `at`: it shows up right there. */
export function sceneForNewElement(el: CanvasElement, block: StudioBlock | undefined, at: number): CanvasElement {
  if (!block?.scene || !canHaveElementScene(el)) return el;
  const point = Math.round(Math.min(100, Math.max(0, at)));
  const from = point > 2 ? { from: point - 2 } : {};
  // In front of the scenery, which usually fills the screen.
  const top = block.elements.reduce((max, other) => Math.max(max, other.zIndex + 1), el.zIndex);
  const placed = { ...el, zIndex: Math.min(FRONT_Z, top) };
  if (DEPTH_KINDS.has(el.kind)) {
    return { ...placed, scene: { at: point, passAt: usablePassAt(point, point + 40, block.scene.holds), ...from } };
  }
  return point > 2 ? { ...placed, scene: { at: point, ...from } } : placed;
}

/**
 * Drops scene settings that do not apply: a block that is no longer one screen tall, a fourth scene, or an
 * element moved, pasted or switched to where there is no scene. Also keeps every layer passable after a stop
 * changed. Returns the same config when all is well.
 */
export function normalizeScenes(config: TemplateConfigV1): TemplateConfigV1 {
  const runs = config.layoutMode === 'blocks' && config.renderRevision === 2;
  let scenes = 0;
  let changed = false;
  const blocks = (config.blocks ?? []).map((block) => {
    const keep = Boolean(block.scene) && runs && canBeScene(block) && block.height.mode === 'screen' && scenes < SCENE_LIMITS.maxScenes;
    if (keep) scenes += 1;
    const fit = (el: CanvasElement): CanvasElement => {
      if (!keep || !el.scene || !canHaveElementScene(el)) return withoutElementScene(el);
      const { at, passAt } = el.scene;
      if (passAt === undefined) return el;
      // A longer stop can leave the camera no room to fly past a near layer.
      const usable = usablePassAt(at, passAt, block.scene?.holds);
      return usable === passAt ? el : { ...el, scene: { ...el.scene, passAt: usable } };
    };
    const elements = block.elements.map(fit);
    const same = elements.every((el, i) => el === block.elements[i]);
    if ((keep || !('scene' in block)) && same) return block;
    changed = true;
    return keep ? { ...block, elements } : disableScene(block);
  });
  return changed ? { ...config, blocks } : config;
}

// ── Rules (the API refuses the same things) ──

const inRange = (v: unknown, min: number, max: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function blockSceneValid(scene: BlockScene): boolean {
  const L = SCENE_LIMITS;
  const holds = scene.holds ?? [];
  return (
    Number.isInteger(scene.screens) &&
    inRange(scene.screens, L.screensMin, L.screensMax) &&
    inRange(scene.horizonPct, L.horizonMin, L.horizonMax) &&
    inRange(scene.tilt, 0, 100) &&
    holds.length <= L.maxHolds &&
    holds.every((h, i) => inRange(h.from, 0, 100) && inRange(h.to, 0, 100) && h.to > h.from && h.from >= (holds[i - 1]?.to ?? 0))
  );
}

function elementSceneValid(scene: ElementScene, holds: BlockScene['holds']): boolean {
  if (!inRange(scene.at, 0, 100)) return false;
  if (scene.passAt !== undefined) {
    if (!inRange(scene.passAt, 0, SCENE_LIMITS.passMax) || cameraGap(scene.at, scene.passAt, holds) < SCENE_LIMITS.minGap) return false;
  }
  if (scene.from !== undefined && !inRange(scene.from, 0, 100)) return false;
  if (scene.to !== undefined && (!inRange(scene.to, 0, 100) || scene.to <= (scene.from ?? 0))) return false;
  if (scene.open) {
    const { from, to } = scene.open;
    if (!inRange(from, 0, 100) || !inRange(to, 0, 100) || to <= from) return false;
  }
  return true;
}

export function sceneErrors(config: TemplateConfigV1): string[] {
  const errors: string[] = [];
  if (sceneCount(config) > SCENE_LIMITS.maxScenes) errors.push(`Maksimal ${SCENE_LIMITS.maxScenes} Panggung 3D`);
  for (const block of config.blocks ?? []) {
    if (!block.scene) {
      if (block.elements.some((el) => el.scene)) errors.push(`Bagian "${blockLabel(block)}" punya elemen 3D tanpa Panggung 3D`);
      continue;
    }
    if (config.renderRevision !== 2 || !canBeScene(block) || block.height.mode !== 'screen') {
      errors.push(`Bagian "${blockLabel(block)}" tidak bisa memakai Panggung 3D`);
      continue;
    }
    if (!blockSceneValid(block.scene)) {
      errors.push(`Pengaturan Panggung 3D pada bagian "${blockLabel(block)}" tidak valid`);
      continue;
    }
    for (const el of block.elements) {
      if (el.scene && (!canHaveElementScene(el) || !elementSceneValid(el.scene, block.scene.holds))) {
        errors.push(`Pengaturan 3D pada elemen "${el.label}" tidak valid`);
      }
    }
  }
  return errors;
}

/** Non-blocking readiness warnings for scenes. */
export function sceneWarnings(config: TemplateConfigV1): string[] {
  const out: string[] = [];
  for (const block of config.blocks ?? []) {
    if (!block.scene || block.hidden) continue;
    const cam = createCamera(block.scene.holds);
    const shown = block.elements.filter((el) => !el.hidden && canHaveElementScene(el));
    const seen = new Set<string>();
    let most = 0;
    for (let s = 0; s <= 100; s++) {
      let pictures = 0;
      for (const el of shown) {
        if (!layerState(el.scene, cam, s).visible) continue;
        seen.add(el.id);
        if (PICTURE_KINDS.has(el.kind)) pictures += 1;
      }
      most = Math.max(most, pictures);
    }
    const name = blockLabel(block);
    if (most > MAX_PICTURES_AT_ONCE) {
      out.push(`Panggung "${name}" menampilkan ${most} gambar bersamaan, bisa tersendat di HP biasa`);
    }
    if (estimateFlowHeightPx(block) > BLOCK_LIMITS.refHeight) {
      out.push(`Isi panggung "${name}" lebih tinggi dari satu layar, bagian bawahnya terpotong`);
    }
    for (const el of shown) if (!seen.has(el.id)) out.push(`Elemen "${el.label}" tidak pernah tampil di panggung "${name}"`);
  }
  return out;
}
