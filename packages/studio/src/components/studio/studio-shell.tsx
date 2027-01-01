'use client';

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { validateEditorState, type CanvasElement, type TemplateConfigV1 } from '../../utils/template-studio-model';
import { createStudioState, pasteResult, previewTransformAction, studioReducer, type StudioAction } from '../../utils/studio-reducer';
import { shortcutToAction, shortcutToClipboardIntent, type ShortcutEvent } from '../../utils/studio-shortcuts';
import { copyElementsToSession, preparePaste, readClipboardFromSession } from '../../utils/studio-clipboard';
import { buildStudioInitial } from '../../utils/studio-initial';
import { BLOCK_LIMITS, designHeightOfBlock, eventDetailsOptional, findBlockOfElement, isDesignMostlyEmpty, newId, setBlockImageBackground, type StudioBlock } from '../../utils/studio-blocks';
import { INSPECTOR_MIN_WIDTH_QUERY, useMediaQuery } from './use-media-query';
import { createElementPreset, createLibraryOrnamentElement, type ElementPresetKind } from '../../utils/element-presets';
import type { FrameRect } from '../../utils/stage-geometry';
import { StudioPersiapanPanel } from '../studio-persiapan-panel';
import { StudioRiwayatPanel } from '../studio-riwayat-panel';
import { StudioTopBar, type StudioSaveStatus } from './studio-top-bar';
import { DEFAULT_RAIL_TAB, StudioPanel, StudioRail, type StudioRailTab } from './studio-rail';
import { StudioStage } from './studio-stage';
import { MobileBottomBar, type MobileNavItem } from './mobile-bottom-bar';
import { MobileBottomSheet } from './mobile-bottom-sheet';
import { MobileMoreSheet } from './mobile-more-sheet';
import { MobileSelectionBar } from './mobile-selection-bar';
import {
  resolveMobileBackAction,
  type MobileSheetKind,
  type MobileSheetSnap,
} from '../../utils/mobile-studio';
import { DataPanel, GayaPanel, StudioRightPanel, blockLabel, type StudioRightTab } from './studio-panels';
import { PanelLayers } from './panel-layers';
import { layersPanelBlock } from '../../utils/layer-order';
import { BlocksElementInspector, type ElementInspectorTab } from '../studio-element-inspector';
import { BlockInspector, type BlockInspectorTab } from './block-inspector';
import { PanelAssets } from './panel-assets';
import { useImageAssets, type StudioImageAsset } from './use-image-assets';
import { useVideoAssets, type StudioVideoAsset } from './use-video-assets';
import { useMusicAsset } from './use-music-asset';
import { videoElementFromAsset } from '../../utils/video-poster';
import { mergeMeasuredHeights, samePreviewRect, usePreviewBridge } from './use-preview-bridge';
import { referencedVideoOrders, selectPreviewAssets } from '../../utils/preview-assets';
import { photoElementFromAsset, readImageSize, stageCenterPoint } from '../../utils/photo-placement';
import { isReplaceMode, keepReplaceTarget, replacePhotoOrder } from '../../utils/photo-replace';
import { PanelAdd, PRESET_DRAG_TYPE } from './panel-add';
import { createPendingDrop, parseDropPayload } from '../../utils/studio-drop';
import { canAddKind, seedNavItems, setAutoplayOnOpen, targetBlockFor } from '../../utils/nav-music';
import { duplicateLimitMessage, planStudioPaste } from './music-toggle-fields';
import { hasOpenCoverButton } from '../../utils/persiapan-checks';
import { PanelBlocks } from './panel-blocks';
import { OriginNote, OriginSummary } from './origin-changes';
import { SelectionToolbar } from './selection-toolbar';
import { SceneTimeline, useSceneTimeline } from './scene-timeline';
import { sceneForNewElement } from '../../utils/scene';
import { useOriginReset, type StudioOrigin } from './use-origin-reset';
import type { StudioAssetItem } from './use-studio-assets';
import { useStudioPersistence, type StudioPersistence, type StudioPersistenceOptions } from './use-studio-persistence';
import { studioEndpoints, type StudioTarget } from '../../utils/studio-target';
import type { EditingSource } from '../../utils/studio-versions';
import type { PreviewEventData } from '../../utils/preview-event-data';
import type { StudioFontMap } from '../../utils/studio-fonts';
import './studio.css';

/** The studio edits the design of this event instead of a catalog template. */
export interface StudioEvent {
  id: string;
  title: string;
  /** Prefix for event design API routes; defaults to `/api/events`. */
  apiPrefix?: string;
  /** Saves into the event's design. A hook, so it stays the same for as long as the studio is open. */
  usePersistence: (options: StudioPersistenceOptions) => StudioPersistence;
}

export interface StudioShellProps {
  mode: 'create' | 'edit';
  templateId?: string;
  userRole?: string;
  onSwitchToImport?: () => void;
  /** Exact origin serving `/preview/template`. Defaults to the current window origin. */
  previewOrigin?: string;
  /** Called when an upload or API request answers 401. Defaults to `/login`. */
  onUnauthorized?: () => void;
  /** Called when the user presses Back. Defaults to admin event/template navigation. */
  onBack?: () => void;
  /** Per-app font map loaded via next/font in the hosting app. */
  fontMap?: StudioFontMap;
  /** Optional non-interactive overlay drawn inside the device screen above the preview iframe (e.g. watermark). */
  previewOverlay?: React.ReactNode;
  event?: StudioEvent;
  /** The event's own data and photos, shown in the preview. */
  previewEvent?: PreviewEventData;
  /** The event's data form, in place of the sample data. */
  dataPanel?: React.ReactNode;
  /** Something typed in that form is not saved yet. */
  dataDirty?: boolean;
  initialData?: {
    name: string;
    themeCode: string;
    status?: string;
    config?: TemplateConfigV1 | null;
    assets?: StudioAssetItem[];
    /** Edit mode: `config` above is this draft's config when a draft exists. */
    versions?: EditingSource;
    /** What this design started from; without it nothing is marked or put back. */
    origin?: StudioOrigin | null;
  };
}

/** A tile drop waits this long for PREVIEW_HIT_RESULT before falling back to a click add. */
const HIT_TEST_TIMEOUT_MS = 1500;

/** What a pending drop will place once the preview answers the hit-test. */
type PendingDropItem =
  | { kind: 'preset'; preset: ElementPresetKind }
  | { kind: 'photo'; order: number; size: { w: number; h: number } | null }
  | { kind: 'video'; order: number; size: { w: number; h: number } | null };

/** Ornament presets use the template's first ornament asset. */
function withOrnamentOrder(kind: ElementPresetKind, ornamentOrders: readonly number[]): Partial<CanvasElement> {
  if (kind !== 'ornament' || ornamentOrders.length === 0) return {};
  return { assetOrder: Math.min(...ornamentOrders) };
}

export const LEGACY_CONVERTED_BANNER = 'Template ini diubah ke format bagian bebas. Simpan untuk menerapkan.';
export const LEGACY_CONVERTED_EVENT_BANNER = 'Desain ini diubah ke format bagian bebas. Simpan draf untuk menerapkan.';

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.isContentEditable) return true;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

/** Focus sits in the Lapisan panel: selection shortcuts must not hit a different element (review M1). */
function isInLayersPanel(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && typeof el.closest === 'function' && el.closest('.sx-layers'));
}

export function StudioShell({
  mode,
  templateId,
  userRole = 'SUPER_ADMIN',
  onSwitchToImport,
  previewOrigin,
  onUnauthorized,
  onBack,
  fontMap,
  previewOverlay,
  event,
  previewEvent,
  dataPanel,
  dataDirty = false,
  initialData,
}: StudioShellProps) {
  const router = useRouter();
  const isSuperAdmin = userRole === 'SUPER_ADMIN';

  // Computed once: the legacy converter generates random ids.
  const [initial] = useState(() => buildStudioInitial(mode, initialData?.name, initialData?.config));
  const [state, dispatch] = useReducer(studioReducer, initial.editing, createStudioState);
  const { snapshot, past, future, selectedBlockId, selectedElementId, selectedElementIds, layoutLocked, focus, device } = state;

  const [railTab, setRailTab] = useState<StudioRailTab>(DEFAULT_RAIL_TAB);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  // Coba (Fase D1): the preview runs click actions; nothing is selectable and nothing is saved.
  const [tryMode, setTryMode] = useState(false);
  const [scrollToBlockId, setScrollToBlockId] = useState<string | null>(null);
  const [dragKind, setDragKind] = useState<ElementPresetKind | null>(null);
  const [elementRect, setElementRect] = useState<{ elementId: string; rect: FrameRect | null } | null>(null);
  // Rendered heights (design px) the preview measured for selected elements (auto-height text).
  const [measuredHeights, setMeasuredHeights] = useState<ReadonlyMap<string, number>>(() => new Map());
  // Clipboard source id: asset orders only make sense inside the template they were copied from.
  const [clipboardScope] = useState(() => (event ? `acara_${event.id}` : (templateId ?? `baru_${newId('el')}`)));
  // Consecutive pastes step further away so they do not stack exactly on top of each other.
  const pasteCountRef = useRef(0);
  const [assetDragging, setAssetDragging] = useState(false);
  const dropSeqRef = useRef(0);
  const addDroppedRef = useRef<(item: PendingDropItem) => void>(() => {});
  const pendingDrop = useMemo(
    () => createPendingDrop<PendingDropItem>({ timeoutMs: HIT_TEST_TIMEOUT_MS, onFallback: (item) => addDroppedRef.current(item) }),
    [],
  );
  const [blockTab, setBlockTab] = useState<BlockInspectorTab>('latar');
  const [elementTab, setElementTab] = useState<ElementInspectorTab>('isi');
  const [rightTab, setRightTab] = useState<StudioRightTab>('inspector');
  const isDesktop = useMediaQuery(INSPECTOR_MIN_WIDTH_QUERY);
  const isMobile = !isDesktop;
  const isMobileRef = useRef(isMobile);
  useEffect(() => {
    isMobileRef.current = isMobile;
  }, [isMobile]);
  const [mobileSheet, setMobileSheet] = useState<MobileSheetKind>(null);
  const [mobileSheetSnap, setMobileSheetSnap] = useState<MobileSheetSnap>('half');
  const [mobilePreviewFullscreen, setMobilePreviewFullscreen] = useState(false);
  const [mobileMultiSelect, setMobileMultiSelect] = useState(false);
  const mobileMultiSelectRef = useRef(false);
  useEffect(() => {
    mobileMultiSelectRef.current = mobileMultiSelect;
  }, [mobileMultiSelect]);
  const mobileBackPushedRef = useRef(false);

  const openMobileSheet = useCallback((kind: Exclude<MobileSheetKind, null>, snap: MobileSheetSnap = 'half') => {
    setMobileSheet(kind);
    setMobileSheetSnap(snap);
  }, []);

  const closeMobileOverlays = useCallback(() => {
    setMobilePreviewFullscreen(false);
    setMobileSheet(null);
  }, []);

  // Push a history entry while a mobile sheet or fullscreen preview is open so Back closes it first.
  useEffect(() => {
    if (!isMobile) {
      mobileBackPushedRef.current = false;
      return;
    }
    const overlayOpen = mobilePreviewFullscreen || mobileSheet !== null || mobileMultiSelect;
    if (overlayOpen && !mobileBackPushedRef.current) {
      window.history.pushState({ irviteStudioOverlay: true }, '');
      mobileBackPushedRef.current = true;
    }
  }, [isMobile, mobilePreviewFullscreen, mobileSheet, mobileMultiSelect]);

  useEffect(() => {
    if (!isMobile) return;
    const onPopState = () => {
      mobileBackPushedRef.current = false;
      const action = resolveMobileBackAction({
        previewFullscreen: mobilePreviewFullscreen,
        sheet: mobileSheet,
        multiSelectMode: mobileMultiSelect,
      });
      if (action === 'closePreview') setMobilePreviewFullscreen(false);
      else if (action === 'closeSheet') setMobileSheet(null);
      else if (action === 'exitMultiSelect') setMobileMultiSelect(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isMobile, mobilePreviewFullscreen, mobileSheet, mobileMultiSelect]);

  const revealThemeCode = useCallback(() => {
    setMenuOpen(true);
    window.setTimeout(() => {
      const input = document.getElementById('template-code-input');
      input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      input?.focus();
    }, 50);
  }, []);

  const [target] = useState<StudioTarget>(() =>
    event
      ? { kind: 'event', eventId: event.id, apiPrefix: event.apiPrefix }
      : { kind: 'template', templateId: mode === 'edit' ? templateId : undefined },
  );
  const [endpoints] = useState(() => studioEndpoints(target));
  const [usePersistence] = useState(() => event?.usePersistence ?? useStudioPersistence);
  const persistence = usePersistence({
    mode,
    target,
    isSuperAdmin,
    initialThemeCode: initialData?.themeCode,
    initialAssets: initialData?.assets,
    initialSnapshot: initial.original,
    snapshot,
    router,
    onInvalidThemeCode: revealThemeCode,
    initialVersions: initialData?.versions,
    initialStatus: initialData?.status,
  });

  const originReset = useOriginReset({
    origin: initialData?.origin,
    opened: initial.editing.config,
    state,
    dispatch,
    persistence,
    assetFile: endpoints.assetFile,
  });

  const handleUnauthorized = onUnauthorized ?? (() => router.push('/login'));

  const imageAssets = useImageAssets({
    endpoints,
    initialAssets: initialData?.assets,
    persistence,
    onUnauthorized: handleUnauthorized,
  });

  const videoAssets = useVideoAssets({
    endpoints,
    initialAssets: initialData?.assets,
    persistence,
    onUnauthorized: handleUnauthorized,
  });

  const musicAsset = useMusicAsset({
    initialAssets: initialData?.assets,
    persistence,
    savedHint: event ? 'Pilih “Simpan draf” supaya tersimpan.' : undefined,
  });

  // Only what the preview can show, within its 150 MB message guard (otherwise it freezes).
  const previewSelection = useMemo(
    () => selectPreviewAssets(snapshot.config, persistence.previewAssets),
    [snapshot.config, persistence.previewAssets],
  );
  const droppedPreviewAssets = previewSelection.dropped;
  // Whether the cut left out a video the config plays (the preview then shows its placeholder).
  const droppedPreviewVideo = useMemo(
    () =>
      persistence.previewAssets.some(
        (a) => a.slot === 'video' && !previewSelection.assets.includes(a) && referencedVideoOrders(snapshot.config).has(a.order),
      ),
    [persistence.previewAssets, previewSelection.assets, snapshot.config],
  );
  const { showToast } = persistence;
  useEffect(() => {
    if (droppedPreviewAssets > 0) {
      showToast(
        droppedPreviewVideo
          ? 'Sebagian foto atau video tidak ditampilkan di pratinjau karena total ukurannya melebihi 150 MB.'
          : 'Sebagian foto tidak ditampilkan di pratinjau karena total ukurannya melebihi 150 MB.',
        'error',
      );
    }
  }, [droppedPreviewAssets, droppedPreviewVideo, showToast]);

  const blocks = useMemo(() => snapshot.config.blocks ?? [], [snapshot.config.blocks]);
  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? null;
  const selectedElements = useMemo(
    () =>
      selectedBlock
        ? selectedBlock.elements.filter((e) => selectedElementIds.includes(e.id))
        : [],
    [selectedBlock, selectedElementIds],
  );
  const selectedElement = selectedBlock?.elements.find((e) => e.id === selectedElementId) ?? null;
  const sceneTimeline = useSceneTimeline(selectedBlock, selectedElement);
  const scenePoint = selectedBlock?.scene ? { blockId: selectedBlock.id, at: sceneTimeline.at } : null;
  // With nothing selected the inspector shows the cover block.
  const inspectorBlock = selectedBlock ?? blocks.find((b) => b.kind === 'cover') ?? null;
  // Lapisan shows the selected block; with nothing selected only the cover is unambiguous (focus on
  // the cover). On the page it shows the "Pilih bagian …" empty state instead of guessing a block.
  const activeLayersBlock = layersPanelBlock(blocks, selectedBlock, focus);
  const ornamentOrders = useMemo(() => imageAssets.ornaments.map((a) => a.order), [imageAssets.ornaments]);
  const ornamentOrdersRef = useRef(ornamentOrders);
  useEffect(() => {
    ornamentOrdersRef.current = ornamentOrders;
  }, [ornamentOrders]);

  // ── Preview bridge ──
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const invitationOrigin = (
    previewOrigin ?? (typeof window !== 'undefined' ? window.location.origin : '')
  ).replace(/\/+$/, '');
  const previewSrc = `${invitationOrigin}/preview/template`;
  const configRef = useRef(snapshot.config);
  useEffect(() => {
    configRef.current = snapshot.config;
  }, [snapshot.config]);
  const selectionRef = useRef({ selectedBlockId, selectedElementId, selectedElementIds, focus });
  useEffect(() => {
    selectionRef.current = { selectedBlockId, selectedElementId, selectedElementIds, focus };
  }, [selectedBlockId, selectedElementId, selectedElementIds, focus]);

  // Duplicate says why when the music button limit stops it (toolbar, Atur tab and Ctrl+D all pass here).
  const dispatchStudio = (action: StudioAction) => {
    if (action.type === 'duplicateElement') {
      const sel = selectionRef.current;
      const message = duplicateLimitMessage(configRef.current, sel.selectedBlockId, sel.selectedElementIds);
      if (message) {
        showToast(message, 'error');
        return;
      }
    }
    dispatch(action);
  };

  const copySelection = useCallback(() => {
    const sel = selectionRef.current;
    const blk = (configRef.current.blocks ?? []).find((b) => b.id === sel.selectedBlockId);
    const toCopy = blk ? blk.elements.filter((el) => sel.selectedElementIds.includes(el.id)) : [];
    if (toCopy.length > 0) {
      const n = copyElementsToSession(toCopy, undefined, clipboardScope);
      pasteCountRef.current = 0;
      if (n > 0) showToast(`${n} elemen disalin.`);
    }
  }, [clipboardScope, showToast]);

  const pasteSelection = useCallback(() => {
    const stored = readClipboardFromSession();
    if (stored.elements.length === 0) return;
    const crossTemplate = stored.sourceTemplateId !== clipboardScope;
    pasteCountRef.current += 1;
    const prepared = preparePaste(stored.elements, configRef.current, {
      offsetPx: 16 * pasteCountRef.current,
      crossTemplate,
    });
    const plan = planStudioPaste(configRef.current, selectionRef.current.selectedBlockId, prepared);
    if (plan.placements.length > 0) {
      let totalAdded = 0;
      for (const group of plan.placements) {
        const { addedIds } = pasteResult(configRef.current, selectionRef.current.selectedBlockId, group.elements, group.blockId);
        if (addedIds.length > 0) {
          dispatch({ type: 'pasteElements', elements: group.elements, blockId: group.blockId });
          totalAdded += addedIds.length;
        }
      }
      if (totalAdded > 0) showToast(`${totalAdded} elemen ditempel.${plan.toastSuffix}`);
      else showToast('Bagian sudah penuh, elemen tidak bisa ditempel.', 'error');
    } else {
      showToast(plan.errorMessage ?? 'Bagian sudah penuh, elemen tidak bisa ditempel.', 'error');
    }
  }, [clipboardScope, showToast]);

  // ── Keyboard shortcuts ──
  // One handler for keys pressed in the studio and keys forwarded by the preview iframe
  // (a canvas click moves keyboard focus into the cross-origin iframe).
  const shortcutRef = useRef<(ev: ShortcutEvent & { altKey: boolean }, preventDefault: () => void) => void>(() => {});
  const runShortcut = (ev: ShortcutEvent & { altKey: boolean }, preventDefault: () => void) => {
    // Coba hides the selection: allow only Escape to close the preview popup.
    if (tryMode) {
      if (ev.key === 'Escape') {
        preventDefault();
        setTryMode(false);
      }
      return;
    }
    if (ev.altKey && ev.key.startsWith('Arrow')) return;
    const clipIntent = shortcutToClipboardIntent(ev);
    if (clipIntent === 'copy') {
      const sel = selectionRef.current;
      const blk = (configRef.current.blocks ?? []).find((b) => b.id === sel.selectedBlockId);
      const toCopy = blk ? blk.elements.filter((el) => sel.selectedElementIds.includes(el.id)) : [];
      if (toCopy.length > 0) {
        preventDefault();
        copySelection();
      }
      return;
    }
    if (clipIntent === 'paste') {
      const stored = readClipboardFromSession();
      if (stored.elements.length === 0) return;
      preventDefault();
      pasteSelection();
      return;
    }
    const action = shortcutToAction(ev);
    if (!action) return;
    preventDefault();
    dispatchStudio(action);
  };
  useEffect(() => {
    shortcutRef.current = runShortcut;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ev = {
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        targetIsInput: isEditableTarget(e.target),
        targetInLayers: isInLayersPanel(e.target),
      };
      // Text selected in a studio panel keeps the browser's own copy.
      if (shortcutToClipboardIntent(ev) === 'copy' && (window.getSelection()?.toString() ?? '') !== '') return;
      shortcutRef.current(ev, () => e.preventDefault());
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // ── Tambah: click adds to the selected block (or cover / first content block) ──
  const addTargetBlock = useCallback(() => {
    const all = configRef.current.blocks ?? [];
    const sel = selectionRef.current;
    return (
      all.find((b) => b.id === sel.selectedBlockId) ??
      (sel.focus === 'cover' ? all.find((b) => b.kind === 'cover') : all.find((b) => b.kind !== 'cover')) ??
      all[0]
    );
  }, []);

  const scenePointRef = useRef(scenePoint);
  useEffect(() => {
    scenePointRef.current = scenePoint;
  });
  /** An element added to a Panggung 3D shows up where the timeline stands. */
  const placeInScene = useCallback((element: CanvasElement, block: StudioBlock): CanvasElement => {
    const point = scenePointRef.current;
    return sceneForNewElement(element, block, point?.blockId === block.id ? point.at : 0);
  }, []);

  const addPreset = useCallback((kind: ElementPresetKind, extra?: Partial<CanvasElement>, preferredBlockId?: string | null) => {
    const config = configRef.current;
    if (kind === 'navMenu' || kind === 'musicToggle') {
      if (!canAddKind(config, kind)) return;
      const hintId = preferredBlockId ?? selectionRef.current.selectedBlockId;
      const targetId = targetBlockFor(config, kind, hintId);
      if (!targetId) {
        if (kind === 'navMenu') showToast('Tambahkan satu bagian dulu sebelum memasang menu.', 'error');
        return;
      }
      const seeded: Partial<CanvasElement> = kind === 'navMenu' ? { navItems: seedNavItems(config) } : {};
      const element = { ...createElementPreset(kind, config.theme), ...seeded, ...extra };
      dispatch({ type: 'addElement', element, blockId: targetId });
      if (isMobile) setMobileSheet(null);
      return;
    }
    const target = preferredBlockId ? (config.blocks ?? []).find((b) => b.id === preferredBlockId) : addTargetBlock();
    if (!target) return;
    const element = { ...createElementPreset(kind, config.theme), ...withOrnamentOrder(kind, ornamentOrdersRef.current), ...extra };
    dispatch({ type: 'addElement', element: placeInScene(element, target), blockId: target.id });
    if (isMobile) setMobileSheet(null);
  }, [addTargetBlock, isMobile, placeInScene, showToast]);

  /** Hiasan picker: a built-in library ornament, centred in the target block. */
  const addLibraryOrnament = useCallback((key: string) => {
    const target = addTargetBlock();
    if (!target) return;
    const element = placeInScene(createLibraryOrnamentElement(key, target), target);
    dispatch({ type: 'addElement', element, blockId: target.id });
    if (isMobile) setMobileSheet(null);
  }, [addTargetBlock, isMobile, placeInScene]);

  /** Converts the cover's automatic fallback opener into a real editable button element. */
  const handleMaterializeDefaultOpener = useCallback(() => {
    const config = configRef.current;
    const cover = (config.blocks ?? []).find((b) => b.kind === 'cover');
    if (!cover || hasOpenCoverButton(config)) return;
    const base = createElementPreset('button', config.theme, {
      yPx: 744,
      blockHeightPx: designHeightOfBlock(cover),
    });
    const element: CanvasElement = {
      ...base,
      label: 'Buka Undangan',
      text: 'Buka Undangan',
      width: 200,
      x: 95,
      y: 744,
      anchorY: 'bottom',
      color: '#FFFFFF',
      bgColor: config.theme.primaryColor || '#19382C',
      buttonAction: 'none',
      interaction: { action: 'openInvitation', press: 'shrink' },
    };
    dispatch({ type: 'addElement', element, blockId: cover.id });
    showToast('Tombol Buka Undangan siap diedit — geser, klik 2x ubah teks, atau atur warnanya.');
  }, [showToast]);

  /** Tambah > Hiasan: upload a custom ornament file and place it immediately. */
  const handleUploadOrnamentAndPlace = useCallback(async (file: File) => {
    const order = await imageAssets.uploadOrnament(file);
    if (order !== null) addPreset('ornament', { assetOrder: order });
  }, [imageAssets, addPreset]);

  const addDropped = (item: PendingDropItem) => {
    if (item.kind === 'photo') addPreset('photo', photoElementFromAsset(item.order, item.size));
    else if (item.kind === 'video') addPreset('video', videoElementFromAsset(item.order, item.size));
    else addPreset(item.preset);
  };

  addDroppedRef.current = addDropped;
  const takePendingDrop = pendingDrop.take;
  useEffect(() => () => {
    dropSeqRef.current += 1; // invalidates any drop still reading its image size
    pendingDrop.take();
  }, [pendingDrop]);

  // A photo tile can unmount mid-drag (rail tab switch), so dragend never reaches it.
  useEffect(() => {
    if (!assetDragging) return;
    const stop = () => setAssetDragging(false);
    window.addEventListener('dragend', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragend', stop);
      window.removeEventListener('drop', stop);
    };
  }, [assetDragging]);

  const bridge = usePreviewBridge({
    iframeRef,
    origin: invitationOrigin,
    snapshot,
    previewFocus: focus,
    replayNonce,
    selectedBlockId,
    selectedElementId,
    selectedElementIds,
    layoutLocked,
    interactionsLive: tryMode,
    scrollToBlockId,
    scenePoint,
    assets: previewSelection.assets,
    event: previewEvent,
    onBlockSelected: (blockId) => dispatch({ type: 'selectBlock', blockId }),
    onMaterializeDefaultOpener: handleMaterializeDefaultOpener,
    onElementTransform: (blockId, elementId, patch) =>
      dispatch(previewTransformAction(blockId, elementId, patch)),
    onElementsTransform: (blockId, transforms) =>
      dispatch({ type: 'updateElements', blockId, patches: transforms, fromPreview: true }),
    onMultiSelect: (blockId, elementIds) =>
      dispatch({ type: 'selectElements', blockId, elementIds }),
    onLayerSelected: (layerId, opts) => {
      if (layerId) {
        const owner = findBlockOfElement(configRef.current, layerId);
        if (!owner) return;
        if (opts?.shiftKey || mobileMultiSelectRef.current) {
          dispatch({
            type: 'toggleSelectElement',
            blockId: owner.id,
            elementId: layerId,
            memberOnly: opts?.memberOnly,
          });
        } else {
          dispatch({
            type: 'selectElement',
            blockId: owner.id,
            elementId: layerId,
            memberOnly: opts?.memberOnly,
          });
        }
        return;
      }
      const sel = selectionRef.current;
      if (sel.selectedElementId) dispatch({ type: 'selectBlock', blockId: sel.selectedBlockId });
    },
    onHitResult: (blockId, yPx) => {
      const item = takePendingDrop();
      if (!item) return;
      const config = configRef.current;
      const block = blockId ? (config.blocks ?? []).find((b) => b.id === blockId) : undefined;
      if (!block) {
        addDropped(item);
        return;
      }
      const preset: ElementPresetKind = item.kind === 'preset' ? item.preset : item.kind;
      if (preset === 'navMenu' || preset === 'musicToggle') {
        addPreset(preset, undefined, block.id);
        return;
      }
      const extra =
        item.kind === 'photo'
          ? photoElementFromAsset(item.order, item.size)
          : item.kind === 'video'
            ? videoElementFromAsset(item.order, item.size)
            : withOrnamentOrder(preset, ornamentOrdersRef.current);
      const at = { yPx, blockHeightPx: designHeightOfBlock(block) };
      const box = extra.width !== undefined && extra.heightPx !== undefined ? { width: extra.width, heightPx: extra.heightPx } : undefined;
      const element = { ...createElementPreset(preset, config.theme, at, box), ...extra };
      dispatch({ type: 'addElement', element: placeInScene(element, block), blockId: block.id });
    },
    onElementRect: (elementId, rect, heights) => {
      if (!isMobileRef.current) {
        setElementRect((prev) =>
          prev && prev.elementId === elementId && samePreviewRect(prev.rect, rect)
            ? prev
            : { elementId, rect },
        );
      }
      if (heights) {
        setMeasuredHeights((prev) => mergeMeasuredHeights(prev, heights));
      }
    },
    onPreviewKeyDown: (ev) => shortcutRef.current(ev, () => {}),
  });

  const handleDropAt = async (point: { x: number; y: number }, dataTransfer: DataTransfer) => {
    const rawPreset = dataTransfer.getData(PRESET_DRAG_TYPE);
    const navMusicPreset: ElementPresetKind | null =
      rawPreset === 'navMenu' || rawPreset === 'musicToggle' ? rawPreset : null;
    const parsed =
      parseDropPayload(dataTransfer) ??
      (navMusicPreset ? ({ kind: 'preset', preset: navMusicPreset } as const) : null) ??
      (dragKind ? ({ kind: 'preset', preset: dragKind } as const) : null);
    setDragKind(null);
    setAssetDragging(false);
    if (!parsed) return;
    const seq = ++dropSeqRef.current;
    // Drop the previous pending drop now: the await below must not leave it live for a newer drop to inherit.
    takePendingDrop();
    let item: PendingDropItem;
    if (parsed.kind === 'photo') {
      const asset = imageAssets.images.find((a) => a.order === parsed.order);
      if (!asset) return;
      // readImageSize never rejects; an unreadable size falls back to the preset size.
      item = { kind: 'photo', order: parsed.order, size: await readImageSize(asset.blob) };
    } else {
      item = { kind: 'preset', preset: parsed.preset };
    }
    if (seq !== dropSeqRef.current) return; // a newer drop (or unmount) took over while the size was read
    placeAt(item, point);
  };

  /** Hit-test at `point`; the answer (or the timeout fallback) places the item. */
  const placeAt = (item: PendingDropItem, point: { x: number; y: number }) => {
    if (!bridge.hitTest(point.x, point.y)) {
      addDropped(item);
      return;
    }
    pendingDrop.start(item);
  };

  const imagesRef = useRef(imageAssets.images);
  imagesRef.current = imageAssets.images;

  /** Tambah > "Unggah foto": upload, then place at the centre of the visible phone (always adds). */
  const handleUploadPhoto = async (file: File) => {
    const seq = ++dropSeqRef.current;
    takePendingDrop();
    const order = await imageAssets.uploadImage(file);
    if (order === null) return; // the hook already showed the message
    await new Promise((resolve) => window.setTimeout(resolve, 0)); // let the new asset reach imagesRef
    const stored = imagesRef.current.find((a) => a.order === order);
    // Compression keeps the aspect ratio; the picked file is the fallback (HEIC cannot be decoded: preset size).
    const size = await readImageSize(stored?.blob ?? file);
    if (seq !== dropSeqRef.current) return;
    const iframe = iframeRef.current;
    const item: PendingDropItem = { kind: 'photo', order, size };
    if (!iframe) {
      addDropped(item);
      return;
    }
    // hitTest wants the iframe's own viewport coordinates (not scaled client px).
    placeAt(item, stageCenterPoint({ left: 0, top: 0, width: iframe.clientWidth, height: iframe.clientHeight }));
  };

  /** Place a video at the centre of the visible phone, 240 wide with its poster's aspect. */
  const placeVideoAtCenter = async (order: number, poster: Blob | undefined, seq: number) => {
    // readImageSize never rejects; no poster (still loading) gives a 16:9 box.
    const size = poster ? await readImageSize(poster) : null;
    if (seq !== dropSeqRef.current) return;
    const item: PendingDropItem = { kind: 'video', order, size };
    const iframe = iframeRef.current;
    if (!iframe) {
      addDropped(item);
      return;
    }
    placeAt(item, stageCenterPoint({ left: 0, top: 0, width: iframe.clientWidth, height: iframe.clientHeight }));
  };

  /** Tambah > Video without videos: upload, then place it. */
  const handleUploadAndPlaceVideo = async (file: File) => {
    const seq = ++dropSeqRef.current;
    takePendingDrop();
    const uploaded = await videoAssets.uploadVideo(file);
    if (uploaded === null) return; // the hook already showed the message
    await placeVideoAtCenter(uploaded.order, uploaded.poster, seq);
  };

  /** Adds a video element for an uploaded video. */
  const addVideo = (video: StudioVideoAsset) => {
    const seq = ++dropSeqRef.current;
    takePendingDrop();
    void placeVideoAtCenter(video.order, video.poster, seq);
  };

  const handleSelectBlockFromRail = (blockId: string) => {
    dispatch({ type: 'selectBlock', blockId });
    setScrollToBlockId(blockId);
  };

  const handleFocusChange = (next: 'cover' | 'page') => {
    setScrollToBlockId(null);
    dispatch({ type: 'setFocus', focus: next });
  };

  const handleBack = () => {
    if ((persistence.dirty || dataDirty) && !window.confirm('Ada perubahan belum disimpan. Yakin ingin keluar?')) return;
    if (onBack) {
      onBack();
      return;
    }
    router.push(event ? `/events/${encodeURIComponent(event.id)}?tab=design` : '/templates');
  };

  // Save/publish stays disabled while the editor state would be refused (validateBlocks included).
  const validationErrors = useMemo(
    () => validateEditorState(snapshot).errors.map((e) => e.message),
    [snapshot],
  );

  const saveStatus: StudioSaveStatus = persistence.saving ? 'saving' : persistence.dirty ? 'dirty' : 'saved';
  const showLegacyBanner = mode === 'edit' && initial.converted && persistence.lastSavedAt === null;

  // History list for Riwayat: oldest → current.
  const history = useMemo(() => [...past, snapshot], [past, snapshot]);

  const handleResetScopeLayout = (scope: 'cover' | 'page') => {
    dispatch({
      type: 'updateConfig',
      recipe: (c) => ({
        ...c,
        animatedLayers: (c.animatedLayers ?? []).map((layer, idx) => {
          if (layer.scope !== scope) return layer;
          const positions = [
            { x: 18, y: 18 },
            { x: 82, y: 18 },
            { x: 18, y: 82 },
            { x: 82, y: 82 },
          ];
          const pos = positions[idx % positions.length];
          return { ...layer, x: pos.x, y: pos.y, width: 28, rotation: 0, flipX: false, flipY: false };
        }),
      }),
    });
    persistence.showToast(`Tata letak ${scope === 'cover' ? 'sampul' : 'isi undangan'} dikembalikan.`);
  };

  const assets = persistence.previewAssets;
  const hasBackground = assets.some((a) => a.slot === 'background' && a.order === 0);
  const hasMusic = assets.some((a) => a.slot === 'music' && a.order === 0);
  const catalogThumbCover = assets.find((a) => a.slot === 'thumbnail' && a.order === 0)?.blob ?? null;
  const catalogThumbInner = assets.find((a) => a.slot === 'thumbnail' && a.order === 1)?.blob ?? null;
  const hasThumbnail = catalogThumbCover !== null;
  const ornamentCount = assets.filter((a) => a.slot === 'ornament').length;
  const inspectorVisible = useMediaQuery(INSPECTOR_MIN_WIDTH_QUERY);
  // Only an explicitly selected block, with its inspector visible on Latar, takes a photo as background.
  const pickForBackground =
    inspectorVisible &&
    rightTab === 'inspector' &&
    selectedBlock !== null &&
    !selectedElement &&
    blockTab === 'latar';

  // Only the explicit "Ganti foto" arms replace mode; otherwise Aset clicks add photos.
  useEffect(() => {
    setReplaceTargetId((target) => keepReplaceTarget(target, selectedElementId, railTab));
  }, [selectedElementId, railTab]);

  const pickForReplace = selectedBlock !== null && isReplaceMode(replaceTargetId, selectedElement, railTab);

  // A selected video element takes the clicked video; otherwise a click adds one.
  const pickVideoForReplace = selectedBlock !== null && selectedElement?.kind === 'video';

  const handleRemoveVideo = (video: StudioVideoAsset) => {
    const inUse = referencedVideoOrders(snapshot.config).has(video.order);
    if (!inUse && !window.confirm(`Hapus Video ${video.order + 1}? Video dan sampulnya akan dihapus dari ${event ? 'desain ini' : 'template'}.`)) return;
    videoAssets.removeVideo(video.order, inUse);
  };

  const musicIsLive = persistence.versionSource.published !== null;
  const removeMusicQuestion = () => {
    if (event) return 'Hapus lagu dari desain ini? Undangan yang tayang berubah setelah desain ditayangkan.';
    return musicIsLive
      ? 'Hapus lagu? Lagu langsung hilang, juga dari template yang sudah tayang.'
      : 'Hapus lagu dari template ini?';
  };
  const handleRemoveMusic = () => {
    if (!musicAsset.music?.unsaved && !window.confirm(removeMusicQuestion())) return;
    musicAsset.removeMusic();
  };

  const handlePickVideo = (video: StudioVideoAsset) => {
    if (pickVideoForReplace && selectedBlock && selectedElement) {
      if (selectedElement.videoAssetOrder !== video.order) {
        dispatch({
          type: 'updateElement',
          blockId: selectedBlock.id,
          elementId: selectedElement.id,
          patch: { videoAssetOrder: video.order },
        });
        persistence.showToast('Video diganti.');
      }
      return;
    }
    addVideo(video);
  };

  const handlePickAsset = async (asset: StudioImageAsset) => {
    if (asset.slot === 'image' && pickForReplace && selectedBlock && selectedElement) {
      const patch = replacePhotoOrder(selectedElement, asset.order);
      if (patch) {
        dispatch({ type: 'updateElement', blockId: selectedBlock.id, elementId: selectedElement.id, patch });
        persistence.showToast('Foto diganti.');
        setReplaceTargetId(null);
      }
      return;
    }
    if (asset.slot === 'image' && pickForBackground && selectedBlock) {
      const blockId = selectedBlock.id;
      dispatch({ type: 'updateConfig', recipe: (c) => setBlockImageBackground(c, blockId, asset.order) });
      return;
    }
    if (asset.slot === 'image') {
      const size = await readImageSize(asset.blob);
      addPreset('photo', photoElementFromAsset(asset.order, size));
    } else addPreset('ornament', { assetOrder: asset.order });
  };

  let panelBody: React.ReactNode;
  switch (railTab) {
    case 'persiapan':
      panelBody = (
        <StudioPersiapanPanel
          snapshot={snapshot}
          hasBackground={hasBackground}
          hasMusic={hasMusic}
          ornamentCount={ornamentCount}
          onJumpToTab={(tab) => setRailTab(tab === 'media' ? 'aset' : tab)}
          onSave={() => void persistence.handleSave()}
          saving={persistence.saving}
          forEvent={Boolean(event)}
        />
      );
      break;
    case 'bagian':
      panelBody = (
        <>
          {originReset && (
            <OriginSummary
              changes={originReset.changes}
              disabled={originReset.disabled}
              onReset={() => originReset.reset({ kind: 'all' })}
            />
          )}
          <PanelBlocks
            config={snapshot.config}
            blocks={blocks}
            selectedBlockId={selectedBlockId}
            dispatch={dispatch}
            onSelectBlock={handleSelectBlockFromRail}
            origin={
              originReset
                ? {
                    changes: originReset.changes,
                    disabled: originReset.disabled,
                    onReset: (id) => originReset.reset({ kind: 'block', id }),
                  }
                : undefined
            }
          />
        </>
      );
      break;
    case 'tambah':
      panelBody = (
        <PanelAdd
          blocks={blocks}
          onAdd={addPreset}
          onDragStateChange={setDragKind}
          invitationOrigin={invitationOrigin}
          ornamentColor={snapshot.config.theme.secondaryColor}
          templateOrnaments={imageAssets.ornaments}
          onAddLibraryOrnament={addLibraryOrnament}
          onAddTemplateOrnament={(order) => addPreset('ornament', { assetOrder: order })}
          onUploadOrnament={(file) => void handleUploadOrnamentAndPlace(file)}
          ornamentLimitReached={imageAssets.ornaments.length >= BLOCK_LIMITS.maxOrnamentAssets}
          onUploadPhoto={(file) => void handleUploadPhoto(file)}
          uploading={imageAssets.uploading}
          photoLimitReached={imageAssets.images.length >= BLOCK_LIMITS.maxImageAssets}
          hasVideo={videoAssets.videos.length > 0}
          onAddVideo={() => {
            const first = videoAssets.videos[0];
            if (first) addVideo(first);
          }}
          onUploadVideo={(file) => void handleUploadAndPlaceVideo(file)}
          videoUploading={videoAssets.uploading}
          videoUploadPercent={videoAssets.uploadPercent}
          renderRevision={snapshot.config.renderRevision ?? 1}
        />
      );
      break;
    case 'aset':
      panelBody = (
        <PanelAssets
          images={imageAssets.images}
          ornaments={imageAssets.ornaments}
          uploading={imageAssets.uploading}
          pickForBackground={pickForBackground}
          pickForReplace={pickForReplace}
          replacingOrder={selectedElement?.imageAssetOrder}
          backgroundBlockLabel={selectedBlock ? blockLabel(selectedBlock) : undefined}
          onUpload={(file) => void imageAssets.uploadImage(file)}
          onUploadOrnament={(file) => void imageAssets.uploadOrnament(file)}
          onPick={(asset) => void handlePickAsset(asset)}
          onDragStateChange={setAssetDragging}
          videos={videoAssets.videos}
          videoUploading={videoAssets.uploading}
          videoUploadPercent={videoAssets.uploadPercent}
          onUploadVideo={(file) => void videoAssets.uploadVideo(file)}
          videoLimitReached={videoAssets.full}
          onPickVideo={handlePickVideo}
          pickVideoForReplace={pickVideoForReplace}
          replacingVideoOrder={selectedElement?.videoAssetOrder}
          onRemoveVideo={handleRemoveVideo}
          music={musicAsset.music}
          musicNote={
            originReset?.changes.music ? (
              <OriginNote
                text="Lagu berbeda dari desain asal."
                label="Kembalikan lagu"
                disabled={originReset.disabled}
                onReset={() => originReset.reset({ kind: 'music' })}
              />
            ) : null
          }
          musicBusy={musicAsset.checking || persistence.saving}
          musicIsLive={musicIsLive}
          forEvent={Boolean(event)}
          onUploadMusic={(file) => void musicAsset.setMusic(file)}
          onRemoveMusic={handleRemoveMusic}
          autoplayOnOpen={Boolean(snapshot.config.music?.autoplayOnOpen)}
          onAutoplayChange={(on) => dispatch({ type: 'updateConfig', recipe: (c) => setAutoplayOnOpen(c, on) })}
          renderRevision={snapshot.config.renderRevision ?? 1}
          catalogThumbCover={catalogThumbCover}
          catalogThumbInner={catalogThumbInner}
          onUploadCatalogThumb={
            !event ? (order, file) => void persistence.handleThumbnailUpload(file, order) : undefined
          }
          onRemoveCatalogThumb={!event ? persistence.handleRemoveThumbnail : undefined}
        />
      );
      break;
    case 'gaya':
      panelBody = (
        <>
          {originReset?.changes.style && (
            <OriginNote
              text="Gaya berbeda dari desain asal."
              label="Kembalikan gaya"
              disabled={originReset.disabled}
              onReset={() => originReset.reset({ kind: 'style' })}
            />
          )}
          <GayaPanel config={snapshot.config} dispatch={dispatch} disabled={persistence.saving} fontMap={fontMap} />
        </>
      );
      break;
    case 'data':
      panelBody = event ? null : (
        <DataPanel
          config={snapshot.config}
          dispatch={dispatch}
          hasThumbnail={hasThumbnail}
          onThumbnailUpload={(f) => void persistence.handleThumbnailUpload(f)}
          onUseBgAsThumbnail={persistence.handleUseBgAsThumbnail}
        />
      );
      break;
    case 'riwayat':
      panelBody = (
        <StudioRiwayatPanel
          history={history}
          historyIndex={past.length}
          onRestoreIndex={(idx) => {
            for (let i = idx; i < past.length; i++) dispatch({ type: 'undo' });
          }}
          onResetScopeLayout={handleResetScopeLayout}
        />
      );
      break;
  }

  const handleMobileNavSelect = (item: MobileNavItem) => {
    if (item === 'more') {
      if (mobileSheet === 'more') setMobileSheet(null);
      else openMobileSheet('more', 'half');
      return;
    }
    if (mobileSheet === 'rail' && railTab === item) {
      setMobileSheet(null);
      return;
    }
    setRailTab(item);
    openMobileSheet('rail', item === 'data' ? 'full' : 'half');
  };

  const mobileSheetTitle =
    mobileSheet === 'more'
      ? 'Lainnya'
      : mobileSheet === 'layers'
        ? `Lapisan (${activeLayersBlock?.elements.length ?? 0})`
        : mobileSheet === 'inspector'
          ? selectedElement
            ? 'Edit elemen'
            : 'Edit bagian'
          : ({
              persiapan: 'Persiapan',
              bagian: 'Bagian',
              tambah: 'Tambah elemen',
              aset: 'Aset',
              gaya: 'Gaya',
              data: 'Data',
              riwayat: 'Riwayat',
            } as const)[railTab];

  const mobileInspectorNode =
    selectedBlock && selectedElement ? (
      <BlocksElementInspector
        block={selectedBlock}
        blockLabel={blockLabel(selectedBlock)}
        element={selectedElement}
        tab={elementTab}
        onTabChange={setElementTab}
        dispatch={dispatchStudio}
        images={imageAssets.images}
        videos={videoAssets.videos}
        uploading={imageAssets.uploading}
        onUploadImage={imageAssets.uploadImage}
        onPhotoReplaced={() => persistence.showToast('Foto diganti.')}
        layoutLocked={layoutLocked}
        sceneAt={sceneTimeline.at}
        config={snapshot.config}
        fontMap={fontMap}
        elementExists={(blockId, elementId) =>
          Boolean(configRef.current.blocks?.find((b) => b.id === blockId)?.elements.some((e) => e.id === elementId))
        }
      />
    ) : inspectorBlock ? (
      <BlockInspector
        block={inspectorBlock}
        config={snapshot.config}
        tab={blockTab}
        onTabChange={setBlockTab}
        dispatch={dispatch}
        images={imageAssets.images}
        videos={videoAssets.videos}
        uploading={imageAssets.uploading}
        onUploadImage={imageAssets.uploadImage}
        onOpenAssets={() => {
          setRailTab('aset');
          if (isMobile) openMobileSheet('rail', 'half');
        }}
        sceneAt={sceneTimeline.at}
      />
    ) : (
      <div className="sx-hint">Ketuk bagian atau elemen di kanvas untuk mengaturnya.</div>
    );

  const mobileLayersNode = (
    <PanelLayers
      block={activeLayersBlock}
      selectedElementIds={selectedElementIds}
      images={imageAssets.images}
      ornaments={imageAssets.ornaments}
      measuredHeights={measuredHeights}
      invitationOrigin={invitationOrigin}
      ornamentColor={snapshot.config.theme.secondaryColor || snapshot.config.theme.primaryColor}
      eventDetailsOptional={eventDetailsOptional(snapshot.config)}
      dispatch={dispatch}
    />
  );

  const hasClipboard = isMobile && typeof window !== 'undefined' && readClipboardFromSession().elements.length > 0;

  return (
    <div className={`sx-studio${isMobile ? ' sx-studio--mobile' : ''}${mobilePreviewFullscreen ? ' sx-studio--mpreview' : ''}`}>
      <StudioTopBar
        mode={mode}
        templateId={templateId}
        name={event?.title ?? snapshot.name}
        forEvent={Boolean(event)}
        onRename={(name) => dispatch({ type: 'rename', name })}
        saveStatus={saveStatus}
        autosave={persistence.autosave}
        versionLabel={persistence.versionLabel}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        focus={focus}
        onFocusChange={handleFocusChange}
        device={device}
        onDeviceChange={(d) => dispatch({ type: 'setDevice', device: d })}
        layoutLocked={layoutLocked}
        onToggleLayoutLock={() => dispatch({ type: 'toggleLayoutLock' })}
        onReplay={() => setReplayNonce((n) => n + 1)}
        tryMode={tryMode}
        // Revision 1 never runs click actions, so there is nothing to try.
        onToggleTryMode={snapshot.config.renderRevision === 2 ? () => setTryMode((on) => !on) : undefined}
        onBack={handleBack}
        isSuperAdmin={isSuperAdmin}
        saving={persistence.saving}
        onPublish={() => {
          if (
            isDesignMostlyEmpty(snapshot.config) &&
            typeof window !== 'undefined' &&
            !window.confirm(
              'Desain ini masih kosong (belum ada elemen isi undangan). Tetap tayangkan sekarang?',
            )
          ) {
            return;
          }
          void persistence.handleSave(true);
        }}
        onSaveDraft={() => void persistence.handleSave(false)}
        onDuplicate={() => void persistence.handleDuplicate()}
        onSwitchToImport={onSwitchToImport}
        themeCode={persistence.newThemeCode}
        onThemeCodeChange={persistence.setNewThemeCode}
        menuOpen={menuOpen}
        onMenuOpenChange={setMenuOpen}
        validationErrors={validationErrors}
        isMobile={isMobile}
        previewFullscreen={mobilePreviewFullscreen}
        onTogglePreviewFullscreen={() => {
          setMobilePreviewFullscreen((on) => {
            if (!on) setMobileSheet(null);
            return !on;
          });
        }}
      />

      <div className={`sx-body${dataPanel && railTab === 'data' ? ' sx-body--form' : ''}`}>
        {!isMobile && <StudioRail active={railTab} onChange={setRailTab} />}
        {!isMobile && (
          <StudioPanel tab={railTab} forEvent={Boolean(event)} dataPanel={dataPanel}>
            {panelBody}
          </StudioPanel>
        )}

        <div className="sx-stage-col">
          {showLegacyBanner && (
            <div className="sx-banner" role="note">
              {event ? LEGACY_CONVERTED_EVENT_BANNER : LEGACY_CONVERTED_BANNER}
            </div>
          )}
          {mobileMultiSelect && isMobile && !tryMode && (
            <div className="sx-banner sx-banner--try" role="status">
              Mode pilih banyak: ketuk beberapa elemen di kanvas.
            </div>
          )}
          {persistence.errorMessage && (
            <div className="sx-alert" role="alert">
              <span>{persistence.errorMessage}</span>
              <button type="button" onClick={() => persistence.setErrorMessage(null)} aria-label="Tutup pesan error">
                ✕
              </button>
            </div>
          )}
          <StudioStage
            device={device}
            iframeRef={iframeRef}
            previewSrc={previewSrc}
            previewStatus={bridge.status}
            onIframeLoad={bridge.onIframeLoad}
            onIframeError={bridge.onIframeError}
            blocks={blocks}
            selectedBlockId={selectedBlockId}
            selectedBlockLabel={selectedBlock ? blockLabel(selectedBlock) : null}
            onSelectBlock={handleSelectBlockFromRail}
            onAddBlock={() => {
              setRailTab('bagian');
              if (isMobile) openMobileSheet('rail', 'half');
            }}
            onBlankClick={isMobile || !selectedElementId ? undefined : () => dispatch({ type: 'selectBlock', blockId: selectedBlockId })}
            dropActive={dragKind !== null || assetDragging}
            onDropAt={handleDropAt}
            isMobile={isMobile}
            previewOverlay={previewOverlay}
            tryMode={tryMode}
            focus={focus}
            onFocusChange={handleFocusChange}
            onDeviceChange={(d) => dispatch({ type: 'setDevice', device: d })}
            onReplay={() => {
              handleFocusChange('cover');
              setReplayNonce((n) => n + 1);
            }}
            onExitTryMode={() => setTryMode(false)}
            renderFrameOverlay={({ scale, offset, frame }) =>
              !isMobile && !tryMode && selectedBlock && selectedElement && !dragKind && !assetDragging && elementRect?.elementId === selectedElement.id ? (
                <SelectionToolbar
                  blockId={selectedBlock.id}
                  element={selectedElement}
                  elements={selectedElements}
                  blockHeight={selectedBlock.height.mode === 'auto' ? null : designHeightOfBlock(selectedBlock)}
                  layoutLocked={layoutLocked}
                  measuredHeights={measuredHeights}
                  theme={snapshot.config.theme}
                  fontMap={fontMap}
                  rect={elementRect.rect}
                  scale={scale}
                  offset={offset}
                  frame={frame}
                  dispatch={dispatchStudio}
                  eventDetailsOptional={eventDetailsOptional(snapshot.config)}
                  onReplacePhoto={() => {
                    setReplaceTargetId(selectedElement.id);
                    setRailTab('aset');
                  }}
                />
              ) : null
            }
          />
          {selectedBlock?.scene && !tryMode && !mobilePreviewFullscreen && (
            <SceneTimeline block={selectedBlock} element={selectedElement} at={sceneTimeline.at} onChange={sceneTimeline.setAt} />
          )}
        </div>

        {!isMobile && (
          <StudioRightPanel
            activeTab={rightTab}
            onTabChange={setRightTab}
            hasSelectedElement={Boolean(selectedBlock && selectedElement)}
            layerCount={activeLayersBlock?.elements.length ?? 0}
            layersView={mobileLayersNode}
          >
            {mobileInspectorNode}
          </StudioRightPanel>
        )}
      </div>

      {isMobile && !mobilePreviewFullscreen && (
        <>
          {!tryMode && selectedBlock && (
            <MobileSelectionBar
              blockId={selectedBlock.id}
              element={selectedElement}
              elements={selectedElements}
              blockHeight={selectedBlock.height.mode === 'auto' ? null : designHeightOfBlock(selectedBlock)}
              layoutLocked={layoutLocked}
              measuredHeights={measuredHeights}
              theme={snapshot.config.theme}
              multiSelectMode={mobileMultiSelect}
              eventDetailsOptional={eventDetailsOptional(snapshot.config)}
              canPaste={hasClipboard}
              dispatch={dispatchStudio}
              onEdit={() => {
                setElementTab('isi');
                openMobileSheet('inspector', 'half');
              }}
              onReplacePhoto={
                selectedElement?.kind === 'photoFrame'
                  ? () => {
                      setReplaceTargetId(selectedElement.id);
                      setRailTab('aset');
                      openMobileSheet('rail', 'half');
                    }
                  : undefined
              }
              onCopyToClipboard={copySelection}
              onPaste={pasteSelection}
              onToggleMultiSelect={() => setMobileMultiSelect((v) => !v)}
              onExitMultiSelect={() => {
                setMobileMultiSelect(false);
                if (selectedBlockId) dispatch({ type: 'selectBlock', blockId: selectedBlockId });
              }}
            />
          )}

          <MobileBottomSheet
            open={mobileSheet !== null}
            title={mobileSheetTitle}
            snap={mobileSheetSnap}
            onSnapChange={setMobileSheetSnap}
            onClose={closeMobileOverlays}
          >
            {mobileSheet === 'rail' ? (
              <>
                {dataPanel && <div hidden={railTab !== 'data'}>{dataPanel}</div>}
                {panelBody}
              </>
            ) : mobileSheet === 'inspector' ? (
              mobileInspectorNode
            ) : mobileSheet === 'layers' ? (
              mobileLayersNode
            ) : mobileSheet === 'more' ? (
              <MobileMoreSheet
                mode={mode}
                forEvent={Boolean(event)}
                layerCount={activeLayersBlock?.elements.length ?? 0}
                focus={focus}
                device={device}
                layoutLocked={layoutLocked}
                tryMode={tryMode}
                canTryMode={snapshot.config.renderRevision === 2}
                multiSelectMode={mobileMultiSelect}
                saving={persistence.saving}
                validationErrors={validationErrors}
                themeCode={persistence.newThemeCode}
                onThemeCodeChange={persistence.setNewThemeCode}
                onOpenPersiapan={() => {
                  setRailTab('persiapan');
                  openMobileSheet('rail', 'half');
                }}
                onOpenLayers={() => openMobileSheet('layers', 'half')}
                onOpenHistory={() => {
                  setRailTab('riwayat');
                  openMobileSheet('rail', 'half');
                }}
                onFocusChange={(f) => {
                  handleFocusChange(f);
                  setMobileSheet(null);
                }}
                onDeviceChange={(d) => {
                  dispatch({ type: 'setDevice', device: d });
                  setMobileSheet(null);
                }}
                onReplay={() => {
                  setReplayNonce((n) => n + 1);
                  setMobileSheet(null);
                }}
                onToggleTryMode={
                  snapshot.config.renderRevision === 2
                    ? () => {
                        setTryMode((on) => !on);
                        setMobileSheet(null);
                      }
                    : undefined
                }
                onToggleLayoutLock={() => dispatch({ type: 'toggleLayoutLock' })}
                onToggleMultiSelect={() => {
                  setMobileMultiSelect((v) => !v);
                  setMobileSheet(null);
                }}
                onSaveDraft={() => {
                  setMobileSheet(null);
                  void persistence.handleSave(false);
                }}
                onDuplicate={() => {
                  setMobileSheet(null);
                  void persistence.handleDuplicate();
                }}
                onSwitchToImport={
                  onSwitchToImport
                    ? () => {
                        setMobileSheet(null);
                        onSwitchToImport();
                      }
                    : undefined
                }
              />
            ) : null}
          </MobileBottomSheet>

          <MobileBottomBar
            activeSheet={mobileSheet}
            activeRailTab={railTab}
            onSelect={handleMobileNavSelect}
          />
        </>
      )}

      {persistence.toastMessage && (
        <div className={`studio-toast studio-toast--${persistence.toastMessage.type}`} role="status">
          {persistence.toastMessage.text}
        </div>
      )}
    </div>
  );
}
