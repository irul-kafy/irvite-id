/**
 * Studio reducer — pure state layer for the full-screen Template Studio.
 * Content changes push undo history; selection/view changes do not.
 */

import type { CanvasElement, CanvasWidgetKey, EditorSnapshot, TemplateConfigV1 } from './template-studio-model';
import {
  BLOCK_LIMITS,
  addBlock,
  addElementToBlock,
  designHeightOfBlock,
  duplicateElementInBlock,
  findBlockOfElement,
  moveBlock,
  removeBlock,
  removeElementFromBlock,
  setElementPositionMode,
  updateBlock,
  updateElementInBlock,
  widgetsInUse,
  type StudioBlock,
  type StudioBlockKind,
} from './studio-blocks';

export const HISTORY_CAP = 100;

export interface StudioState {
  snapshot: EditorSnapshot;
  past: EditorSnapshot[];
  future: EditorSnapshot[];
  selectedBlockId: string | null;
  selectedElementId: string | null;
  focus: 'cover' | 'page';
  device: 'mobile' | 'desktop';
  /** Key of the current updateElement merge run, if any. */
  mergeKey?: string | null;
}

export type StudioAction =
  | { type: 'load'; snapshot: EditorSnapshot }
  | { type: 'rename'; name: string }
  | { type: 'selectBlock'; blockId: string | null }
  | { type: 'selectElement'; blockId: string; elementId: string }
  | { type: 'clearSelection' }
  | { type: 'addBlock'; kind: StudioBlockKind; afterBlockId?: string }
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
  | { type: 'updateElement'; blockId: string; elementId: string; patch: Partial<CanvasElement>; mergeKey?: string }
  | { type: 'removeElement' }
  | { type: 'duplicateElement' }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'setPositionMode'; mode: 'free' | 'flow' | 'sticky' }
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
  return { type: 'updateElement', blockId, elementId, patch };
}

const blocksOf = (c: TemplateConfigV1): StudioBlock[] => c.blocks ?? [];

function focusOf(config: TemplateConfigV1, blockId: string | null): 'cover' | 'page' | null {
  const block = blocksOf(config).find((b) => b.id === blockId);
  if (!block) return null;
  return block.kind === 'cover' ? 'cover' : 'page';
}

/** Drop selection ids that no longer exist in the config. */
function validSelection(state: StudioState, config: TemplateConfigV1): StudioState {
  const blocks = blocksOf(config);
  let { selectedBlockId, selectedElementId } = state;
  if (selectedBlockId && !blocks.some((b) => b.id === selectedBlockId)) {
    selectedBlockId = null;
    selectedElementId = null;
  }
  if (selectedElementId) {
    const owner = findBlockOfElement(config, selectedElementId);
    if (!owner) selectedElementId = null;
    else selectedBlockId = owner.id;
  }
  if (selectedBlockId === state.selectedBlockId && selectedElementId === state.selectedElementId) return state;
  return { ...state, selectedBlockId, selectedElementId };
}

/** Apply a content change; identical config means no change and no history. */
function commit(state: StudioState, snapshot: EditorSnapshot, extra: Partial<StudioState> = {}): StudioState {
  if (snapshot.config === state.snapshot.config && snapshot.name === state.snapshot.name) return state;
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
    return validSelection({ ...state, snapshot: { ...state.snapshot, config: next } }, next);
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

/** The eventDetails widget is required content: it can never be deleted. */
export function canRemoveElement(element: Pick<CanvasElement, 'kind' | 'widgetKey'>): boolean {
  return !(element.kind === 'widget' && element.widgetKey === 'eventDetails');
}

export function addBlockAllowed(config: TemplateConfigV1, kind: StudioBlockKind): boolean {
  const blocks = blocksOf(config);
  if (blocks.length >= BLOCK_LIMITS.maxBlocks) return false;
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

function reduce(state: StudioState, action: StudioAction): StudioState {
  const config = state.snapshot.config;
  switch (action.type) {
    case 'load':
      return createStudioState(action.snapshot);

    case 'rename':
      return commit(state, { ...state.snapshot, name: action.name });

    case 'selectBlock': {
      const focus = focusOf(config, action.blockId) ?? state.focus;
      return { ...state, selectedBlockId: action.blockId, selectedElementId: null, focus };
    }

    case 'selectElement': {
      const block = blocksOf(config).find((b) => b.id === action.blockId);
      if (!block?.elements.some((e) => e.id === action.elementId)) return state;
      return {
        ...state,
        selectedBlockId: block.id,
        selectedElementId: action.elementId,
        focus: block.kind === 'cover' ? 'cover' : 'page',
      };
    }

    case 'clearSelection':
      if (!state.selectedBlockId && !state.selectedElementId) return state;
      return { ...state, selectedBlockId: null, selectedElementId: null };

    case 'addBlock': {
      if (!addBlockAllowed(config, action.kind)) return state;
      const res = addBlock(config, action.kind, action.afterBlockId);
      return commitConfig(state, res.config, { selectedBlockId: res.blockId, selectedElementId: null });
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
      return commitConfig(state, next, { selectedBlockId: targetId, selectedElementId: action.element.id });
    }

    case 'updateElement':
      return commitMergeable(
        state,
        updateElementInBlock(config, action.blockId, action.elementId, action.patch),
        action.mergeKey,
      );

    case 'removeElement': {
      const sel = selectedElement(state);
      if (!sel || !canRemoveElement(sel.element)) return state;
      return commitConfig(state, removeElementFromBlock(config, sel.block.id, sel.element.id), {
        selectedElementId: null,
      });
    }

    case 'duplicateElement': {
      const sel = selectedElement(state);
      if (!sel) return state;
      const res = duplicateElementInBlock(config, sel.block.id, sel.element.id);
      if (res.config === config) return state;
      return commitConfig(state, res.config, { selectedElementId: res.elementId });
    }

    case 'nudge': {
      const sel = selectedElement(state);
      if (!sel) return state;
      const { element } = sel;
      if ((element.positionMode ?? 'free') !== 'free' || element.locked) return state;
      if (!Number.isFinite(action.dx) || !Number.isFinite(action.dy)) return state;
      return commitConfig(
        state,
        updateElementInBlock(config, sel.block.id, element.id, {
          x: element.x + action.dx,
          y: element.y + action.dy,
        }),
      );
    }

    case 'setPositionMode': {
      const sel = selectedElement(state);
      if (!sel) return state;
      if ((sel.element.positionMode ?? 'free') === action.mode) return state;
      const changed = setElementPositionMode(sel.element, action.mode, designHeightOfBlock(sel.block));
      return commitConfig(state, updateElementInBlock(config, sel.block.id, sel.element.id, changed));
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
  if (action.type !== 'updateElement' && action.type !== 'updateBlock' && next.mergeKey) return { ...next, mergeKey: null };
  return next;
}
