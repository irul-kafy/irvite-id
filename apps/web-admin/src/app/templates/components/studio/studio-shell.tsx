'use client';

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getCanonicalInvitationOrigin } from '@/utils/url';
import {
  createEditorSnapshot,
  hydrateCanvasElementsFromConfig,
  type EditorSnapshot,
  type TemplateConfigV1,
} from '../../utils/template-studio-model';
import { FIXED_CATALOG_TEMPLATES } from '../../utils/catalog-registry';
import { createStudioState, studioReducer } from '../../utils/studio-reducer';
import { shortcutToAction } from '../../utils/studio-shortcuts';
import { isBlocksConfig, legacyConfigToBlocks } from '../../utils/legacy-to-blocks';
import { designHeightOfBlock, findBlockOfElement } from '../../utils/studio-blocks';
import { ELEMENT_PRESET_KINDS, createElementPreset, type ElementPresetKind } from '../../utils/element-presets';
import type { FrameRect } from '../../utils/stage-geometry';
import { StudioPersiapanPanel } from '../studio-persiapan-panel';
import { StudioRiwayatPanel } from '../studio-riwayat-panel';
import { StudioTopBar, type StudioSaveStatus } from './studio-top-bar';
import { DEFAULT_RAIL_TAB, StudioPanel, StudioRail, type StudioRailTab } from './studio-rail';
import { StudioStage } from './studio-stage';
import { DataPanel, GayaPanel, PlaceholderPanel, StudioInspector, blockLabel } from './studio-panels';
import { usePreviewBridge } from './use-preview-bridge';
import { PanelAdd, PRESET_DRAG_TYPE } from './panel-add';
import { PanelBlocks } from './panel-blocks';
import { SelectionToolbar } from './selection-toolbar';
import { useStudioPersistence, type StudioAssetItem } from './use-studio-persistence';
import './studio.css';

export interface StudioShellProps {
  mode: 'create' | 'edit';
  templateId?: string;
  userRole?: string;
  onSwitchToImport?: () => void;
  initialData?: {
    name: string;
    themeCode: string;
    status?: string;
    config?: TemplateConfigV1 | null;
    assets?: StudioAssetItem[];
  };
}

/** A tile drop waits this long for PREVIEW_HIT_RESULT before falling back to a click add. */
const HIT_TEST_TIMEOUT_MS = 1500;

function isPresetKind(value: unknown): value is ElementPresetKind {
  return typeof value === 'string' && (ELEMENT_PRESET_KINDS as readonly string[]).includes(value);
}

export const LEGACY_CONVERTED_BANNER = 'Template ini diubah ke format bagian bebas. Simpan untuk menerapkan.';

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.isContentEditable) return true;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

interface InitialStudio {
  original: EditorSnapshot;
  editing: EditorSnapshot;
  converted: boolean;
}

function buildInitial(mode: 'create' | 'edit', initialData: StudioShellProps['initialData']): InitialStudio {
  const raw = initialData?.config || FIXED_CATALOG_TEMPLATES[0].config;
  const name = initialData?.name || (mode === 'create' ? 'Template Baru' : 'Untitled Template');
  if (isBlocksConfig(raw)) {
    const snap = createEditorSnapshot(name, raw);
    return { original: snap, editing: snap, converted: false };
  }
  // Legacy: the persisted baseline stays the ORIGINAL config, the editor works on blocks.
  const original = createEditorSnapshot(name, hydrateCanvasElementsFromConfig(raw));
  const editing = createEditorSnapshot(name, legacyConfigToBlocks(original.config));
  return { original, editing, converted: true };
}

export function StudioShell({ mode, templateId, userRole = 'SUPER_ADMIN', onSwitchToImport, initialData }: StudioShellProps) {
  const router = useRouter();
  const isSuperAdmin = userRole === 'SUPER_ADMIN';

  // Computed once: the legacy converter generates random ids.
  const [initial] = useState(() => buildInitial(mode, initialData));
  const [state, dispatch] = useReducer(studioReducer, initial.editing, createStudioState);
  const { snapshot, past, future, selectedBlockId, selectedElementId, focus, device } = state;

  const [railTab, setRailTab] = useState<StudioRailTab>(DEFAULT_RAIL_TAB);
  const [menuOpen, setMenuOpen] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [scrollToBlockId, setScrollToBlockId] = useState<string | null>(null);
  const [dragKind, setDragKind] = useState<ElementPresetKind | null>(null);
  const [elementRect, setElementRect] = useState<{ elementId: string; rect: FrameRect | null } | null>(null);
  const pendingDropRef = useRef<{ kind: ElementPresetKind; timer: number } | null>(null);

  const revealThemeCode = useCallback(() => {
    setMenuOpen(true);
    window.setTimeout(() => {
      const input = document.getElementById('template-code-input');
      input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      input?.focus();
    }, 50);
  }, []);

  const persistence = useStudioPersistence({
    mode,
    templateId,
    isSuperAdmin,
    initialThemeCode: initialData?.themeCode,
    initialAssets: initialData?.assets,
    initialSnapshot: initial.original,
    snapshot,
    router,
    onInvalidThemeCode: revealThemeCode,
  });

  const blocks = useMemo(() => snapshot.config.blocks ?? [], [snapshot.config.blocks]);
  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? null;
  const selectedElement = selectedBlock?.elements.find((e) => e.id === selectedElementId) ?? null;

  // ── Keyboard shortcuts ──
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.startsWith('Arrow')) return;
      const action = shortcutToAction({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        targetIsInput: isEditableTarget(e.target),
      });
      if (!action) return;
      e.preventDefault();
      dispatch(action);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // ── Preview bridge ──
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const invitationOrigin = getCanonicalInvitationOrigin();
  const previewSrc = `${invitationOrigin}/preview/template`;
  const configRef = useRef(snapshot.config);
  useEffect(() => {
    configRef.current = snapshot.config;
  }, [snapshot.config]);
  const selectionRef = useRef({ selectedBlockId, selectedElementId, focus });
  useEffect(() => {
    selectionRef.current = { selectedBlockId, selectedElementId, focus };
  }, [selectedBlockId, selectedElementId, focus]);

  // ── Tambah: click adds to the selected block (or cover / first content block) ──
  const addPreset = useCallback((kind: ElementPresetKind) => {
    const config = configRef.current;
    const all = config.blocks ?? [];
    const sel = selectionRef.current;
    const target =
      all.find((b) => b.id === sel.selectedBlockId) ??
      (sel.focus === 'cover' ? all.find((b) => b.kind === 'cover') : all.find((b) => b.kind !== 'cover')) ??
      all[0];
    if (!target) return;
    dispatch({ type: 'addElement', element: createElementPreset(kind, config.theme), blockId: target.id });
  }, []);

  const takePendingDrop = () => {
    const pending = pendingDropRef.current;
    if (!pending) return null;
    window.clearTimeout(pending.timer);
    pendingDropRef.current = null;
    return pending.kind;
  };
  useEffect(() => () => {
    if (pendingDropRef.current) window.clearTimeout(pendingDropRef.current.timer);
  }, []);

  const bridge = usePreviewBridge({
    iframeRef,
    origin: invitationOrigin,
    snapshot,
    previewFocus: focus,
    replayNonce,
    selectedBlockId,
    selectedElementId,
    scrollToBlockId,
    assets: persistence.previewAssets,
    onBlockSelected: (blockId) => dispatch({ type: 'selectBlock', blockId }),
    onElementTransform: (blockId, elementId, patch) =>
      dispatch({ type: 'updateElement', blockId, elementId, patch, mergeKey: `drag-${elementId}` }),
    onLayerSelected: (layerId) => {
      if (layerId) {
        const owner = findBlockOfElement(configRef.current, layerId);
        if (owner) dispatch({ type: 'selectElement', blockId: owner.id, elementId: layerId });
        return;
      }
      const sel = selectionRef.current;
      if (sel.selectedElementId) dispatch({ type: 'selectBlock', blockId: sel.selectedBlockId });
    },
    onHitResult: (blockId, yPx) => {
      const kind = takePendingDrop();
      if (!kind) return;
      const config = configRef.current;
      const block = blockId ? (config.blocks ?? []).find((b) => b.id === blockId) : undefined;
      if (!block) {
        addPreset(kind);
        return;
      }
      const element = createElementPreset(kind, config.theme, { yPx, blockHeightPx: designHeightOfBlock(block) });
      dispatch({ type: 'addElement', element, blockId: block.id });
    },
    onElementRect: (elementId, rect) => setElementRect({ elementId, rect }),
  });

  const handleDropAt = (point: { x: number; y: number }, dataTransfer: DataTransfer) => {
    const raw = dataTransfer.getData(PRESET_DRAG_TYPE) || dragKind;
    setDragKind(null);
    if (!isPresetKind(raw)) return;
    takePendingDrop();
    if (!bridge.hitTest(point.x, point.y)) {
      addPreset(raw);
      return;
    }
    const timer = window.setTimeout(() => {
      const kind = takePendingDrop();
      if (kind) addPreset(kind);
    }, HIT_TEST_TIMEOUT_MS);
    pendingDropRef.current = { kind: raw, timer };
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
    if (persistence.dirty && !window.confirm('Ada perubahan belum disimpan. Yakin ingin keluar?')) return;
    router.push('/templates');
  };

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
  const hasThumbnail = assets.some((a) => a.slot === 'thumbnail' && a.order === 0);
  const ornamentCount = assets.filter((a) => a.slot === 'ornament').length;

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
        />
      );
      break;
    case 'bagian':
      panelBody = (
        <PanelBlocks
          config={snapshot.config}
          blocks={blocks}
          selectedBlockId={selectedBlockId}
          dispatch={dispatch}
          onSelectBlock={handleSelectBlockFromRail}
        />
      );
      break;
    case 'tambah':
      panelBody = <PanelAdd blocks={blocks} onAdd={addPreset} onDragStateChange={setDragKind} />;
      break;
    case 'aset':
      panelBody = <PlaceholderPanel text="Pustaka foto, ornamen, video dan musik segera hadir di sini." />;
      break;
    case 'gaya':
      panelBody = <GayaPanel config={snapshot.config} dispatch={dispatch} disabled={persistence.saving} />;
      break;
    case 'data':
      panelBody = (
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

  return (
    <div className="sx-studio">
      <StudioTopBar
        mode={mode}
        templateId={templateId}
        name={snapshot.name}
        onRename={(name) => dispatch({ type: 'rename', name })}
        saveStatus={saveStatus}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        focus={focus}
        onFocusChange={handleFocusChange}
        device={device}
        onDeviceChange={(d) => dispatch({ type: 'setDevice', device: d })}
        onReplay={() => setReplayNonce((n) => n + 1)}
        onBack={handleBack}
        isSuperAdmin={isSuperAdmin}
        saving={persistence.saving}
        onPublish={() => void persistence.handleSave(true)}
        onSaveDraft={() => void persistence.handleSave(false)}
        onDuplicate={() => void persistence.handleDuplicate()}
        onSwitchToImport={onSwitchToImport}
        themeCode={persistence.newThemeCode}
        onThemeCodeChange={persistence.setNewThemeCode}
        menuOpen={menuOpen}
        onMenuOpenChange={setMenuOpen}
      />

      <div className="sx-body">
        <StudioRail active={railTab} onChange={setRailTab} />
        <StudioPanel tab={railTab}>{panelBody}</StudioPanel>

        <div className="sx-stage-col">
          {showLegacyBanner && (
            <div className="sx-banner" role="note">
              {LEGACY_CONVERTED_BANNER}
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
            onAddBlock={() => setRailTab('bagian')}
            dropActive={dragKind !== null}
            onDropAt={handleDropAt}
            renderFrameOverlay={({ scale, offset, frame }) =>
              selectedBlock && selectedElement && !dragKind && elementRect?.elementId === selectedElement.id ? (
                <SelectionToolbar
                  blockId={selectedBlock.id}
                  element={selectedElement}
                  theme={snapshot.config.theme}
                  rect={elementRect.rect}
                  scale={scale}
                  offset={offset}
                  frame={frame}
                  dispatch={dispatch}
                />
              ) : null
            }
          />
        </div>

        <StudioInspector block={selectedBlock} element={selectedElement} dispatch={dispatch} />
      </div>

      {persistence.toastMessage && (
        <div className={`studio-toast studio-toast--${persistence.toastMessage.type}`} role="status">
          {persistence.toastMessage.text}
        </div>
      )}
    </div>
  );
}
