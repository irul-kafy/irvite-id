'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { getCanonicalInvitationOrigin } from '@/utils/url';
import {
  TemplateConfigV1,
  EditorSnapshot,
  AnimatedLayerConfig,
  createEditorSnapshot,
  deriveThemeCode,
  isEditorDirty,
  validateEditorState,
  buildTemplatePayload,
  buildPreviewMessage,
  updateThemeColor,
  updateTypography,
  toggleSection,
  moveSection,
  reorderSections,
  updateLayoutConfig,
  updateEntranceConfig,
  updateBackgroundMedia,
  updateCatalogMeta,
  updateSampleData,
  upsertAnimatedLayer,
  removeAnimatedLayer,
  type CanvasElement,
  hydrateCanvasElementsFromConfig,
  upsertCanvasElement,
  removeCanvasElement,
} from '../utils/template-studio-model';
import {
  FIXED_CATALOG_TEMPLATES,
  CatalogTemplate,
} from '../utils/catalog-registry';
import { buildTemplatePackageFormData, parsePackageManifest } from '../utils/template-package';
import { ColorControls } from './color-controls';
import { TypographyControls } from './typography-controls';
import { SectionManager } from './section-manager';
import { AnimatedLayersPanel } from './animated-layers-panel';
import { StudioPersiapanPanel } from './studio-persiapan-panel';
import { StudioRiwayatPanel } from './studio-riwayat-panel';
import { StudioFloatingToolbar } from './studio-floating-toolbar';
import { StudioElementInspector } from './studio-element-inspector';

export interface TemplateStudioAssetItem {
  id: string;
  slot: 'thumbnail' | 'background' | 'ornament' | 'music';
  order: number;
  mimeType: string;
}

export interface TemplateStudioProps {
  mode: 'create' | 'edit';
  templateId?: string;
  userRole?: string;
  onSwitchToImport?: () => void;
  initialData?: {
    name: string;
    themeCode: string;
    status?: string;
    config?: TemplateConfigV1 | null;
    assets?: TemplateStudioAssetItem[];
  };
}

type LeftRailTab = 'persiapan' | 'data' | 'media' | 'tambah' | 'gaya' | 'riwayat';
type RightInspectorTab = 'isi' | 'gaya' | 'gerak' | 'atur';
type MobileSheetTab = LeftRailTab | 'gerak';

interface LocalAssetBlob {
  id?: string;
  slot: 'thumbnail' | 'background' | 'ornament' | 'music';
  order: number;
  blob: Blob;
  name?: string;
  dirty?: boolean;
}

const DEFAULT_LAYOUT = {
  coverStyle: 'full' as const,
  cardStyle: 'solid' as const,
  cornerRadius: 'soft' as const,
  photoFrame: 'arch' as const,
  galleryStyle: 'grid' as const,
  sectionDivider: 'diamond' as const,
  bgOverlayTone: 'dark' as const,
  bgOverlayOpacity: 0.35,
  navbarStyle: 'floating-pill' as const,
};

const DEFAULT_ENTRANCE = {
  coverTransition: 'slide-up' as const,
  sectionReveal: 'fade-up' as const,
  speed: 'normal' as const,
};

async function compressImageIfNeeded(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.size <= 1.5 * 1024 * 1024 || file.type === 'image/png') {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => resolve(blob && blob.size < file.size ? blob : file),
        'image/webp',
        0.86,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export function TemplateStudio({
  mode,
  templateId,
  userRole = 'SUPER_ADMIN',
  onSwitchToImport,
  initialData,
}: TemplateStudioProps) {
  const router = useRouter();
  const isSuperAdmin = userRole === 'SUPER_ADMIN';

  const defaultCatalogItem = FIXED_CATALOG_TEMPLATES[0];
  const defaultInitialConfig = hydrateCanvasElementsFromConfig(
    initialData?.config || defaultCatalogItem.config,
  );
  const defaultInitialName =
    initialData?.name || (mode === 'create' ? 'Template Baru' : 'Untitled Template');

  const [selectedCatalogId, setSelectedCatalogId] = useState<string>(
    mode === 'create' ? defaultCatalogItem.id : '',
  );

  const [initialSnapshot, setInitialSnapshot] = useState<EditorSnapshot>(() =>
    createEditorSnapshot(defaultInitialName, defaultInitialConfig),
  );
  const [currentSnapshot, setCurrentSnapshot] = useState<EditorSnapshot>(() =>
    createEditorSnapshot(defaultInitialName, defaultInitialConfig),
  );

  // Undo / Redo History
  const [history, setHistory] = useState<EditorSnapshot[]>(() => [
    createEditorSnapshot(defaultInitialName, defaultInitialConfig),
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const applySnapshot = useCallback(
    (updater: EditorSnapshot | ((prev: EditorSnapshot) => EditorSnapshot)) => {
      setCurrentSnapshot((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        setHistory((hist) => {
          const sliced = hist.slice(0, historyIndex + 1);
          const appended = [...sliced, next].slice(-30);
          setHistoryIndex(appended.length - 1);
          return appended;
        });
        return next;
      });
    },
    [historyIndex],
  );

  const handleUndo = () => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setCurrentSnapshot(history[nextIdx]);
  };

  const handleRedo = () => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setCurrentSnapshot(history[nextIdx]);
  };

  // Studio Workspace UI States
  const [activeRailTab, setActiveRailTab] = useState<LeftRailTab>('data');
  const [mediaSubTab, setMediaSubTab] = useState<'asetku' | 'latar' | 'ornamen'>('latar');
  const [inspectorBrowseTab, setInspectorBrowseTab] = useState<'bagian' | 'lapisan'>('bagian');
  const [scrollToSectionId, setScrollToSectionId] = useState<string | null>(null);
  const [activeInspectorTab, setActiveInspectorTab] = useState<RightInspectorTab>('isi');
  const [previewFocus, setPreviewFocus] = useState<'cover' | 'page'>('cover');
  const [previewDevice, setPreviewDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [replayNonce, setReplayNonce] = useState<number>(0);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<MobileSheetTab>('data');

  const [saving, setSaving] = useState(false);
  const [previewAssets, setPreviewAssets] = useState<LocalAssetBlob[]>([]);
  const [newThemeCode, setNewThemeCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  // Preview iframe ref & canonical origin (fixes 410 GONE)
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const nextElementSeqRef = useRef(1);
  const canvasStageRef = useRef<HTMLElement>(null);
  const [mobileFitScale, setMobileFitScale] = useState(0.75);
  const invitationOrigin = getCanonicalInvitationOrigin();

  useEffect(() => {
    const el = canvasStageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      const availH = Math.max(320, rect.height - 124);
      const availW = Math.max(260, rect.width - 40);
      const scale = Math.min(1, availH / 780, availW / 390);
      setMobileFitScale(Math.max(0.55, Number(scale.toFixed(3))));
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const previewSrc = `${invitationOrigin}/preview/template`;
  const [iframeStatus, setIframeStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [previewHandshakeNonce, setPreviewHandshakeNonce] = useState(0);

  const dirty = isEditorDirty(initialSnapshot, currentSnapshot) || previewAssets.some((a) => a.dirty);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(
      (initialData?.assets ?? []).map(async (asset) => {
        const response = await fetch(`/api/template-assets/${encodeURIComponent(asset.id)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Aset preview belum dapat dimuat. Muat ulang halaman.');
        return {
          id: asset.id,
          slot: asset.slot,
          order: asset.order,
          blob: await response.blob(),
          dirty: false,
        } as LocalAssetBlob;
      }),
    )
      .then((assets) => {
        if (!controller.signal.aborted) setPreviewAssets(assets);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setErrorMessage(error instanceof Error ? error.message : 'Preview gagal dimuat.');
        }
      });
    return () => controller.abort();
  }, [initialData?.assets]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  // Create object URLs for local asset thumbnails
  const ornamentThumbs = useMemo(() => {
    const ornaments = previewAssets
      .filter((a) => a.slot === 'ornament')
      .sort((a, b) => a.order - b.order);
    return ornaments.map((orn) => ({
      order: orn.order,
      label: orn.name || `Ornamen ${orn.order + 1}`,
      previewUrl: URL.createObjectURL(orn.blob),
    }));
  }, [previewAssets]);

  useEffect(() => {
    return () => {
      ornamentThumbs.forEach((o) => URL.revokeObjectURL(o.previewUrl));
    };
  }, [ornamentThumbs]);

  const sendPreviewUpdate = useCallback(
    (snapshot: EditorSnapshot, focusOverride?: 'cover' | 'page', replayOverride?: number) => {
      const iframe = iframeRef.current;
      if (!iframe || !iframe.contentWindow || !invitationOrigin) return;
      try {
        const baseMsg = buildPreviewMessage(snapshot);
        iframe.contentWindow.postMessage(
          {
            ...baseMsg,
            payload: {
              ...baseMsg.payload,
              previewFocus: focusOverride ?? previewFocus,
              replayNonce: replayOverride ?? replayNonce,
              selectedLayerId,
              scrollToSectionId,
              assets: previewAssets.map(({ slot, order, blob }) => ({
                slot,
                order,
                blob,
              })),
            },
          },
          invitationOrigin,
        );
      } catch {
        // Ignore cross-origin postMessage failure
      }
    },
    [invitationOrigin, previewAssets, previewFocus, replayNonce, selectedLayerId, scrollToSectionId],
  );

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== invitationOrigin) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (!event.data || typeof event.data !== 'object') return;

      if (event.data.type === 'PREVIEW_READY') {
        // The preview's listener is attached only after hydration, which can
        // happen after the iframe onLoad event. Always resend on READY.
        setIframeStatus('ready');
        setPreviewHandshakeNonce((n) => n + 1);
      } else if (event.data.type === 'PREVIEW_LAYER_SELECTED') {
        const layerId = event.data.payload?.layerId ?? null;
        setSelectedLayerId(layerId);
        if (layerId) {
          setActiveInspectorTab('atur');
        }
      } else if (event.data.type === 'PREVIEW_LAYER_TRANSFORM') {
        const { layerId, x, y, width } = event.data.payload || {};
        if (!layerId) return;
        applySnapshot((prev) => {
          const elTarget = (prev.config.canvasElements ?? []).find((e) => e.id === layerId);
          if (elTarget) {
            return {
              ...prev,
              config: upsertCanvasElement(prev.config, {
                ...elTarget,
                ...(typeof x === 'number' ? { x } : {}),
                ...(typeof y === 'number' ? { y } : {}),
                ...(typeof width === 'number' ? { width } : {}),
              }),
            };
          }
          const target = (prev.config.animatedLayers ?? []).find((l) => l.id === layerId);
          if (!target) return prev;
          return {
            ...prev,
            config: upsertAnimatedLayer(prev.config, {
              ...target,
              ...(typeof x === 'number' ? { x } : {}),
              ...(typeof y === 'number' ? { y } : {}),
              ...(typeof width === 'number' ? { width } : {}),
            }),
          };
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [invitationOrigin, applySnapshot]);

  // Send preview update whenever currentSnapshot changes
  useEffect(() => {
    if (iframeStatus === 'ready') {
      sendPreviewUpdate(currentSnapshot);
    }
  }, [currentSnapshot, iframeStatus, previewFocus, replayNonce, sendPreviewUpdate, previewHandshakeNonce]);

  // Retry initial handshake briefly in case iframe finishes hydrating after onLoad
  useEffect(() => {
    if (iframeStatus !== 'loading') return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      sendPreviewUpdate(currentSnapshot);
      if (attempts >= 8) clearInterval(timer);
    }, 600);
    return () => clearInterval(timer);
  }, [iframeStatus, currentSnapshot, sendPreviewUpdate]);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleBack = () => {
    if (dirty && !window.confirm('Ada perubahan belum disimpan. Yakin ingin keluar?')) return;
    router.push('/templates');
  };

  const upsertLocalAsset = (
    slot: LocalAssetBlob['slot'],
    order: number,
    blob: Blob,
    name?: string,
  ) => {
    setPreviewAssets((prev) => [
      ...prev.filter((a) => !(a.slot === slot && a.order === order)),
      { slot, order, blob, name, dirty: true },
    ]);
  };

  const removeLocalAsset = (slot: LocalAssetBlob['slot'], order: number) => {
    const target = previewAssets.find((a) => a.slot === slot && a.order === order);
    setPreviewAssets((prev) => prev.filter((a) => !(a.slot === slot && a.order === order)));
    if (mode === 'edit' && templateId && target?.id) {
      void fetch(`/api/templates/${encodeURIComponent(templateId)}/assets/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
      }).catch(() => undefined);
    }
  };

  const handleResetScopeLayout = (scope: 'cover' | 'page') => {
    applySnapshot((prev) => {
      const layers = (prev.config.animatedLayers ?? []).map((layer, idx) => {
        if (layer.scope !== scope) return layer;
        const positions = [
          { x: 18, y: 18 },
          { x: 82, y: 18 },
          { x: 18, y: 82 },
          { x: 82, y: 82 },
        ];
        const pos = positions[idx % positions.length];
        return {
          ...layer,
          x: pos.x,
          y: pos.y,
          width: 28,
          rotation: 0,
          flipX: false,
          flipY: false,
        };
      });
      return {
        ...prev,
        config: {
          ...prev.config,
          animatedLayers: layers,
        },
      };
    });
    showToast(`Tata letak ${scope === 'cover' ? 'sampul' : 'isi undangan'} dikembalikan.`);
  };

  const handleBackgroundUpload = async (file: File) => {
    setErrorMessage(null);
    const isVideo = file.type === 'video/mp4' || file.type === 'video/webm';
    if (isVideo) {
      if (file.size > 8 * 1024 * 1024) {
        setErrorMessage('Video latar maksimal 8 MB agar undangan tetap ringan dibuka tamu.');
        return;
      }
      upsertLocalAsset('background', 0, file, file.name);
      applySnapshot((prev) => ({
        ...prev,
        config: updateBackgroundMedia(prev.config, { type: 'video', scope: prev.config.backgroundMedia?.scope ?? 'cover' }),
      }));
      showToast('Video latar berhasil dipasang ke preview.');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMessage('Background hanya mendukung foto PNG/JPEG/WebP atau video MP4/WebM.');
      return;
    }
    const processed = await compressImageIfNeeded(file);
    if (processed.size > 5 * 1024 * 1024) {
      setErrorMessage('Ukuran gambar latar melebihi 5 MB.');
      return;
    }
    upsertLocalAsset('background', 0, processed, file.name);
    applySnapshot((prev) => ({
      ...prev,
      config: updateBackgroundMedia(prev.config, { type: 'image', scope: prev.config.backgroundMedia?.scope ?? 'cover' }),
    }));
    showToast('Gambar latar berhasil dipasang.');
  };

  const handleThumbnailUpload = async (file: File) => {
    setErrorMessage(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMessage('Thumbnail hanya mendukung PNG, JPEG, atau WebP.');
      return;
    }
    const processed = await compressImageIfNeeded(file);
    upsertLocalAsset('thumbnail', 0, processed, file.name);
    showToast('Thumbnail katalog diperbarui.');
  };

  const handleUseBgAsThumbnail = () => {
    const bg = previewAssets.find((a) => a.slot === 'background' && a.order === 0);
    if (!bg || bg.blob.type.startsWith('video/')) {
      setErrorMessage('Pilih foto background terlebih dahulu untuk dijadikan thumbnail.');
      return;
    }
    upsertLocalAsset('thumbnail', 0, bg.blob, 'thumbnail-from-bg.webp');
    showToast('Foto latar disalin menjadi thumbnail katalog.');
  };

  const handleMusicUpload = (file: File) => {
    setErrorMessage(null);
    if (file.type !== 'audio/mpeg' && !file.name.toLowerCase().endsWith('.mp3')) {
      setErrorMessage('Slot musik latar hanya menerima file MP3.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMessage('Ukuran file MP3 maksimal 10 MB.');
      return;
    }
    upsertLocalAsset('music', 0, file, file.name);
    showToast('Musik latar MP3 siap diputar.');
  };

  const handleOrnamentUpload = async (file: File) => {
    setErrorMessage(null);
    if (!['image/png', 'image/webp'].includes(file.type)) {
      setErrorMessage('Aset layer animasi harus berformat PNG atau WebP transparan.');
      return;
    }
    const usedOrders = new Set(
      previewAssets.filter((a) => a.slot === 'ornament').map((a) => a.order),
    );
    let nextOrder = -1;
    for (let i = 0; i < 8; i++) {
      if (!usedOrders.has(i)) {
        nextOrder = i;
        break;
      }
    }
    if (nextOrder === -1) {
      setErrorMessage('Maksimal 8 aset ornamen per template.');
      return;
    }
    const processed = await compressImageIfNeeded(file);
    upsertLocalAsset('ornament', nextOrder, processed, file.name);
    handleAddLayerFromOrnament(nextOrder, file.name.replace(/\.[^.]+$/, ''));
  };

  const handleAddLayerFromOrnament = (ornamentOrder: number, labelPrefix?: string) => {
    const id = `layer_${Date.now().toString(36)}_${ornamentOrder}`;
    const newLayer: AnimatedLayerConfig = {
      id,
      assetOrder: ornamentOrder,
      label: labelPrefix || `Aset ${ornamentOrder + 1}`,
      scope: previewFocus === 'cover' ? 'cover' : 'hero',
      x: 50,
      y: 35,
      width: 24,
      zIndex: 5,
      opacity: 1,
      enterAnimation: 'fade-in',
      animation: 'float-slow',
      durationSec: 6,
      parallax: false,
      hidden: false,
    };
    applySnapshot((prev) => ({
      ...prev,
      config: upsertAnimatedLayer(prev.config, newLayer),
    }));
    setSelectedLayerId(id);
    setActiveInspectorTab('gerak');
  };

  const handleSave = async (publishAfterSave = false) => {
    setErrorMessage(null);
    const validation = validateEditorState(currentSnapshot);
    if (!validation.valid) {
      setErrorMessage(validation.errors[0]?.message || 'Validasi gagal');
      return;
    }
    let effectiveThemeCode = newThemeCode.trim();
    if (mode === 'create' && !effectiveThemeCode) {
      // Code left empty: generate one from the template name.
      effectiveThemeCode = deriveThemeCode(currentSnapshot.name, Date.now().toString(36).slice(-4));
      setNewThemeCode(effectiveThemeCode);
    }
    if (mode === 'create' && !/^[A-Z][A-Z0-9_]{2,59}$/.test(effectiveThemeCode)) {
      setErrorMessage('Kode template wajib 3-60 karakter huruf kapital, angka, atau underscore (contoh: FANTASY_LAKE).');
      setActiveRailTab('data');
      window.setTimeout(() => {
        const input = document.getElementById('template-code-input');
        input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        input?.focus();
      }, 50);
      return;
    }

    setSaving(true);
    try {
      const themeCode = mode === 'create' ? effectiveThemeCode : initialData?.themeCode || 'GENERIC';
      const payload = buildTemplatePayload(currentSnapshot, mode, themeCode);

      if (mode === 'create') {
        const manifestJson = JSON.stringify({ ...payload, schemaVersion: 1, renderer: 'GENERIC' });
        const formData = buildTemplatePackageFormData({
          manifest: parsePackageManifest(manifestJson),
          manifestJson,
          assets: previewAssets.map(({ slot, order, blob, name }, idx) => ({
            fieldName: `asset_${idx}`,
            slot,
            order,
            path: name || `${slot}_${order}`,
            blob,
          })),
          sourceName: 'Studio',
        });
        const res = await fetch('/api/templates/package', { method: 'POST', body: formData });
        if (res.status === 401) {
          router.push('/login');
          return;
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || 'Gagal menyimpan draft template');
        }
        const created = await res.json().catch(() => null);
        if (publishAfterSave && isSuperAdmin && created?.id) {
          await fetch(`/api/templates/${created.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'PUBLISHED' }),
          });
        }
        setInitialSnapshot(currentSnapshot);
        showToast(publishAfterSave ? 'Template disimpan & ditayangkan.' : 'Draft template berhasil disimpan.');
        setTimeout(() => router.push('/templates'), 900);
        return;
      }

      // Edit mode
      const patchRes = await fetch(`/api/templates/${templateId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          publishAfterSave && isSuperAdmin
            ? { ...payload, status: 'PUBLISHED' }
            : payload,
        ),
      });
      if (patchRes.status === 401) {
        router.push('/login');
        return;
      }
      if (!patchRes.ok) {
        const errData = await patchRes.json().catch(() => ({}));
        throw new Error(errData.message || 'Gagal memperbarui template');
      }

      const dirtyAssets = previewAssets.filter((a) => a.dirty);
      if (dirtyAssets.length > 0 && templateId) {
        const assetForm = new FormData();
        const meta = dirtyAssets.map((a, idx) => {
          const fieldName = `asset_${idx}`;
          assetForm.append(fieldName, a.blob, a.name || `${a.slot}_${a.order}`);
          return { fieldName, slot: a.slot, order: a.order };
        });
        assetForm.append('assets', JSON.stringify(meta));
        const assetRes = await fetch(`/api/templates/${templateId}/assets`, {
          method: 'POST',
          body: assetForm,
        });
        if (!assetRes.ok) {
          const errAsset = await assetRes.json().catch(() => ({}));
          throw new Error(errAsset.message || 'Konfigurasi tersimpan, tetapi upload aset gagal.');
        }
      }

      setPreviewAssets((prev) => prev.map((a) => ({ ...a, dirty: false })));
      setInitialSnapshot(currentSnapshot);
      showToast(publishAfterSave ? 'Perubahan disimpan & ditayangkan.' : 'Perubahan template tersimpan.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (mode !== 'edit' || !initialData?.themeCode) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      const dupCode = `${initialData.themeCode.slice(0, 48)}_COPY_${Date.now().toString(36).slice(-4).toUpperCase()}`;
      const dupSnapshot: EditorSnapshot = {
        name: `${currentSnapshot.name} (Salinan)`,
        config: currentSnapshot.config,
      };
      const payload = buildTemplatePayload(dupSnapshot, 'create', dupCode);
      const manifestJson = JSON.stringify({ ...payload, schemaVersion: 1, renderer: 'GENERIC' });
      const formData = buildTemplatePackageFormData({
        manifest: parsePackageManifest(manifestJson),
        manifestJson,
        assets: previewAssets.map(({ slot, order, blob, name }, idx) => ({
          fieldName: `asset_${idx}`,
          slot,
          order,
          path: name || `${slot}_${order}`,
          blob,
        })),
        sourceName: 'StudioDuplicate',
      });
      const res = await fetch('/api/templates/package', { method: 'POST', body: formData });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Gagal menduplikat template');
      }
      const created = await res.json();
      showToast('Template berhasil diduplikat.');
      if (created?.id) {
        router.push(`/templates/${created.id}/edit`);
      } else {
        router.push('/templates');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menduplikat template');
    } finally {
      setSaving(false);
    }
  };

  const layout = { ...DEFAULT_LAYOUT, ...(currentSnapshot.config.layout ?? {}) };
  const entrance = { ...DEFAULT_ENTRANCE, ...(currentSnapshot.config.entrance ?? {}) };
  const bgMedia = currentSnapshot.config.backgroundMedia ?? { type: 'color', scope: 'cover' };
  const catalogMeta = currentSnapshot.config.catalogMeta ?? { category: 'Editorial', tagline: '', language: 'id' };
  const animatedLayers = currentSnapshot.config.animatedLayers ?? [];
  const canvasElements = currentSnapshot.config.canvasElements ?? [];
  const selectedLayer = animatedLayers.find((l) => l.id === selectedLayerId) ?? null;
  const selectedElement = canvasElements.find((e) => e.id === selectedLayerId) ?? null;

  const handleAddCanvasElement = (preset: 'heading' | 'body' | 'couple' | 'photo' | 'button' | 'divider') => {
    const scope = previewFocus === 'cover' ? 'cover' : 'page';
    const seq = nextElementSeqRef.current++;
    const id = `el_${preset}_${seq}_${canvasElements.length}`;
    const primary = currentSnapshot.config.theme.primaryColor || '#19382C';
    const secondary = currentSnapshot.config.theme.secondaryColor || '#C5A365';

    const base: CanvasElement = {
      id,
      kind:
        preset === 'photo'
          ? 'photoFrame'
          : preset === 'button'
            ? 'button'
            : preset === 'divider'
              ? 'divider'
              : 'text',
      label:
        preset === 'heading'
          ? 'Judul Baru'
          : preset === 'body'
            ? 'Paragraf Baru'
            : preset === 'couple'
              ? 'Nama Mempelai'
              : preset === 'photo'
                ? 'Bingkai Foto'
                : preset === 'button'
                  ? 'Tombol Aksi'
                  : 'Garis Pemisah',
      scope,
      positionMode: 'free',
      x: 50,
      y: 50,
      width: preset === 'photo' ? 50 : preset === 'divider' ? 48 : 80,
      zIndex: 8,
      opacity: 1,
      text:
        preset === 'heading'
          ? 'Judul Undangan'
          : preset === 'body'
            ? 'Tulis kalimat undangan Anda di sini.'
            : preset === 'button'
              ? 'Buka Undangan'
              : undefined,
      bindingKey: preset === 'couple' ? 'coupleTitle' : 'none',
      buttonAction: preset === 'button' ? 'open-cover' : 'none',
      fontFamily: preset === 'heading' || preset === 'couple' ? 'heading' : 'body',
      fontSizePx: preset === 'heading' || preset === 'couple' ? 28 : 14,
      color: preset === 'button' ? '#FFFFFF' : preset === 'divider' ? secondary : primary,
      bgColor: preset === 'button' ? primary : undefined,
      frameShape: preset === 'photo' ? 'arch' : 'none',
    };

    applySnapshot((prev) => ({
      ...prev,
      config: upsertCanvasElement(prev.config, base),
    }));
    setSelectedLayerId(id);
    setActiveInspectorTab('isi');
  };

  const bgAsset = previewAssets.find((a) => a.slot === 'background' && a.order === 0);
  const thumbAsset = previewAssets.find((a) => a.slot === 'thumbnail' && a.order === 0);
  const musicAsset = previewAssets.find((a) => a.slot === 'music' && a.order === 0);
  const enabledSections = currentSnapshot.config.sections.filter((s) => s.enabled);

  return (
    <div className="irv-studio">
      {/* 1. Top Floating Pill Bar (3 Separate Floating Islands) */}
      <header className="irv-studio__topbar">
        <div className="irv-pill irv-pill--left">
          <button
            type="button"
            className="irv-icon-pill-btn"
            onClick={handleBack}
            title="Kembali ke katalog"
            aria-label="Kembali ke katalog"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <div className="irv-topbar-title-wrap">
            <input
              type="text"
              className="irv-topbar-name-input"
              value={currentSnapshot.name}
              onChange={(e) =>
                applySnapshot((prev) => ({ ...prev, name: e.target.value }))
              }
              aria-label="Nama template"
            />
            <span className="irv-topbar-status">
              {initialData?.status === 'PUBLISHED' ? 'Tayang' : 'Draft'} ·{' '}
              {dirty ? 'Belum disimpan' : 'Tersimpan'}
            </span>
          </div>
          {onSwitchToImport && (
            <div className="irv-segmented irv-segmented--compact">
              <button type="button" className="irv-segmented__btn irv-segmented__btn--active">
                Studio Visual
              </button>
              <button
                type="button"
                className="irv-segmented__btn"
                onClick={onSwitchToImport}
              >
                Impor ZIP
              </button>
            </div>
          )}
        </div>

        <div className="irv-pill irv-pill--center">
          <div className="irv-undo-group">
            <button
              type="button"
              className="irv-icon-pill-btn"
              onClick={handleUndo}
              disabled={historyIndex <= 0}
              title="Undo"
              aria-label="Undo"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 14 4 9 9 4" /><path d="M20 20v-7a4 4 0 0 0-4-4H4" /></svg>
            </button>
            <button
              type="button"
              className="irv-icon-pill-btn"
              onClick={handleRedo}
              disabled={historyIndex >= history.length - 1}
              title="Redo"
              aria-label="Redo"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 14 20 9 15 4" /><path d="M4 20v-7a4 4 0 0 1 4-4h12" /></svg>
            </button>
          </div>

          <div className="irv-segmented">
            <button
              type="button"
              className={`irv-segmented__btn ${previewFocus === 'cover' ? 'irv-segmented__btn--active' : ''}`}
              onClick={() => {
                setScrollToSectionId(null);
                setPreviewFocus('cover');
              }}
            >
              Sampul
            </button>
            <button
              type="button"
              className={`irv-segmented__btn ${previewFocus === 'page' ? 'irv-segmented__btn--active' : ''}`}
              onClick={() => {
                setScrollToSectionId(null);
                setPreviewFocus('page');
              }}
            >
              Isi Undangan
            </button>
          </div>

          <div className="irv-segmented">
            <button
              type="button"
              className={`irv-segmented__btn ${previewDevice === 'mobile' ? 'irv-segmented__btn--active' : ''}`}
              onClick={() => setPreviewDevice('mobile')}
              title="Tampilan HP"
              aria-label="Tampilan HP"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="6" y="2" width="12" height="20" rx="2" /><line x1="12" y1="18" x2="12.01" y2="18" /></svg>
            </button>
            <button
              type="button"
              className={`irv-segmented__btn ${previewDevice === 'desktop' ? 'irv-segmented__btn--active' : ''}`}
              onClick={() => setPreviewDevice('desktop')}
              title="Tampilan Desktop"
              aria-label="Tampilan Desktop"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></svg>
            </button>
          </div>

          <button
            type="button"
            className="irv-pill-action-btn"
            onClick={() => setReplayNonce((n) => n + 1)}
            title="Putar ulang animasi masuk"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3" /></svg>
            <span>Putar Ulang</span>
          </button>
        </div>

        <div className="irv-pill irv-pill--right">
          {mode === 'edit' && (
            <button
              type="button"
              className="irv-pill-action-btn"
              onClick={handleDuplicate}
              disabled={saving}
            >
              Duplikat
            </button>
          )}
          <button
            type="button"
            className="irv-btn-emerald"
            onClick={() => handleSave(false)}
            disabled={saving}
          >
            {saving ? 'Menyimpan...' : 'Simpan Draft'}
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              className="irv-btn-gold"
              onClick={() => handleSave(true)}
              disabled={saving}
            >
              Tayangkan
            </button>
          )}
        </div>
      </header>

      {errorMessage && (
        <div className="irv-floating-alert" role="alert">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} aria-label="Tutup pesan error">
            ✕
          </button>
        </div>
      )}

      {/* Main 3-Zone Workspace */}
      <div className={`irv-studio__workspace ${mobileSheetOpen ? 'irv-studio__workspace--sheet-open' : ''}`}>
        {mobileSheetOpen && (
          <div
            className="irv-mobile-backdrop"
            onClick={() => setMobileSheetOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* 2. Left Floating Icon Rail + Tool Drawer */}
        <aside className={`irv-left-dock ${mobileSheetOpen && mobileSheetTab !== 'gerak' ? 'irv-mobile-panel--active' : ''}`}>
          <nav className="irv-icon-rail" aria-label="Menu Alat Studio">
            {(
              [
                { id: 'persiapan', label: 'Persiapan', icon: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg> },
                { id: 'data', label: 'Data', icon: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg> },
                { id: 'media', label: 'Media', icon: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg> },
                { id: 'tambah', label: 'Tambah', icon: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="12" y1="8" x2="12" y2="16" /><line x1="8" y1="12" x2="16" y2="12" /></svg> },
                { id: 'gaya', label: 'Gaya', icon: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><circle cx="13.5" cy="6.5" r=".5" /><circle cx="17.5" cy="10.5" r=".5" /><circle cx="8.5" cy="7.5" r=".5" /><circle cx="6.5" cy="12.5" r=".5" /><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6Z" /></svg> },
                { id: 'riwayat', label: 'Riwayat', icon: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>, bottom: true },
              ] as ReadonlyArray<{ id: LeftRailTab; label: string; icon: React.ReactNode; bottom?: boolean }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`irv-rail-btn ${activeRailTab === tab.id ? 'irv-rail-btn--active' : ''} ${tab.bottom ? 'irv-rail-btn--bottom' : ''}`}
                onClick={() => setActiveRailTab(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>

          <div className="irv-floating-card irv-tool-drawer">
            <div className="irv-drawer-head">
              <h2 className="irv-drawer-title">
                {activeRailTab === 'persiapan' && 'Persiapan Template'}
                {activeRailTab === 'data' && 'Data & Isian Cepat'}
                {activeRailTab === 'media' && 'Media & Ornamen'}
                {activeRailTab === 'tambah' && 'Tambah Blok & Layer'}
                {activeRailTab === 'gaya' && 'Tata Letak & Bingkai'}
                {activeRailTab === 'riwayat' && 'Riwayat & Reset'}
              </h2>
              <button
                type="button"
                className="irv-icon-pill-btn irv-mobile-close-btn"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Tutup panel"
              >
                ✕
              </button>
            </div>

            <div className="irv-drawer-body">
              {activeRailTab === 'persiapan' && (
                <StudioPersiapanPanel
                  snapshot={currentSnapshot}
                  hasBackground={Boolean(bgAsset)}
                  hasMusic={Boolean(musicAsset)}
                  ornamentCount={ornamentThumbs.length}
                  onJumpToTab={(tab) => setActiveRailTab(tab)}
                  onSave={() => void handleSave()}
                  saving={saving}
                />
              )}

              {activeRailTab === 'data' && (
                <div className="studio-drawer-stack">
                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Data Contoh (Preview &amp; Isian Cepat)</span>
                    </div>
                    <div className="studio-drawer-stack" style={{ gap: '0.55rem' }}>
                      <div className="studio-field">
                        <label className="studio-label">Mempelai Wanita</label>
                        <input
                          className="studio-input"
                          placeholder="Contoh: Sifa"
                          value={currentSnapshot.config.sampleData?.partnerOneName ?? ''}
                          onChange={(e) =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateSampleData(prev.config, { partnerOneName: e.target.value }),
                            }))
                          }
                        />
                      </div>
                      <div className="studio-field">
                        <label className="studio-label">Mempelai Pria</label>
                        <input
                          className="studio-input"
                          placeholder="Contoh: Satya"
                          value={currentSnapshot.config.sampleData?.partnerTwoName ?? ''}
                          onChange={(e) =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateSampleData(prev.config, { partnerTwoName: e.target.value }),
                            }))
                          }
                        />
                      </div>
                      <div className="studio-field">
                        <label className="studio-label">Tanggal Acara Contoh</label>
                        <input
                          type="text"
                          className="studio-input"
                          placeholder="Contoh: 25 Desember 2026"
                          value={currentSnapshot.config.sampleData?.eventDateLabel ?? ''}
                          onChange={(e) =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateSampleData(prev.config, { eventDateLabel: e.target.value }),
                            }))
                          }
                        />
                      </div>
                      <div className="studio-field">
                        <label className="studio-label">Kalimat Pembuka</label>
                        <textarea
                          className="studio-input"
                          rows={2}
                          placeholder="Teks pembuka undangan..."
                          value={currentSnapshot.config.sampleData?.introText ?? ''}
                          onChange={(e) =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateSampleData(prev.config, { introText: e.target.value }),
                            }))
                          }
                        />
                      </div>
                      <div className="studio-field">
                        <label className="studio-label">Kalimat Penutup</label>
                        <textarea
                          className="studio-input"
                          rows={2}
                          placeholder="Teks penutup / terima kasih..."
                          value={currentSnapshot.config.sampleData?.closingText ?? ''}
                          onChange={(e) =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateSampleData(prev.config, { closingText: e.target.value }),
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Isian Cepat (Lompat ke Seksi)</span>
                    </div>
                    <div className="irv-quick-jump-list">
                      {[
                        { id: 'cover', label: 'Sampul Pembuka' },
                        { id: 'hero', label: 'Profil Mempelai' },
                        { id: 'eventDetails', label: 'Jadwal & Lokasi' },
                        { id: 'story', label: 'Kisah Cinta' },
                        { id: 'gallery', label: 'Galeri Foto' },
                        { id: 'countdown', label: 'Hitung Mundur' },
                      ].map((sec) => (
                        <div key={sec.id} className="irv-quick-jump-row">
                          <span>{sec.label}</span>
                          <button
                            type="button"
                            className="irv-icon-pill-btn"
                            title={`Lihat ${sec.label} di kanvas`}
                            onClick={() => {
                              setPreviewFocus(sec.id === 'cover' ? 'cover' : 'page');
                              setScrollToSectionId(sec.id);
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {mode === 'create' && (
                    <div className="studio-field">
                      <label className="studio-label" htmlFor="template-code-input">
                        Kode Template Unik
                      </label>
                      <input
                        id="template-code-input"
                        className="studio-input"
                        value={newThemeCode}
                        onChange={(e) => setNewThemeCode(e.target.value.toUpperCase())}
                        placeholder="Kosongkan untuk dibuat otomatis dari nama"
                        maxLength={60}
                      />
                    </div>
                  )}

                  <div className="studio-field">
                    <label className="studio-label" htmlFor="tpl-category">Kategori Katalog</label>
                    <select
                      id="tpl-category"
                      className="studio-select"
                      value={catalogMeta.category || 'Editorial'}
                      onChange={(e) =>
                        applySnapshot((prev) => ({
                          ...prev,
                          config: updateCatalogMeta(prev.config, { category: e.target.value }),
                        }))
                      }
                    >
                      <option value="Adat">Adat &amp; Tradisional</option>
                      <option value="Fantasi">Fantasi &amp; Sinematik</option>
                      <option value="Floral">Floral &amp; Garden</option>
                      <option value="Minimalis">Minimalis Modern</option>
                      <option value="Editorial">Editorial Mewah</option>
                    </select>
                  </div>

                  <div className="studio-field">
                    <label className="studio-label" htmlFor="tpl-tagline">Deskripsi Singkat (1 Baris)</label>
                    <input
                      id="tpl-tagline"
                      className="studio-input"
                      maxLength={140}
                      value={catalogMeta.tagline || ''}
                      onChange={(e) =>
                        applySnapshot((prev) => ({
                          ...prev,
                          config: updateCatalogMeta(prev.config, { tagline: e.target.value }),
                        }))
                      }
                      placeholder="Nuansa senja danau dengan ornamen emas"
                    />
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Bahasa Label Bawaan</span>
                    <div className="irv-chip-row">
                      {(['id', 'en'] as const).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          className={`irv-chip ${catalogMeta.language === lang ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateCatalogMeta(prev.config, { language: lang }),
                            }))
                          }
                        >
                          {lang === 'id' ? 'Indonesia' : 'English'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Thumbnail Katalog</span>
                    </div>
                    <div className="irv-inline-actions">
                      <label className="studio-upload-btn" style={{ flex: 1 }}>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleThumbnailUpload(f);
                            e.target.value = '';
                          }}
                        />
                        <span>{thumbAsset ? 'Ganti Thumbnail' : 'Upload Thumbnail'}</span>
                      </label>
                      <button
                        type="button"
                        className="irv-chip"
                        onClick={handleUseBgAsThumbnail}
                        title="Pakai gambar latar sebagai thumbnail"
                      >
                        Pakai Latar
                      </button>
                    </div>
                  </div>

                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Preset Warna Awal</span>
                    </div>
                    <div className="irv-preset-list">
                      {FIXED_CATALOG_TEMPLATES.map((item: CatalogTemplate) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`irv-preset-row ${selectedCatalogId === item.id ? 'irv-preset-row--active' : ''}`}
                          onClick={() => {
                            setSelectedCatalogId(item.id);
                            applySnapshot((prev) => ({
                              name: prev.name,
                              config: {
                                ...JSON.parse(JSON.stringify(item.config)),
                                layout: prev.config.layout,
                                entrance: prev.config.entrance,
                                backgroundMedia: prev.config.backgroundMedia,
                                animatedLayers: prev.config.animatedLayers,
                                catalogMeta: prev.config.catalogMeta,
                              },
                            }));
                          }}
                        >
                          <span>{item.name}</span>
                          <span className="irv-swatch-dots">
                            <i style={{ background: item.config.theme.primaryColor }} />
                            <i style={{ background: item.config.theme.secondaryColor }} />
                            <i style={{ background: item.config.theme.backgroundColor }} />
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <ColorControls
                    colors={currentSnapshot.config.theme}
                    onChange={(key, value) =>
                      applySnapshot((prev) => ({
                        ...prev,
                        config: updateThemeColor(prev.config, key, value),
                      }))
                    }
                    disabled={saving}
                  />

                  <TypographyControls
                    typography={currentSnapshot.config.typography}
                    onChange={(key, value) =>
                      applySnapshot((prev) => ({
                        ...prev,
                        config: updateTypography(prev.config, key, value),
                      }))
                    }
                    disabled={saving}
                  />
                </div>
              )}

              {activeRailTab === 'media' && (
                <div className="studio-drawer-stack">
                  <div className="irv-segmented-tabs">
                    {([
                      { id: 'latar', label: 'Latar & Musik' },
                      { id: 'ornamen', label: 'Ornamen' },
                      { id: 'asetku', label: 'Asetku' },
                    ] as const).map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        className={`irv-segmented-btn ${mediaSubTab === sub.id ? 'irv-segmented-btn--active' : ''}`}
                        onClick={() => setMediaSubTab(sub.id)}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>

                  {mediaSubTab === 'asetku' && (
                    <div className="studio-drawer-stack">
                      <p className="studio-field__hint">
                        Semua aset lokal &amp; terunggah pada template ini ({previewAssets.length} file).
                      </p>
                      {previewAssets.length === 0 ? (
                        <div className="studio-empty-box">Belum ada aset diunggah.</div>
                      ) : (
                        <div className="irv-asset-grid">
                          {previewAssets.map((asset) => (
                            <div key={`${asset.slot}-${asset.order}`} className="irv-asset-card">
                              <span className="irv-asset-slot">{asset.slot} #{asset.order + 1}</span>
                              <span className="irv-asset-size">{(asset.blob.size / 1024).toFixed(0)} KB</span>
                              <button
                                type="button"
                                className="irv-asset-del"
                                onClick={() => removeLocalAsset(asset.slot, asset.order)}
                              >
                                Hapus
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {mediaSubTab === 'ornamen' && (
                    <AnimatedLayersPanel
                      layers={animatedLayers}
                      selectedLayerId={selectedLayerId}
                      availableOrnaments={ornamentThumbs}
                      onSelectLayer={(id) => {
                        setSelectedLayerId(id);
                        if (id) setActiveInspectorTab('gerak');
                      }}
                      onUploadOrnament={(file) => void handleOrnamentUpload(file)}
                      onAddLayer={(order) => handleAddLayerFromOrnament(order)}
                      onToggleHidden={(id) => {
                        const target = animatedLayers.find((l) => l.id === id);
                        if (!target) return;
                        applySnapshot((prev) => ({
                          ...prev,
                          config: upsertAnimatedLayer(prev.config, { ...target, hidden: !target.hidden }),
                        }));
                      }}
                      onRemoveLayer={(id) => {
                        applySnapshot((prev) => ({
                          ...prev,
                          config: removeAnimatedLayer(prev.config, id),
                        }));
                        if (selectedLayerId === id) setSelectedLayerId(null);
                      }}
                    />
                  )}

                  {mediaSubTab === 'latar' && (
                    <div className="studio-drawer-stack">
                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Foto / Video Loop Latar</span>
                    </div>
                    <p className="studio-field__hint">
                      Foto (PNG/JPG/WebP) atau Video Loop (MP4/WebM maks. 8 MB, diputar otomatis tanpa suara).
                    </p>
                    <label className="studio-upload-btn">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleBackgroundUpload(f);
                          e.target.value = '';
                        }}
                      />
                      <span>{bgAsset ? 'Ganti Foto / Video Latar' : 'Upload Foto / Video Latar'}</span>
                    </label>
                    {bgAsset && (
                      <div className="irv-file-chip">
                        <span>
                          {bgAsset.blob.type.startsWith('video/') ? 'Video Loop' : 'Gambar Latar'} (
                          {(bgAsset.blob.size / 1024 / 1024).toFixed(2)} MB)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            removeLocalAsset('background', 0);
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateBackgroundMedia(prev.config, { type: 'color' }),
                            }));
                          }}
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Area Tampil Latar</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'cover', label: 'Sampul & Hero' },
                        { id: 'page', label: 'Seluruh Halaman' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${bgMedia.scope === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateBackgroundMedia(prev.config, { scope: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Overlay Scrim (Keterbacaan Teks)</span>
                      <span className="studio-pill-count">{Math.round(layout.bgOverlayOpacity * 100)}%</span>
                    </div>
                    <div className="irv-chip-row" style={{ marginBottom: '0.5rem' }}>
                      {([
                        { id: 'dark', label: 'Gelap' },
                        { id: 'light', label: 'Terang' },
                      ] as const).map((tone) => (
                        <button
                          key={tone.id}
                          type="button"
                          className={`irv-chip ${layout.bgOverlayTone === tone.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateLayoutConfig(prev.config, { bgOverlayTone: tone.id }),
                            }))
                          }
                        >
                          {tone.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      value={Math.round(layout.bgOverlayOpacity * 100)}
                      onChange={(e) =>
                        applySnapshot((prev) => ({
                          ...prev,
                          config: updateLayoutConfig(prev.config, {
                            bgOverlayOpacity: Number(e.target.value) / 100,
                          }),
                        }))
                      }
                      className="irv-range"
                    />
                  </div>

                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Musik Latar (MP3)</span>
                    </div>
                    <label className="studio-upload-btn">
                      <input
                        type="file"
                        accept="audio/mpeg,.mp3"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleMusicUpload(f);
                          e.target.value = '';
                        }}
                      />
                      <span>{musicAsset ? 'Ganti Musik MP3' : 'Upload Musik MP3'}</span>
                    </label>
                    {musicAsset && (
                      <div className="irv-file-chip">
                        <span>{musicAsset.name || 'Musik latar MP3'}</span>
                        <button type="button" onClick={() => removeLocalAsset('music', 0)}>
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                    </div>
                  )}
                </div>
              )}

              {activeRailTab === 'riwayat' && (
                <StudioRiwayatPanel
                  history={history}
                  historyIndex={historyIndex}
                  onRestoreIndex={(idx) => {
                    setHistoryIndex(idx);
                    setCurrentSnapshot(history[idx]);
                  }}
                  onResetScopeLayout={handleResetScopeLayout}
                />
              )}

              {activeRailTab === 'gaya' && (
                <div className="studio-drawer-stack">
                  <div className="studio-field">
                    <span className="studio-label">Gaya Cover Pembuka</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'full', label: 'Full Bleed' },
                        { id: 'arch', label: 'Bingkai Arch' },
                        { id: 'card', label: 'Kartu Tengah' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${layout.coverStyle === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateLayoutConfig(prev.config, { coverStyle: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Gaya Kartu Konten (Auto-Theme)</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'solid', label: 'Solid' },
                        { id: 'glass', label: 'Glass / Kaca' },
                        { id: 'outline', label: 'Outline' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${layout.cardStyle === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateLayoutConfig(prev.config, { cardStyle: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Bentuk Sudut</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'sharp', label: 'Tajam' },
                        { id: 'soft', label: 'Halus' },
                        { id: 'rounded', label: 'Membulat' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${layout.cornerRadius === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateLayoutConfig(prev.config, { cornerRadius: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Bingkai Foto Mempelai</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'arch', label: 'Arch' },
                        { id: 'circle', label: 'Lingkaran' },
                        { id: 'oval', label: 'Oval' },
                        { id: 'rounded', label: 'Kotak' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${layout.photoFrame === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateLayoutConfig(prev.config, { photoFrame: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Gaya Galeri Foto</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'grid', label: 'Grid' },
                        { id: 'masonry', label: 'Masonry' },
                        { id: 'carousel', label: 'Carousel' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${layout.galleryStyle === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateLayoutConfig(prev.config, { galleryStyle: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Pemisah Antar Seksi</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'diamond', label: 'Berlian' },
                        { id: 'line', label: 'Garis' },
                        { id: 'wave', label: 'Gelombang' },
                        { id: 'none', label: 'Tanpa' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${layout.sectionDivider === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateLayoutConfig(prev.config, { sectionDivider: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Navbar Navigasi Undangan (Auto-Sync)</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'floating-pill', label: 'Floating Pill' },
                        { id: 'docked', label: 'Docked Bar' },
                        { id: 'dots', label: 'Minimal Dots' },
                        { id: 'none', label: 'Sembunyikan' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${layout.navbarStyle === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateLayoutConfig(prev.config, { navbarStyle: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeRailTab === 'tambah' && (
                <div className="studio-drawer-stack">
                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Tambah Objek Bebas ke Kanvas</span>
                    </div>
                    <div className="irv-chip-row">
                      {[
                        { id: 'heading', label: '+ Teks Judul' },
                        { id: 'body', label: '+ Teks Paragraf' },
                        { id: 'couple', label: '+ Data Mempelai' },
                        { id: 'photo', label: '+ Bingkai Foto' },
                        { id: 'button', label: '+ Tombol' },
                        { id: 'divider', label: '+ Pemisah' },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="irv-chip"
                          onClick={() =>
                            handleAddCanvasElement(
                              item.id as 'heading' | 'body' | 'couple' | 'photo' | 'button' | 'divider',
                            )
                          }
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="studio-section-block">
                    <div className="studio-section-block__head">
                      <span>Teks Siap Pakai</span>
                    </div>
                    <div className="irv-chip-row">
                      {[
                        {
                          label: 'Salam Pembuka',
                          introText: 'Dengan memohon rahmat dan ridho-Nya, kami mengundang Bapak/Ibu/Saudara/i untuk hadir di hari bahagia kami.',
                        },
                        {
                          label: 'Doa & Restu',
                          closingText: 'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir memberikan doa restu.',
                        },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          className="irv-chip"
                          onClick={() => {
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateSampleData(prev.config, {
                                ...(preset.introText ? { introText: preset.introText } : {}),
                                ...(preset.closingText ? { closingText: preset.closingText } : {}),
                              }),
                            }));
                            showToast(`Preset "${preset.label}" diterapkan.`);
                          }}
                        >
                          + {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="irv-data-connected-note">
                    <span className="irv-green-dot" />
                    <span>Blok RSVP, QR Tamu, Ucapan &amp; Amplop Digital otomatis tersambung ke database IRVITE.</span>
                  </div>
                  <SectionManager
                    sections={currentSnapshot.config.sections}
                    onToggle={(id, enabled) =>
                      applySnapshot((prev) => ({
                        ...prev,
                        config: toggleSection(prev.config, id, enabled),
                      }))
                    }
                    onMove={(id, direction) =>
                      applySnapshot((prev) => ({
                        ...prev,
                        config: moveSection(prev.config, id, direction),
                      }))
                    }
                    onReorder={(from, to) =>
                      applySnapshot((prev) => ({
                        ...prev,
                        config: reorderSections(prev.config, from, to),
                      }))
                    }
                    disabled={saving}
                  />
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* 3. Center Dotted Canvas Stage */}
        <main ref={canvasStageRef} className="irv-canvas-stage" aria-label="Kanvas preview template">
          <div className="irv-canvas-status-pill">
            <span>
              {previewDevice === 'mobile' ? 'HP · 390 × 844' : 'Desktop · 1024 × 760'}
            </span>
            <span className="irv-dot-sep">·</span>
            <span>{enabledSections.length} seksi aktif</span>
          </div>

          {selectedLayer && (
            <StudioFloatingToolbar
              layer={selectedLayer}
              onPatch={(patch) =>
                applySnapshot((prev) => ({
                  ...prev,
                  config: upsertAnimatedLayer(prev.config, { ...selectedLayer, ...patch }),
                }))
              }
              onDelete={() => {
                applySnapshot((prev) => ({
                  ...prev,
                  config: removeAnimatedLayer(prev.config, selectedLayer.id),
                }));
                setSelectedLayerId(null);
              }}
              onChangeAsset={() => {
                setActiveRailTab('media');
                setMediaSubTab('ornamen');
              }}
            />
          )}

          <div
            className={`irv-preview-fit-slot ${previewDevice === 'desktop' ? 'irv-preview-fit-slot--desktop' : ''}`}
            style={
              previewDevice === 'mobile'
                ? {
                    width: `${Math.round(390 * mobileFitScale * (zoomPercent / 100))}px`,
                    height: `${Math.round(780 * mobileFitScale * (zoomPercent / 100))}px`,
                  }
                : undefined
            }
          >
            <div
              className={`irv-preview-viewport ${
                previewDevice === 'desktop' ? 'irv-preview-viewport--desktop' : 'irv-preview-viewport--mobile'
              }`}
              style={{
                transform:
                  previewDevice === 'mobile'
                    ? `scale(${(mobileFitScale * zoomPercent) / 100})`
                    : `scale(${zoomPercent / 100})`,
              }}
            >
            {iframeStatus === 'loading' && (
              <div className="irv-preview-overlay">
                <div className="studio-preview__spinner" />
                <span>Memuat pratinjau langsung...</span>
              </div>
            )}
            <iframe
              ref={iframeRef}
              src={previewSrc}
              title="Pratinjau undangan IRVITE"
              className="irv-preview-iframe"
              onLoad={() => {
                // Do not mark ready here: wait for PREVIEW_READY from the
                // hydrated preview page (the retry loop keeps sending meanwhile).
                sendPreviewUpdate(currentSnapshot);
              }}
              onError={() => setIframeStatus('error')}
              sandbox="allow-scripts allow-same-origin"
            />
            </div>
          </div>

          {/* Bottom Floating Zoom Bar */}
          <div className="irv-zoom-pill">
            <button
              type="button"
              onClick={() => setZoomPercent((z) => Math.max(60, z - 10))}
              aria-label="Perkecil zoom"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setZoomPercent(100)}
              title="Reset zoom"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => setZoomPercent((z) => Math.min(115, z + 10))}
              aria-label="Perbesar zoom"
            >
              +
            </button>
          </div>
        </main>

        {/* 4. Right Floating Properties Inspector */}
        <aside
          className={`irv-floating-card irv-right-inspector ${mobileSheetOpen && mobileSheetTab === 'gerak' ? 'irv-mobile-panel--active' : ''}`}
          aria-label="Panel Properti"
        >
          {selectedElement ? (
            <StudioElementInspector
              element={selectedElement}
              activeTab={activeInspectorTab}
              onTabChange={setActiveInspectorTab}
              onPatch={(patch) =>
                applySnapshot((prev) => ({
                  ...prev,
                  config: upsertCanvasElement(prev.config, { ...selectedElement, ...patch }),
                }))
              }
              onDelete={() => {
                applySnapshot((prev) => ({
                  ...prev,
                  config: removeCanvasElement(prev.config, selectedElement.id),
                }));
                setSelectedLayerId(null);
              }}
              onClose={() => setSelectedLayerId(null)}
            />
          ) : selectedLayer ? (
            <>
              <div className="irv-drawer-head">
                <div>
                  <span className="irv-inspector-eyebrow">Layer Aset Terpilih</span>
                  <h2 className="irv-drawer-title">{selectedLayer.label}</h2>
                </div>
                <button
                  type="button"
                  className="irv-icon-pill-btn"
                  onClick={() => setSelectedLayerId(null)}
                  aria-label="Tutup inspeksi layer"
                >
                  ✕
                </button>
              </div>

              <div className="irv-inspector-tabs">
                {(['isi', 'gaya', 'gerak', 'atur'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={`irv-inspector-tab ${activeInspectorTab === tab ? 'irv-inspector-tab--active' : ''}`}
                    onClick={() => setActiveInspectorTab(tab)}
                  >
                    {tab.charAt(0).toUpperCase() + tab.slice(1)}
                  </button>
                ))}
              </div>

              <div className="irv-drawer-body">
                {activeInspectorTab === 'isi' && (
                  <div className="studio-drawer-stack">
                    <div className="studio-field">
                      <label className="studio-label">Nama Layer</label>
                      <input
                        className="studio-input"
                        maxLength={60}
                        value={selectedLayer.label}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              label: e.target.value,
                            }),
                          }))
                        }
                      />
                    </div>
                    <div className="studio-field">
                      <span className="studio-label">Lokasi Tampil</span>
                      <div className="irv-chip-row">
                        {([
                          { id: 'cover', label: 'Sampul' },
                          { id: 'hero', label: 'Sampul Utama' },
                          { id: 'floating', label: 'Mengambang' },
                        ] as const).map((sc) => (
                          <button
                            key={sc.id}
                            type="button"
                            className={`irv-chip ${selectedLayer.scope === sc.id ? 'irv-chip--active' : ''}`}
                            onClick={() =>
                              applySnapshot((prev) => ({
                                ...prev,
                                config: upsertAnimatedLayer(prev.config, {
                                  ...selectedLayer,
                                  scope: sc.id,
                                }),
                              }))
                            }
                          >
                            {sc.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeInspectorTab === 'gaya' && (
                  <div className="studio-drawer-stack">
                    <div className="studio-section-block">
                      <div className="studio-section-block__head">
                        <span>Ukuran Lebar</span>
                        <span className="studio-pill-count">{selectedLayer.width}%</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={100}
                        value={selectedLayer.width}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              width: Number(e.target.value),
                            }),
                          }))
                        }
                        className="irv-range"
                      />
                    </div>
                    <div className="studio-section-block">
                      <div className="studio-section-block__head">
                        <span>Transparansi (Opacity)</span>
                        <span className="studio-pill-count">{Math.round(selectedLayer.opacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={Math.round(selectedLayer.opacity * 100)}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              opacity: Number(e.target.value) / 100,
                            }),
                          }))
                        }
                        className="irv-range"
                      />
                    </div>
                    <div className="studio-section-block">
                      <div className="studio-section-block__head">
                        <span>Urutan Layer (Z-Index)</span>
                        <span className="studio-pill-count">{selectedLayer.zIndex}</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        value={selectedLayer.zIndex}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              zIndex: Number(e.target.value),
                            }),
                          }))
                        }
                        className="irv-range"
                      />
                    </div>
                    <div className="studio-field">
                      <span className="studio-label">Bentuk Bingkai</span>
                      <div className="irv-chip-row">
                        {(['none', 'arch', 'circle', 'square'] as const).map((shape) => (
                          <button
                            key={shape}
                            type="button"
                            className={`irv-chip ${(selectedLayer.frameShape ?? 'none') === shape ? 'irv-chip--active' : ''}`}
                            onClick={() =>
                              applySnapshot((prev) => ({
                                ...prev,
                                config: upsertAnimatedLayer(prev.config, { ...selectedLayer, frameShape: shape }),
                              }))
                            }
                          >
                            {shape === 'none' ? 'Asli' : shape === 'arch' ? 'Lengkung' : shape === 'circle' ? 'Bulat' : 'Persegi'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="studio-field">
                      <span className="studio-label">Bayangan</span>
                      <div className="irv-chip-row">
                        {(['none', 'drop', 'glow', 'float'] as const).map((sh) => (
                          <button
                            key={sh}
                            type="button"
                            className={`irv-chip ${(selectedLayer.shadow ?? 'none') === sh ? 'irv-chip--active' : ''}`}
                            onClick={() =>
                              applySnapshot((prev) => ({
                                ...prev,
                                config: upsertAnimatedLayer(prev.config, { ...selectedLayer, shadow: sh }),
                              }))
                            }
                          >
                            {sh === 'none' ? 'Tanpa' : sh === 'drop' ? 'Halus' : sh === 'glow' ? 'Pendar' : 'Melayang'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeInspectorTab === 'gerak' && (
                  <div className="studio-drawer-stack">
                    <div className="studio-field">
                      <span className="studio-label">Pemicu Gerak</span>
                      <div className="irv-chip-row">
                        {([
                          { id: 'scroll', label: 'Saat digulir' },
                          { id: 'open', label: 'Saat dibuka' },
                          { id: 'off', label: 'Tanpa' },
                        ] as const).map((trig) => (
                          <button
                            key={trig.id}
                            type="button"
                            className={`irv-chip ${(selectedLayer.enterTrigger ?? 'scroll') === trig.id ? 'irv-chip--active' : ''}`}
                            onClick={() =>
                              applySnapshot((prev) => ({
                                ...prev,
                                config: upsertAnimatedLayer(prev.config, { ...selectedLayer, enterTrigger: trig.id }),
                              }))
                            }
                          >
                            {trig.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="studio-field">
                      <label className="studio-label">Efek Masuk</label>
                      <select
                        className="studio-select"
                        value={selectedLayer.enterEffect ?? 'fade'}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              enterEffect: e.target.value as AnimatedLayerConfig['enterEffect'],
                            }),
                          }))
                        }
                      >
                        <option value="fade">Fade</option>
                        <option value="zoom">Zoom</option>
                        <option value="slide-up">Naik (Slide Up)</option>
                        <option value="slide-down">Turun (Slide Down)</option>
                        <option value="none">Tanpa Efek Masuk</option>
                      </select>
                    </div>
                    <div className="studio-section-block">
                      <div className="studio-section-block__head">
                        <span>Tunda Masuk</span>
                        <span className="studio-pill-count">{selectedLayer.enterDelaySec ?? 0} dtk</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={5}
                        step={0.5}
                        value={selectedLayer.enterDelaySec ?? 0}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              enterDelaySec: Number(e.target.value),
                            }),
                          }))
                        }
                        className="irv-range"
                      />
                    </div>
                    <div className="studio-field">
                      <label className="studio-label">Gerak Terus-Menerus</label>
                      <select
                        className="studio-select"
                        value={selectedLayer.animation}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              animation: e.target.value as AnimatedLayerConfig['animation'],
                            }),
                          }))
                        }
                      >
                        <option value="none">Diam</option>
                        <option value="float-slow">Melayang Pelan</option>
                        <option value="float-reverse">Melayang Balik</option>
                        <option value="fly-across">Terbang Melintas</option>
                        <option value="sway-gentle">Goyang Angin</option>
                        <option value="pulse-glow">Berkilau Halus</option>
                      </select>
                    </div>
                    <div className="studio-section-block">
                      <div className="studio-section-block__head">
                        <span>Durasi Siklus</span>
                        <span className="studio-pill-count">{selectedLayer.durationSec} detik</span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={20}
                        value={selectedLayer.durationSec}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              durationSec: Number(e.target.value),
                            }),
                          }))
                        }
                        className="irv-range"
                      />
                    </div>
                    <label className="irv-toggle-row">
                      <span>Aktifkan Parallax (Saat Scroll)</span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedLayer.parallax)}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              parallax: e.target.checked,
                            }),
                          }))
                        }
                      />
                    </label>
                  </div>
                )}

                {activeInspectorTab === 'atur' && (
                  <div className="studio-drawer-stack">
                    <div className="studio-field">
                      <span className="studio-label">Posisi Elemen</span>
                      <div className="irv-chip-row">
                        {([
                          { id: 'free', label: 'Bebas' },
                          { id: 'flow', label: 'Ikut alur' },
                          { id: 'sticky', label: 'Nempel' },
                        ] as const).map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            className={`irv-chip ${(selectedLayer.positionMode ?? 'free') === pm.id ? 'irv-chip--active' : ''}`}
                            onClick={() =>
                              applySnapshot((prev) => ({
                                ...prev,
                                config: upsertAnimatedLayer(prev.config, { ...selectedLayer, positionMode: pm.id }),
                              }))
                            }
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="studio-section-block">
                      <div className="studio-section-block__head">
                        <span>Putar (°)</span>
                        <span className="studio-pill-count">{selectedLayer.rotation ?? 0}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={selectedLayer.rotation ?? 0}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              rotation: Number(e.target.value),
                            }),
                          }))
                        }
                        className="irv-range"
                      />
                    </div>
                    <div className="irv-chip-row">
                      <button
                        type="button"
                        className={`irv-chip ${selectedLayer.flipX ? 'irv-chip--active' : ''}`}
                        onClick={() =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, { ...selectedLayer, flipX: !selectedLayer.flipX }),
                          }))
                        }
                      >
                        Balik Horizontal
                      </button>
                      <button
                        type="button"
                        className={`irv-chip ${selectedLayer.flipY ? 'irv-chip--active' : ''}`}
                        onClick={() =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, { ...selectedLayer, flipY: !selectedLayer.flipY }),
                          }))
                        }
                      >
                        Balik Vertikal
                      </button>
                    </div>
                    <label className="irv-toggle-row">
                      <span>Kunci Posisi di Kanvas</span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedLayer.locked)}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              locked: e.target.checked,
                            }),
                          }))
                        }
                      />
                    </label>
                    <div className="studio-section-block">
                      <div className="studio-section-block__head">
                        <span>Posisi Horizontal (X)</span>
                        <span className="studio-pill-count">{selectedLayer.x}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={selectedLayer.x}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              x: Number(e.target.value),
                            }),
                          }))
                        }
                        className="irv-range"
                      />
                    </div>
                    <div className="studio-section-block">
                      <div className="studio-section-block__head">
                        <span>Posisi Vertikal (Y)</span>
                        <span className="studio-pill-count">{selectedLayer.y}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={selectedLayer.y}
                        onChange={(e) =>
                          applySnapshot((prev) => ({
                            ...prev,
                            config: upsertAnimatedLayer(prev.config, {
                              ...selectedLayer,
                              y: Number(e.target.value),
                            }),
                          }))
                        }
                        className="irv-range"
                      />
                    </div>
                    <div className="studio-field">
                      <span className="studio-label">Rata Cepat</span>
                      <div className="irv-chip-row">
                        <button
                          type="button"
                          className="irv-chip"
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: upsertAnimatedLayer(prev.config, { ...selectedLayer, x: 50, y: 50 }),
                            }))
                          }
                        >
                          Tengah
                        </button>
                        <button
                          type="button"
                          className="irv-chip"
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: upsertAnimatedLayer(prev.config, { ...selectedLayer, x: 15, y: 18 }),
                            }))
                          }
                        >
                          Kiri Atas
                        </button>
                        <button
                          type="button"
                          className="irv-chip"
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: upsertAnimatedLayer(prev.config, { ...selectedLayer, x: 85, y: 80 }),
                            }))
                          }
                        >
                          Kanan Bawah
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="irv-btn-danger-outline"
                      onClick={() => {
                        applySnapshot((prev) => ({
                          ...prev,
                          config: removeAnimatedLayer(prev.config, selectedLayer.id),
                        }));
                        setSelectedLayerId(null);
                      }}
                    >
                      Hapus Layer Ini
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="irv-drawer-head">
                <div>
                  <span className="irv-inspector-eyebrow">Inspeksi &amp; Lapisan</span>
                  <h2 className="irv-drawer-title">
                    {inspectorBrowseTab === 'bagian' ? 'Animasi Masuk & Transisi' : 'Daftar Lapisan'}
                  </h2>
                </div>
              </div>
              <div className="irv-inspector-tabs">
                <button
                  type="button"
                  className={`irv-inspector-tab ${inspectorBrowseTab === 'bagian' ? 'irv-inspector-tab--active' : ''}`}
                  onClick={() => setInspectorBrowseTab('bagian')}
                >
                  Bagian
                </button>
                <button
                  type="button"
                  className={`irv-inspector-tab ${inspectorBrowseTab === 'lapisan' ? 'irv-inspector-tab--active' : ''}`}
                  onClick={() => setInspectorBrowseTab('lapisan')}
                >
                  Lapisan ({canvasElements.length + animatedLayers.length})
                </button>
              </div>
              <div className="irv-drawer-body">
                {inspectorBrowseTab === 'lapisan' ? (
                  <div className="studio-drawer-stack">
                    {canvasElements.length === 0 && animatedLayers.length === 0 ? (
                      <div className="studio-empty-box">
                        Belum ada elemen atau ornamen. Tambahkan melalui tab <strong>Tambah</strong> atau <strong>Media</strong>.
                      </div>
                    ) : (
                      <>
                        {canvasElements.map((el) => (
                          <button
                            key={el.id}
                            type="button"
                            className="irv-layer-browse-row"
                            onClick={() => {
                              setSelectedLayerId(el.id);
                              setPreviewFocus(el.scope === 'cover' ? 'cover' : 'page');
                            }}
                          >
                            <div>
                              <strong>{el.label}</strong>
                              <span>{el.scope === 'cover' ? 'Sampul' : 'Isi'} • {el.kind}</span>
                            </div>
                            <span className="irv-layer-mode-badge">
                              {(el.positionMode ?? 'free') === 'free' ? '— Bebas' : '-- Ikut alur'}
                            </span>
                          </button>
                        ))}
                        {animatedLayers.map((layer) => (
                          <button
                            key={layer.id}
                            type="button"
                            className="irv-layer-browse-row"
                            onClick={() => {
                              setSelectedLayerId(layer.id);
                              setPreviewFocus(layer.scope === 'cover' ? 'cover' : 'page');
                            }}
                          >
                            <div>
                              <strong>{layer.label}</strong>
                              <span>{layer.scope === 'cover' ? 'Sampul' : 'Isi'} • ornamen</span>
                            </div>
                            <span className="irv-layer-mode-badge">
                              {(layer.positionMode ?? 'free') === 'free' ? '— Bebas' : '-- Ikut alur'}
                            </span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                ) : (
                <div className="studio-drawer-stack">
                  <div className="studio-field">
                    <span className="studio-label">Transisi Pembuka Cover</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'slide-up', label: 'Slide Up' },
                        { id: 'fade-zoom', label: 'Fade Zoom' },
                        { id: 'split-curtain', label: 'Split Gerbang' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${entrance.coverTransition === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateEntranceConfig(prev.config, { coverTransition: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Animasi Masuk Seksi (Saat Scroll)</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'fade-up', label: 'Fade Up' },
                        { id: 'scale-in', label: 'Zoom Halus' },
                        { id: 'slide-alternate', label: 'Slide Kiri-Kanan' },
                        { id: 'blur-reveal', label: 'Blur Reveal' },
                        { id: 'none', label: 'Tanpa' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${entrance.sectionReveal === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateEntranceConfig(prev.config, { sectionReveal: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="studio-field">
                    <span className="studio-label">Kecepatan Transisi</span>
                    <div className="irv-chip-row">
                      {([
                        { id: 'fast', label: 'Cepat' },
                        { id: 'normal', label: 'Normal' },
                        { id: 'elegant', label: 'Elegan' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`irv-chip ${entrance.speed === opt.id ? 'irv-chip--active' : ''}`}
                          onClick={() =>
                            applySnapshot((prev) => ({
                              ...prev,
                              config: updateEntranceConfig(prev.config, { speed: opt.id }),
                            }))
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="irv-btn-emerald"
                    style={{ width: '100%' }}
                    onClick={() => setReplayNonce((n) => n + 1)}
                  >
                    Putar Ulang Animasi di Preview
                  </button>

                  <div className="studio-empty-box">
                    Klik ornamen langsung di kanvas HP atau pilih dari tab <strong>Lapisan</strong> untuk mengatur posisi, bingkai, dan animasinya.
                  </div>
                </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Mobile Floating Bottom Navigation Bar (portaled to body so it stays truly fixed) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <nav className="irv-mobile-bottom-nav" aria-label="Menu Studio Mobile">
            {(
              [
                { id: 'persiapan', label: 'Persiapan' },
                { id: 'data', label: 'Data' },
                { id: 'media', label: 'Media' },
                { id: 'tambah', label: 'Tambah' },
                { id: 'gaya', label: 'Gaya' },
                { id: 'riwayat', label: 'Riwayat' },
                { id: 'gerak', label: 'Gerak' },
              ] as const
            ).map((tab) => {
              const isActive = mobileSheetOpen && mobileSheetTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`irv-mobile-nav-btn ${isActive ? 'irv-mobile-nav-btn--active' : ''}`}
                  onClick={() => {
                    if (isActive) {
                      setMobileSheetOpen(false);
                    } else {
                      setMobileSheetTab(tab.id);
                      if (tab.id !== 'gerak') {
                        setActiveRailTab(tab.id);
                      }
                      setMobileSheetOpen(true);
                    }
                  }}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>,
          document.body,
        )}

      {toastMessage && (
        <div className={`studio-toast studio-toast--${toastMessage.type}`} role="status">
          {toastMessage.text}
        </div>
      )}
    </div>
  );
}
