/**
 * Studio reducer — pure state layer for the full-screen Template Studio.
 * Content changes push undo history; selection/view changes do not.
 */

import type { CanvasElement, CanvasWidgetKey, EditorSnapshot, TemplateConfigV1 } from './template-studio-model';
import {
  BLOCK_LIMITS,
  addBlock,
  addElementToBlock,
  clampPosition,
  designHeightOfBlock,
  duplicateBlock,
  eventDetailsOptional,
  remapToggleTargets,
  duplicateElementInBlock,
  findBlockOfElement,
  moveBlock,
  newId,
  normalizeGroups,
  removeBlock,
  removeElementFromBlock,
  setElementPositionMode,
  updateBlock,
  updateElementInBlock,
  widgetsInUse,
  type StudioBlock,
  type StudioBlockKind,
} from './studio-blocks';
import { createElementPreset } from './element-presets';
import { clampMusicWidth } from './nav-music-rules';
import { normalizeScenes } from './scene';

export const HISTORY_CAP = 100;

export interface StudioState {
  snapshot: EditorSnapshot;
  past: EditorSnapshot[];
  future: EditorSnapshot[];
  selectedBlockId: string | null;
  /** Primary selected element (always synced to selectedElementIds[0] ?? null). */
  selectedElementId: string | null;
  /** All selected elements in selectedBlockId (Fase C1.2 multi-select & C1.4 groups). */
  selectedElementIds: string[];
  /** Fase C1.10: locks move/resize/rotate/nudge across canvas while keeping content/style editable. */
  layoutLocked: boolean;
  focus: 'cover' | 'page';
  device: 'mobile' | 'desktop';
  /** Key of the current updateElement merge run, if any. */
  mergeKey?: string | null;
}

export type StudioAction =
  | { type: 'load'; snapshot: EditorSnapshot }
  | { type: 'rename'; name: string }
  | { type: 'selectBlock'; blockId: string | null }
  | { type: 'selectElement'; blockId: string; elementId: string; memberOnly?: boolean }
  | { type: 'selectElements'; blockId: string; elementIds: string[] }
  | { type: 'toggleSelectElement'; blockId: string; elementId: string; memberOnly?: boolean }
  | { type: 'clearSelection' }
  | { type: 'addBlock'; kind: StudioBlockKind; afterBlockId?: string }
  | { type: 'duplicateBlock'; blockId: string }
  | { type: 'removeBlock'; blockId: string }
  | { type: 'moveBlock'; blockId: string; toIndex: number }
  | {
      type: 'updateBlock';
      blockId: string;
      patch: Partial<Omit<StudioBlock, 'id' | 'kind' | 'elements'>>;
      /** Same key as the previous update (slider drag) merges into one undo step. */
      mergeKey?: string;
    }
  | { type: 'addElement'; element: CanvasElement; blockId?: string }
  | { type: 'pasteElements'; elements: CanvasElement[]; blockId?: string }
  | {
      type: 'updateElement';
      blockId: string;
      elementId: string;
      patch: Partial<CanvasElement>;
      mergeKey?: string;
      /** Came from the preview iframe: applied only to free, unlocked elements while the layout is unlocked. */
      fromPreview?: boolean;
    }
  | {
      type: 'updateElements';
      blockId: string;
      patches: Array<{ elementId: string; patch: Partial<CanvasElement> }>;
      mergeKey?: string;
      fromPreview?: boolean;
    }
  | { type: 'setElementsOrder'; blockId: string; elements: CanvasElement[] }
  | { type: 'toggleHidden'; elementId: string; blockId?: string }
  | { type: 'toggleLocked'; elementId: string; blockId?: string }
  | { type: 'removeElement'; blockId?: string; elementId?: string }
  | { type: 'duplicateElement' }
  | { type: 'groupSelection' }
  | { type: 'ungroupSelection' }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'setPositionMode'; mode: 'free' | 'flow' | 'sticky' }
  | { type: 'toggleLayoutLock'; locked?: boolean }
  | { type: 'updateConfig'; recipe: (c: TemplateConfigV1) => TemplateConfigV1 }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'setFocus'; focus: 'cover' | 'page' }
  | { type: 'setDevice'; device: 'mobile' | 'desktop' };

export function createStudioState(snapshot: EditorSnapshot): StudioState {
  return {
    snapshot,
    past: [],
    future: [],
    selectedBlockId: null,
    selectedElementId: null,
    selectedElementIds: [],
    layoutLocked: false,
    focus: 'page',
    device: 'mobile',
    mergeKey: null,
  };
}

/**
 * Element move/resize/rotate from the preview. The preview posts one transform per gesture
 * (on pointer-up), so every drag is its own undo step: no mergeKey.
 */
export function previewTransformAction(
  blockId: string,
  elementId: string,
  patch: Partial<CanvasElement>,
): StudioAction {
  return { type: 'updateElement', blockId, elementId, patch, fromPreview: true };
}

/**
 * Preview transforms are untrusted input and may arrive after the user locked the layout
 * mid-drag: keep only patches for free, unlocked elements, and none while the layout is locked.
 */
function previewPatchesAllowed(
  state: StudioState,
  blockId: string,
  patches: ReadonlyArray<{ elementId: string; patch: Partial<CanvasElement> }>,
): Array<{ elementId: string; patch: Partial<CanvasElement> }> {
  if (state.layoutLocked) return [];
  const block = blocksOf(state.snapshot.config).find((b) => b.id === blockId);
  if (!block) return [];
  const movable = new Set(block.elements.filter((e) => isFree(e) && !e.locked).map((e) => e.id));
  return patches.filter((p) => movable.has(p.elementId));
}

/**
 * Where a paste lands (explicit block, else the selected block, else the first content block)
 * and which elements fit under the block/total limits.
 */
export function pasteResult(
  config: TemplateConfigV1,
  selectedBlockId: string | null,
  elements: readonly CanvasElement[],
  blockId?: string,
): { targetId: string | null; config: TemplateConfigV1; addedIds: string[] } {
  const blocks = blocksOf(config);
  const targetId = blockId ?? selectedBlockId ?? (blocks.find((b) => b.kind !== 'cover') ?? blocks[0])?.id ?? null;
  if (!targetId) return { targetId: null, config, addedIds: [] };
  let next = config;
  const addedIds: string[] = [];
  for (const el of elements) {
    const after = addElementToBlock(next, targetId, el);
    if (after !== next) {
      next = after;
      addedIds.push(el.id);
    }
  }
  return { targetId, config: next, addedIds };
}

const blocksOf = (c: TemplateConfigV1): StudioBlock[] => c.blocks ?? [];

/** Position, size and transform fields that a per-element lock freezes. */
const LOCKED_GEOMETRY_KEYS = ['x', 'y', 'width', 'heightPx', 'rotation', 'flipX', 'flipY'] as const;

/**
 * A locked element keeps its geometry whatever path the patch came from (inspector fields,
 * align/distribute, paste style). Content and style still apply. A patch that unlocks the
 * element in the same step is left alone. Returns null when nothing is left to apply.
 */
function stripLockedGeometry(
  block: StudioBlock | undefined,
  elementId: string,
  patch: Partial<CanvasElement>,
): Partial<CanvasElement> | null {
  const target = block?.elements.find((e) => e.id === elementId);
  if (!target?.locked || patch.locked === false) return patch;
  let next: Partial<CanvasElement> | null = null;
  for (const key of LOCKED_GEOMETRY_KEYS) {
    if (key in patch) {
      next ??= { ...patch };
      delete next[key];
    }
  }
  if (!next) return patch;
  return Object.keys(next).length > 0 ? next : null;
}

function lockSafePatches(
  config: TemplateConfigV1,
  blockId: string,
  patches: ReadonlyArray<{ elementId: string; patch: Partial<CanvasElement> }>,
): Array<{ elementId: string; patch: Partial<CanvasElement> }> {
  const block = blocksOf(config).find((b) => b.id === blockId);
  const out: Array<{ elementId: string; patch: Partial<CanvasElement> }> = [];
  for (const item of patches) {
    const patch = stripLockedGeometry(block, item.elementId, item.patch);
    if (patch) out.push(patch === item.patch ? item : { elementId: item.elementId, patch });
  }
  return out;
}
const isFree = (el: CanvasElement): boolean => (el.positionMode ?? 'free') === 'free';

function focusOf(config: TemplateConfigV1, blockId: string | null): 'cover' | 'page' | null {
  const block = blocksOf(config).find((b) => b.id === blockId);
  if (!block) return null;
  return block.kind === 'cover' ? 'cover' : 'page';
}

function expandGroupIds(block: StudioBlock, elementId: string, memberOnly?: boolean): string[] {
  const target = block.elements.find((e) => e.id === elementId);
  if (!target) return [];
  if (memberOnly || !target.groupId || !isFree(target)) return [target.id];
  const members = block.elements
    .filter((e) => e.groupId === target.groupId && isFree(e))
    .map((e) => e.id);
  if (members.length <= 1) return [target.id];
  return [target.id, ...members.filter((id) => id !== target.id)];
}

/** Drop selection ids that no longer exist in the config and keep selectedElementId synced. */
function validSelection(state: StudioState, config: TemplateConfigV1): StudioState {
  const blocks = blocksOf(config);
  let { selectedBlockId, selectedElementIds } = state;
  if (selectedBlockId && !blocks.some((b) => b.id === selectedBlockId)) {
    selectedBlockId = null;
    selectedElementIds = [];
  }
  const block = selectedBlockId ? blocks.find((b) => b.id === selectedBlockId) : undefined;
  if (selectedElementIds.length > 0) {
    if (block) {
      const present = new Set(block.elements.map((e) => e.id));
      selectedElementIds = selectedElementIds.filter((id) => present.has(id));
    } else {
      const owner = findBlockOfElement(config, selectedElementIds[0]!);
      if (!owner) {
        selectedElementIds = [];
      } else {
        selectedBlockId = owner.id;
        const present = new Set(owner.elements.map((e) => e.id));
        selectedElementIds = selectedElementIds.filter((id) => present.has(id));
      }
    }
  }
  const selectedElementId = selectedElementIds[0] ?? null;
  if (
    selectedBlockId === state.selectedBlockId &&
    selectedElementId === state.selectedElementId &&
    selectedElementIds.length === state.selectedElementIds.length &&
    selectedElementIds.every((id, i) => id === state.selectedElementIds[i])
  ) {
    return state;
  }
  return { ...state, selectedBlockId, selectedElementId, selectedElementIds };
}

/** Apply a content change; identical config means no change and no history. */
function commit(state: StudioState, snapshot: EditorSnapshot, extra: Partial<StudioState> = {}): StudioState {
  if (snapshot.config === state.snapshot.config && snapshot.name === state.snapshot.name) return state;
  // Deletes, mode switches and regrouping can leave a one-member group behind: dissolve it.
  const normalized = normalizeScenes(normalizeGroups(snapshot.config));
  if (normalized !== snapshot.config) snapshot = { ...snapshot, config: normalized };
  const past = [...state.past, state.snapshot];
  if (past.length > HISTORY_CAP) past.splice(0, past.length - HISTORY_CAP);
  return validSelection({ ...state, ...extra, snapshot, past, future: [] }, snapshot.config);
}

function commitConfig(state: StudioState, config: TemplateConfigV1, extra: Partial<StudioState> = {}): StudioState {
  if (config === state.snapshot.config) return state;
  return commit(state, { ...state.snapshot, config }, extra);
}

/** Commit, or replace the current snapshot when continuing the same merge run. */
function commitMergeable(state: StudioState, next: TemplateConfigV1, mergeKey?: string): StudioState {
  if (next === state.snapshot.config) return state;
  const key = mergeKey || null;
  if (key && state.mergeKey === key && state.past.length > 0) {
    const normalized = normalizeScenes(normalizeGroups(next));
    return validSelection({ ...state, snapshot: { ...state.snapshot, config: normalized } }, normalized);
  }
  return commitConfig(state, next, { mergeKey: key });
}

function selectedElement(state: StudioState): { block: StudioBlock; element: CanvasElement } | null {
  const { selectedBlockId, selectedElementId } = state;
  if (!selectedElementId) return null;
  const block = blocksOf(state.snapshot.config).find((b) => b.id === selectedBlockId);
  const element = block?.elements.find((e) => e.id === selectedElementId);
  return block && element ? { block, element } : null;
}

function selectedElementsList(state: StudioState): { block: StudioBlock; elements: CanvasElement[] } | null {
  if (!state.selectedBlockId || state.selectedElementIds.length === 0) return null;
  const block = blocksOf(state.snapshot.config).find((b) => b.id === state.selectedBlockId);
  if (!block) return null;
  const idSet = new Set(state.selectedElementIds);
  const elements = block.elements.filter((e) => idSet.has(e.id));
  return elements.length > 0 ? { block, elements } : null;
}

/** The eventDetails widget is required content on revision 1: it can only be deleted when `eventDetailsIsOptional`. */
export function canRemoveElement(
  element: Pick<CanvasElement, 'kind' | 'widgetKey'>,
  eventDetailsIsOptional = false,
): boolean {
  if (eventDetailsIsOptional) return true;
  return !(element.kind === 'widget' && element.widgetKey === 'eventDetails');
}

export function addBlockAllowed(config: TemplateConfigV1, kind: StudioBlockKind): boolean {
  const blocks = blocksOf(config);
  if (blocks.length >= BLOCK_LIMITS.maxBlocks) return false;
  if (kind === 'popup' && blocks.filter((b) => b.kind === 'popup').length >= BLOCK_LIMITS.maxPopupBlocks) return false;
  if (kind === 'cover' || kind === 'eventDetails') {
    if (blocks.some((b) => b.kind === kind)) return false;
  }
  const widgetOfKind: Partial<Record<StudioBlockKind, CanvasWidgetKey>> = {
    countdown: 'countdown',
    gallery: 'gallery',
    rsvp: 'rsvp',
    guestQr: 'guestQr',
    gift: 'gift',
    wishes: 'wishes',
    location: 'map',
  };
  const widget = widgetOfKind[kind];
  if (widget && [...widgetsInUse(config)].some((w) => w === widget)) return false;
  return true;
}

function applyElementPatches(
  config: TemplateConfigV1,
  blockId: string,
  patches: ReadonlyArray<{ elementId: string; patch: Partial<CanvasElement> }>,
): TemplateConfigV1 {
  if (patches.length === 0) return config;
  const patchMap = new Map<string, Partial<CanvasElement>>();
  for (const item of patches) {
    const prev = patchMap.get(item.elementId);
    patchMap.set(item.elementId, prev ? { ...prev, ...item.patch } : item.patch);
  }
  let changed = false;
  const nextBlocks = blocksOf(config).map((b) => {
    if (b.id !== blockId) return b;
    const nextEls = b.elements.map((e) => {
      const p = patchMap.get(e.id);
      if (!p) return e;
      changed = true;
      return { ...e, ...clampMusicWidth(e, p), id: e.id };
    });
    return changed ? { ...b, elements: nextEls } : b;
  });
  return changed ? { ...config, blocks: nextBlocks } : config;
}

function reduce(state: StudioState, action: StudioAction): StudioState {
  const config = state.snapshot.config;
  switch (action.type) {
    case 'load':
      return createStudioState(action.snapshot);

    case 'rename':
      return commit(state, { ...state.snapshot, name: action.name });

    case 'selectBlock': {
      const focus = focusOf(config, action.blockId) ?? state.focus;
      return {
        ...state,
        selectedBlockId: action.blockId,
        selectedElementId: null,
        selectedElementIds: [],
        focus,
      };
    }

    case 'selectElement': {
      const block = blocksOf(config).find((b) => b.id === action.blockId);
      if (!block) return state;
      const expanded = expandGroupIds(block, action.elementId, action.memberOnly);
      if (expanded.length === 0) return state;
      return {
        ...state,
        selectedBlockId: block.id,
        selectedElementId: expanded[0]!,
        selectedElementIds: expanded,
        focus: block.kind === 'cover' ? 'cover' : 'page',
      };
    }

    case 'selectElements': {
      const block = blocksOf(config).find((b) => b.id === action.blockId);
      if (!block) return state;
      const byId = new Map(block.elements.map((e) => [e.id, e]));
      const deduped: string[] = [];
      for (const rawId of action.elementIds) {
        const el = byId.get(rawId);
        if (!el || deduped.includes(el.id)) continue;
        // Multi-selection only includes free elements (single selection can include any element).
        if (action.elementIds.length > 1 && !isFree(el)) continue;
        deduped.push(el.id);
      }
      return {
        ...state,
        selectedBlockId: block.id,
        selectedElementId: deduped[0] ?? null,
        selectedElementIds: deduped,
        focus: block.kind === 'cover' ? 'cover' : 'page',
      };
    }

    case 'toggleSelectElement': {
      const block = blocksOf(config).find((b) => b.id === action.blockId);
      const target = block?.elements.find((e) => e.id === action.elementId);
      if (!block || !target) return state;

      const focus = block.kind === 'cover' ? 'cover' : 'page';
      // Flow elements never participate in multi-select (spec §11.4): select them singly.
      if (!isFree(target)) {
        return {
          ...state,
          selectedBlockId: block.id,
          selectedElementId: target.id,
          selectedElementIds: [target.id],
          focus,
        };
      }

      const targetIds = expandGroupIds(block, target.id, action.memberOnly);
      // Starting fresh if different block or existing selection contains a non-free element.
      const existingFreeIds =
        state.selectedBlockId === block.id
          ? state.selectedElementIds.filter((id) => {
              const found = block.elements.find((e) => e.id === id);
              return found ? isFree(found) : false;
            })
          : [];

      const alreadySelected = targetIds.every((id) => existingFreeIds.includes(id));
      const nextIds = alreadySelected
        ? existingFreeIds.filter((id) => !targetIds.includes(id))
        : [...existingFreeIds, ...targetIds.filter((id) => !existingFreeIds.includes(id))];

      return {
        ...state,
        selectedBlockId: block.id,
        selectedElementId: nextIds[0] ?? null,
        selectedElementIds: nextIds,
        focus,
      };
    }

    case 'clearSelection':
      if (!state.selectedBlockId && !state.selectedElementId && state.selectedElementIds.length === 0) {
        return state;
      }
      return { ...state, selectedBlockId: null, selectedElementId: null, selectedElementIds: [] };

    case 'addBlock': {
      if (!addBlockAllowed(config, action.kind)) return state;
      let res = addBlock(config, action.kind, action.afterBlockId);
      if (action.kind === 'eventDetails' && eventDetailsOptional(config) && !widgetsInUse(config).has('eventDetails')) {
        // Re-added Detail Acara gets its widget back in the same undo step.
        res = {
          ...res,
          config: addElementToBlock(res.config, res.blockId, createElementPreset('eventDetails', config.theme)),
        };
      }
      return commitConfig(state, res.config, {
        selectedBlockId: res.blockId,
        selectedElementId: null,
        selectedElementIds: [],
      });
    }

    case 'duplicateBlock': {
      const res = duplicateBlock(config, action.blockId);
      if (!res.blockId || res.config === config) return state;
      return commitConfig(state, res.config, {
        selectedBlockId: res.blockId,
        selectedElementId: null,
        selectedElementIds: [],
        focus: 'page',
      });
    }

    case 'removeBlock':
      return commitConfig(state, removeBlock(config, action.blockId));

    case 'moveBlock':
      if (!Number.isFinite(action.toIndex)) return state;
      return commitConfig(state, moveBlock(config, action.blockId, action.toIndex));

    case 'updateBlock':
      return commitMergeable(state, updateBlock(config, action.blockId, action.patch), action.mergeKey);

    case 'addElement': {
      const blocks = blocksOf(config);
      const targetId =
        action.blockId ??
        state.selectedBlockId ??
        (blocks.find((b) => b.kind !== 'cover') ?? blocks[0])?.id;
      if (!targetId) return state;
      const next = addElementToBlock(config, targetId, action.element);
      return commitConfig(state, next, {
        selectedBlockId: targetId,
        selectedElementId: action.element.id,
        selectedElementIds: [action.element.id],
      });
    }

    case 'pasteElements': {
      if (action.elements.length === 0) return state;
      const { targetId, config: next, addedIds } = pasteResult(config, state.selectedBlockId, action.elements, action.blockId);
      if (!targetId || addedIds.length === 0) return state;
      return commitConfig(state, next, {
        selectedBlockId: targetId,
        selectedElementId: addedIds[0]!,
        selectedElementIds: addedIds,
        focus: focusOf(next, targetId) ?? state.focus,
      });
    }

    case 'updateElement': {
      if (
        action.fromPreview &&
        previewPatchesAllowed(state, action.blockId, [{ elementId: action.elementId, patch: action.patch }]).length === 0
      ) {
        return state;
      }
      const [safe] = lockSafePatches(config, action.blockId, [{ elementId: action.elementId, patch: action.patch }]);
      if (!safe) return state;
      return commitMergeable(
        state,
        updateElementInBlock(config, action.blockId, action.elementId, safe.patch),
        action.mergeKey,
      );
    }

    case 'updateElements': {
      const allowed = action.fromPreview
        ? previewPatchesAllowed(state, action.blockId, action.patches)
        : action.patches;
      const patches = lockSafePatches(config, action.blockId, allowed);
      return commitMergeable(state, applyElementPatches(config, action.blockId, patches), action.mergeKey);
    }

    case 'setElementsOrder': {
      const block = blocksOf(config).find((b) => b.id === action.blockId);
      if (!block || action.elements.length !== block.elements.length) return state;
      const existingIds = new Set(block.elements.map((e) => e.id));
      const seen = new Set<string>();
      for (const item of action.elements) {
        if (!existingIds.has(item.id) || seen.has(item.id)) return state;
        seen.add(item.id);
      }
      const unchanged = action.elements.every((el, idx) => el === block.elements[idx]);
      if (unchanged) return state;
      const nextBlocks = blocksOf(config).map((b) =>
        b.id === block.id ? { ...b, elements: [...action.elements] } : b,
      );
      return commitConfig(state, { ...config, blocks: nextBlocks });
    }

    case 'toggleHidden': {
      const owner = action.blockId
        ? blocksOf(config).find((b) => b.id === action.blockId)
        : findBlockOfElement(config, action.elementId);
      const target = owner?.elements.find((e) => e.id === action.elementId);
      if (!owner || !target) return state;
      // On revision 1 hiding required content (eventDetails) would drop it for guests just like deleting it.
      if (!target.hidden && !canRemoveElement(target, eventDetailsOptional(config))) return state;
      return commitConfig(
        state,
        updateElementInBlock(config, owner.id, target.id, { hidden: !target.hidden }),
      );
    }

    case 'toggleLocked': {
      const owner = action.blockId
        ? blocksOf(config).find((b) => b.id === action.blockId)
        : findBlockOfElement(config, action.elementId);
      const target = owner?.elements.find((e) => e.id === action.elementId);
      if (!owner || !target) return state;
      return commitConfig(
        state,
        updateElementInBlock(config, owner.id, target.id, { locked: !target.locked }),
      );
    }

    case 'removeElement': {
      if (action.elementId) {
        const owner = action.blockId
          ? blocksOf(config).find((b) => b.id === action.blockId)
          : findBlockOfElement(config, action.elementId);
        const target = owner?.elements.find((e) => e.id === action.elementId);
        if (!owner || !target || !canRemoveElement(target, eventDetailsOptional(config))) return state;
        return commitConfig(state, removeElementFromBlock(config, owner.id, target.id));
      }
      const sel = selectedElementsList(state);
      if (!sel) return state;
      const optional = eventDetailsOptional(config);
      const removable = sel.elements.filter((el) => canRemoveElement(el, optional));
      if (removable.length === 0) return state;
      let next = config;
      for (const el of removable) {
        next = removeElementFromBlock(next, sel.block.id, el.id);
      }
      return commitConfig(state, next, {
        selectedElementId: null,
        selectedElementIds: [],
      });
    }

    case 'duplicateElement': {
      const sel = selectedElementsList(state);
      if (!sel) return state;
      if (sel.elements.length === 1) {
        const res = duplicateElementInBlock(config, sel.block.id, sel.elements[0]!.id);
        if (res.config === config) return state;
        return commitConfig(state, res.config, {
          selectedElementId: res.elementId,
          selectedElementIds: [res.elementId],
        });
      }
      // Multi-duplicate: clone all non-widget elements in one undo step, remapping groupIds.
      const groupRemap = new Map<string, string>();
      const idRemap = new Map<string, string>();
      const copies: CanvasElement[] = [];
      for (const src of sel.elements) {
        if (src.kind === 'widget') continue;
        let nextGroupId = src.groupId;
        if (nextGroupId) {
          const mapped = groupRemap.get(nextGroupId) ?? newId('grp');
          groupRemap.set(nextGroupId, mapped);
          nextGroupId = mapped;
        }
        const copy: CanvasElement = {
          ...src,
          id: newId('el'),
          x: isFree(src) ? clampPosition(src.x + 12) : src.x,
          y: isFree(src) ? clampPosition(src.y + 12) : src.y,
        };
        if (nextGroupId) copy.groupId = nextGroupId;
        else delete copy.groupId;
        idRemap.set(src.id, copy.id);
        copies.push(copy);
      }
      // A toggle target selected together with its trigger points at the copy; only copies are remapped.
      remapToggleTargets(copies, idRemap);
      let next = config;
      const newIds: string[] = [];
      for (const copy of copies) {
        const after = addElementToBlock(next, sel.block.id, copy);
        if (after !== next) {
          next = after;
          newIds.push(copy.id);
        }
      }
      if (newIds.length === 0) return state;
      return commitConfig(state, next, {
        selectedElementId: newIds[0]!,
        selectedElementIds: newIds,
      });
    }

    case 'groupSelection': {
      const sel = selectedElementsList(state);
      if (!sel) return state;
      const freeEls = sel.elements.filter(isFree);
      if (freeEls.length < 2) return state;
      const gid = newId('grp');
      const patches = freeEls.map((e) => ({ elementId: e.id, patch: { groupId: gid } }));
      return commitConfig(state, applyElementPatches(config, sel.block.id, patches));
    }

    case 'ungroupSelection': {
      const sel = selectedElementsList(state);
      if (!sel) return state;
      const groupIds = new Set(
        sel.elements.map((e) => e.groupId).filter((g): g is string => Boolean(g)),
      );
      if (groupIds.size === 0) return state;
      // Clear groupId on every element in the block belonging to any of the selected groups.
      const patches = sel.block.elements
        .filter((e) => e.groupId && groupIds.has(e.groupId))
        .map((e) => ({ elementId: e.id, patch: { groupId: undefined } }));
      if (patches.length === 0) return state;
      return commitConfig(state, applyElementPatches(config, sel.block.id, patches));
    }

    case 'nudge': {
      if (state.layoutLocked) return state;
      if (!Number.isFinite(action.dx) || !Number.isFinite(action.dy)) return state;
      const sel = selectedElementsList(state);
      if (!sel) return state;
      const patches = sel.elements
        .filter((e) => isFree(e) && !e.locked)
        .map((e) => ({
          elementId: e.id,
          patch: { x: clampPosition(e.x + action.dx), y: clampPosition(e.y + action.dy) },
        }));
      if (patches.length === 0) return state;
      return commitConfig(state, applyElementPatches(config, sel.block.id, patches));
    }

    case 'setPositionMode': {
      const sel = selectedElement(state);
      if (!sel) return state;
      if ((sel.element.positionMode ?? 'free') === action.mode) return state;
      const changed = setElementPositionMode(sel.element, action.mode, designHeightOfBlock(sel.block));
      // Moving out of free mode also drops any groupId (flow elements cannot be grouped).
      if (action.mode !== 'free' && changed.groupId) {
        delete changed.groupId;
      }
      return commitConfig(state, updateElementInBlock(config, sel.block.id, sel.element.id, changed));
    }

    case 'toggleLayoutLock': {
      const nextLocked = action.locked ?? !state.layoutLocked;
      return nextLocked === state.layoutLocked ? state : { ...state, layoutLocked: nextLocked };
    }

    case 'updateConfig':
      return commitConfig(state, action.recipe(config));

    case 'undo': {
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      return validSelection(
        { ...state, snapshot: previous, past: state.past.slice(0, -1), future: [state.snapshot, ...state.future] },
        previous.config,
      );
    }

    case 'redo': {
      const next = state.future[0];
      if (!next) return state;
      return validSelection(
        { ...state, snapshot: next, past: [...state.past, state.snapshot], future: state.future.slice(1) },
        next.config,
      );
    }

    case 'setFocus':
      return state.focus === action.focus ? state : { ...state, focus: action.focus };

    case 'setDevice':
      return state.device === action.device ? state : { ...state, device: action.device };
  }
}

export function studioReducer(state: StudioState, action: StudioAction): StudioState {
  const next = reduce(state, action);
  // Any action other than a mergeable update ends a merge run.
  if (
    action.type !== 'updateElement' &&
    action.type !== 'updateElements' &&
    action.type !== 'updateBlock' &&
    next.mergeKey
  ) {
    return { ...next, mergeKey: null };
  }
  return next;
}
