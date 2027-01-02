'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { RenderTheme, type RendererData } from '../renderers/registry';
import { PageFrameContext } from '../renderers/blocks/page-frame';
import {
  type ClientCustomizationState,
  type CeremonyFormState,
  type StoryFormState,
  type GiftAccountFormState,
  type CustomPhotoSlotKey,
  PATENTED_DESIGN_RULES,
  extractInitialCustomizationState,
  receptionAfter,
  applyClientCustomizationToFixture,
  buildDraftSubmissionPayload,
  buildWhatsappOrderUrl,
  getTemplatePhotoSlotsConfig,
  countSupportedUploadedPhotos,
  formatRupiah,
  getDefaultOptionsForPackage,
  loadPackageSelectionFromSession,
  parsePackageCodeParam,
  savePackageSelectionToSession,
} from '../customizer/template-customizer';
import { fitPhotosToBudget } from '../customizer/photo-budget';
import { packDraftState, restoreDraftState } from '../customizer/client-draft';
import { saveInvitation, savesAsInvitation } from '../customizer/save-invitation';
import { editCeremony, keepEventDay, missingEventDate } from '../customizer/event-day';
import { submitOrder } from '../customizer/submit-order';
import {
  ACTIVE_PRICE_TIER,
  AKRILIK_QRIS,
  BUKU_TAMU_PACKAGE_CODES,
  CAPACITY_BASE_PRICES,
  CAPACITY_TIERS,
  GLADI_H1,
  PACKAGE_PRICES,
  PETUGAS_EXTRA_HOUR,
  PETUGAS_UNIT,
  PRESET_PACKAGE_CODES,
  SUPERVISOR,
  UNDANGAN_SHOWCASE_CARDS,
  WEDDING_PACKAGE_CATALOG,
  calculateOrderPrice,
  createDefaultMasterPricingConfig,
  getPackageDisplayLabel,
  isPresetPackageCode,
  type CapacityTier,
  type MasterPricingConfig,
  type OrderPricingOptionsInput,
  type SelectablePackageCode,
} from 'pricing';
import { fetchPublicPricingConfig } from '../api/client';
import './template-customizer-studio.css';
import {
  ImageCropperModal,
  type ImageCropperResult,
} from './image-cropper-modal';
import { ClientAuthModal, type ClientProfile } from './client-auth-modal';
import { fillContactFromAccount } from './client-contact';
import { PreviewWatermark, shouldShowPreviewWatermark } from './preview-watermark';

/** What the client was doing when we asked them to sign in. */
type PendingAuthAction = 'order' | 'save-draft';

interface TemplateCustomizerStudioProps {
  themeCode: string;
  templateSlug: string;
  templateDisplayName: string;
  templateCategory: string;
  initialFixture: RendererData;
  defaultOpenCustomizer?: boolean;
  adminMode?: boolean;
  initialPackageCode?: string;
}

type StudioTab =
  | 'couple'
  | 'schedule'
  | 'story'
  | 'photos'
  | 'words'
  | 'patent';
type ViewportDevice = 'desktop' | 'tablet' | 'mobile';

type ActiveCropperState = {
  slot: 'hero' | 'closing' | 'bride' | 'groom' | 'story' | 'qris';
  slotTitle: string;
  imageSrc: string;
  imageName: string;
  rawFile?: File;
  originalPreviewUrl?: string;
  originalDataUrl?: string;
};

const MAX_IMAGE_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB per photo

function shrinkDataUrl(
  source: string,
  maxDimension: number,
  quality: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Format gambar tidak didukung'));
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(source);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.src = source;
  });
}

async function compressImageToDataUrl(
  file: File,
  maxDimension = 900,
  quality = 0.72,
): Promise<string> {
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
  return shrinkDataUrl(source, maxDimension, quality);
}

export function TemplateCustomizerStudio({
  themeCode,
  templateSlug,
  templateDisplayName,
  templateCategory,
  initialFixture,
  defaultOpenCustomizer = false,
  adminMode = false,
  initialPackageCode,
}: TemplateCustomizerStudioProps) {
  const defaultState = useMemo(
    () => extractInitialCustomizationState(initialFixture),
    [initialFixture],
  );

  const photoSlotsConfig = useMemo(
    () => getTemplatePhotoSlotsConfig(themeCode, initialFixture),
    [themeCode, initialFixture],
  );

  const galleryMaxItems = useMemo(
    () =>
      photoSlotsConfig.find((s) => s.slot === 'gallery')?.maxItems ?? 6,
    [photoSlotsConfig],
  );

  const [state, setState] = useState<ClientCustomizationState>(defaultState);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(defaultOpenCustomizer);
  const [activeTab, setActiveTab] = useState<StudioTab>('couple');
  const [viewportDevice, setViewportDevice] = useState<ViewportDevice>('desktop');
  const [deviceZoom, setDeviceZoom] = useState<number>(85);
  const [pageFrame, setPageFrame] = useState<HTMLDivElement | null>(null);

  // Order & Admin Submission Modal State (2-Step Flow inside the same modal)
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderModalStep, setOrderModalStep] = useState<1 | 2>(1);
  const [modalCategoryFilter, setModalCategoryFilter] = useState<
    'ALL' | 'UNDANGAN' | 'BUKU_TAMU' | 'CUSTOM'
  >('ALL');
  const [selectedPackageCode, setSelectedPackageCode] =
    useState<SelectablePackageCode>(() => {
      const fromProp = parsePackageCodeParam(initialPackageCode);
      if (fromProp) return fromProp;
      if (typeof window !== 'undefined') {
        const fromQuery = parsePackageCodeParam(
          new URLSearchParams(window.location.search).get('paket'),
        );
        if (fromQuery) return fromQuery;
        const fromStorage = loadPackageSelectionFromSession();
        if (fromStorage) return fromStorage.packageCode;
      }
      return 'SIGNATURE';
    });
  const [packageOptions, setPackageOptions] =
    useState<OrderPricingOptionsInput>(() => {
      const fromProp = parsePackageCodeParam(initialPackageCode);
      if (typeof window !== 'undefined') {
        const fromQuery =
          fromProp ??
          parsePackageCodeParam(
            new URLSearchParams(window.location.search).get('paket'),
          );
        const fromStorage = loadPackageSelectionFromSession();
        if (fromQuery) {
          if (fromStorage && fromStorage.packageCode === fromQuery) {
            return fromStorage.options;
          }
          return getDefaultOptionsForPackage(fromQuery);
        }
        if (fromStorage) {
          return fromStorage.options;
        }
      }
      if (fromProp) {
        return getDefaultOptionsForPackage(fromProp);
      }
      return getDefaultOptionsForPackage('SIGNATURE');
    });
  const [clientName, setClientName] = useState('');
  const [clientWhatsapp, setClientWhatsapp] = useState('');
  const [clientNotes, setClientNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    referenceCode: string;
    whatsappUrl: string;
    savedToServer: boolean;
    submittedPhotosCount: number;
    savedPhotosCount: number;
    droppedPhotosCount: number;
  } | null>(null);

  const [masterConfig, setMasterConfig] = useState<MasterPricingConfig>(() =>
    createDefaultMasterPricingConfig(),
  );

  useEffect(() => {
    let active = true;
    fetchPublicPricingConfig()
      .then((cfg) => {
        if (active) setMasterConfig(cfg);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    savePackageSelectionToSession({
      packageCode: selectedPackageCode,
      options: packageOptions,
    });
  }, [selectedPackageCode, packageOptions]);

  const livePricing = useMemo(
    () =>
      calculateOrderPrice({
        packageCode: selectedPackageCode,
        capacityTier: packageOptions.capacityTier,
        options: packageOptions,
        masterConfig,
      }),
    [selectedPackageCode, packageOptions, masterConfig],
  );

  const handleSelectPackage = useCallback((code: SelectablePackageCode) => {
    setSelectedPackageCode(code);
    setPackageOptions(getDefaultOptionsForPackage(code));
  }, []);

  // Active Interactive Cropper & Framing Modal State
  const [activeCropper, setActiveCropper] = useState<ActiveCropperState | null>(null);

  // Client Account & Auth Gate State
  const [clientAccount, setClientAccount] = useState<ClientProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<string | undefined>(undefined);
  const [pendingAuthAction, setPendingAuthAction] = useState<PendingAuthAction | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  // The saved draft being edited: saving again updates it instead of adding one.
  const draftIdRef = useRef<string | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(false);
  /** Saving or ordering stopped at this ceremony, because its day is missing. */
  const [dateAsked, setDateAsked] = useState<{ index: number } | null>(null);

  // "Lanjut Edit" on the account page opens the studio with ?draft=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('draft');
    if (!id) return;
    let active = true;
    const load = async () => {
      setLoadingDraft(true);
      try {
        const res = await fetch(`/api/client-auth/drafts/${encodeURIComponent(id)}`, {
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('Draft tidak bisa dibuka.');
        const draft = await res.json();
        if (draft.templateSlug !== templateSlug) throw new Error('Draft template lain.');
        if (!active) return;
        draftIdRef.current = draft.id;
        setState(restoreDraftState(defaultState, draft.customData));
      } catch {
        if (active) setDraftNotice('Draft tidak bisa dibuka. Masuk ke akun lalu coba lagi.');
      } finally {
        if (active) setLoadingDraft(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [templateSlug, defaultState]);

  useEffect(() => {
    fetch('/api/client-auth/me')
      .then((res) => (res.ok ? res.json() : { client: null }))
      .then((data) => {
        if (data?.client) {
          setClientAccount(data.client);
          fillContactFromAccount(data.client, setClientName, setClientWhatsapp);
        }
      })
      .catch(() => undefined);
  }, []);

  // The session ended while working: everything typed stays where it is
  const askToSignInAgain = useCallback((action: PendingAuthAction | null) => {
    setClientAccount(null);
    setPendingAuthAction(action);
    setAuthModalReason('Sesi Anda sudah berakhir. Masuk lagi untuk melanjutkan; isian Anda tetap ada.');
    setAuthModalOpen(true);
  }, []);

  const handleSaveClientDraft = useCallback(async () => {
    setSavingDraft(true);
    setDraftNotice(null);
    if (savesAsInvitation(templateSlug, draftIdRef.current)) {
      const draft = buildDraftSubmissionPayload({ themeCode, clientName: '', clientWhatsapp: '', state, sample: defaultState });
      const result = await saveInvitation({ ...draft, photos: await fitPhotosToBudget(draft.photos, shrinkDataUrl) });
      if (result.kind === 'saved') {
        // The invitation lives in the portal from here on; saving again here would make another one.
        window.location.assign(`/undangan-saya/${result.id}?dari=demo${result.withPhotos ? '' : '&foto=belum'}`);
        return;
      }
      setSavingDraft(false);
      if (result.kind === 'signed-out') askToSignInAgain('save-draft');
      else setDraftNotice(result.message);
      return;
    }
    try {
      const title =
        state.partnerOneName && state.partnerTwoName
          ? `${state.partnerOneName} & ${state.partnerTwoName}`
          : templateDisplayName;
      const customData = await packDraftState(state, shrinkDataUrl);
      const send = (id: string | null) =>
        fetch('/api/client-auth/drafts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(id ? { id } : {}),
            templateSlug,
            title,
            themeCode,
            customData,
          }),
        });
      let res = await send(draftIdRef.current);
      // Deleted in another tab: keep the work by saving it as a new draft
      if (res.status === 404 && draftIdRef.current) res = await send(null);
      if (res.status === 401) {
        askToSignInAgain('save-draft');
        return;
      }
      if (!res.ok) throw new Error('Gagal menyimpan draft.');
      draftIdRef.current = (await res.json()).id ?? null;
      setDraftNotice('Draft tersimpan ke akun Anda.');
      setTimeout(() => setDraftNotice(null), 3500);
    } catch {
      setDraftNotice('Gagal menyimpan draft.');
    } finally {
      setSavingDraft(false);
    }
  }, [state, defaultState, templateDisplayName, templateSlug, themeCode, askToSignInAgain]);

  const requireClientAuth = useCallback(
    (action: PendingAuthAction, reason: string, onAllowed: () => void) => {
      if (clientAccount) {
        onAllowed();
        return;
      }
      setPendingAuthAction(action);
      setAuthModalReason(reason);
      setAuthModalOpen(true);
    },
    [clientAccount],
  );

  const openOrderModal = () => {
    setSubmittedResult(null);
    setSubmitError(null);
    setOrderModalStep(1);
    setShowOrderModal(true);
  };

  /** True when the client has chosen the day; otherwise the schedule opens at the date to fill in. */
  const hasEventDate = () => {
    const missing = missingEventDate(state);
    if (!missing) return true;
    setActiveTab('schedule');
    setDrawerOpen(true);
    setDateAsked({ index: missing.index });
    return false;
  };

  const askToOrder = () => {
    if (!hasEventDate()) return;
    requireClientAuth(
      'order',
      'Masuk atau daftar gratis untuk memesan. Isian Anda tetap ada.',
      openOrderModal,
    );
  };

  const askToSave = () => {
    // A draft stays a draft, so it can wait for the date; an invitation cannot.
    if (savesAsInvitation(templateSlug, draftIdRef.current) && !hasEventDate()) return;
    requireClientAuth(
      'save-draft',
      'Masuk atau daftar gratis untuk menyimpan undangan. Isian Anda tetap ada.',
      () => void handleSaveClientDraft(),
    );
  };

  const missingDate = missingEventDate(state);
  // Runs only when saving or ordering asked for the date, not while the client is typing it.
  useEffect(() => {
    if (!dateAsked) return;
    const field = document.getElementById(`irv-ceremony-start-${dateAsked.index}`);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'center' });
  }, [dateAsked]);

  // Check URL query ?customize=1 on client mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('customize') === '1') {
        const timer = setTimeout(() => setDrawerOpen(true), 0);
        return () => clearTimeout(timer);
      }
    }
  }, []);

  // Automatically mirror @media (max-width: ...) rules into @container (max-width: ...)
  // so that ANY current or future template CSS automatically responds to the 390px/768px
  // device frame inside TemplateCustomizerStudio even on a wide desktop screen.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const styleId = 'irv-studio-auto-container-rules';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    const buildContainerRules = () => {
      const generated: string[] = [];
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          // Cross-origin stylesheet (e.g. Google Fonts); skip safely
          continue;
        }
        for (const rule of Array.from(rules)) {
          if (
            typeof CSSMediaRule !== 'undefined' &&
            rule instanceof CSSMediaRule
          ) {
            const cond =
              rule.conditionText || rule.media?.mediaText || '';
            // Match media queries with max-width (e.g. "(max-width: 900px)")
            const match = cond.match(/\(\s*max-width\s*:\s*([0-9.]+(?:px|rem|em))\s*\)/i);
            if (match && !cond.includes('min-width')) {
              const innerCss = Array.from(rule.cssRules)
                .map((r) => r.cssText.replace(/(\d+(?:\.\d+)?)vw\b/g, '$1cqw'))
                .join('\n');
              if (innerCss.trim()) {
                generated.push(`@container (max-width: ${match[1]}) {\n${innerCss}\n}`);
              }
            }
          }
        }
      }
      if (styleEl) {
        styleEl.textContent = generated.join('\n');
      }
    };

    buildContainerRules();
    const timer = window.setTimeout(buildContainerRules, 400);
    return () => window.clearTimeout(timer);
  }, [themeCode, viewportDevice]);

  // Compute live RendererData from client customization state
  const liveFixture = useMemo(
    () => applyClientCustomizationToFixture(initialFixture, state),
    [initialFixture, state],
  );

  const updateField = useCallback(
    <K extends keyof ClientCustomizationState>(
      key: K,
      value: ClientCustomizationState[K],
    ) => {
      setState((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const beforeTypingRef = useRef<ClientCustomizationState | null>(null);
  const updateCeremony = useCallback(
    (index: number, patch: Partial<CeremonyFormState>) => {
      const beforeTyping = beforeTypingRef.current;
      setState((prev) => editCeremony(prev, index, patch, beforeTyping));
    },
    [],
  );

  const updateGiftAccount = useCallback(
    (index: number, patch: Partial<GiftAccountFormState>) => {
      setState((prev) => {
        const nextAccounts = [...prev.giftAccounts];
        nextAccounts[index] = { ...nextAccounts[index], ...patch };
        return { ...prev, giftAccounts: nextAccounts };
      });
    },
    [],
  );

  const addGiftAccount = useCallback(() => {
    setState((prev) => {
      if (prev.giftAccounts.length >= 2) return prev;
      return {
        ...prev,
        giftAccounts: [
          ...prev.giftAccounts,
          {
            bankName: '',
            accountNumber: '',
            accountHolder: '',
          },
        ],
      };
    });
  }, []);

  const removeGiftAccount = useCallback((index: number) => {
    setState((prev) => ({
      ...prev,
      giftAccounts: prev.giftAccounts.filter((_, idx) => idx !== index),
    }));
  }, []);

  const updateStory = useCallback(
    (index: number, patch: Partial<StoryFormState>) => {
      setState((prev) => {
        const nextStories = [...prev.stories];
        nextStories[index] = { ...nextStories[index], ...patch };
        return { ...prev, stories: nextStories };
      });
    },
    [],
  );

  const addStory = useCallback(() => {
    setState((prev) => {
      if (prev.stories.length >= 6) return prev;
      return {
        ...prev,
        stories: [
          ...prev.stories,
          {
            year: `${new Date().getFullYear()}`,
            title: `Babak Kisah ${prev.stories.length + 1}`,
            description: '',
          },
        ],
      };
    });
  }, []);

  const removeStory = useCallback((index: number) => {
    setState((prev) => {
      if (prev.stories.length <= 1) return prev;
      return {
        ...prev,
        stories: prev.stories.filter((_, idx) => idx !== index),
      };
    });
  }, []);

  const handleSinglePhotoUpload = async (
    slot: 'hero' | 'closing' | 'bride' | 'groom' | 'story' | 'qris',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
      alert(
        `Ukuran foto "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) melebihi batas maksimal 25 MB.\n\nSilakan pilih foto berukuran di bawah 25 MB.`,
      );
      e.target.value = '';
      return;
    }

    const blobUrl = URL.createObjectURL(file);
    const rawDataUrl = await compressImageToDataUrl(file).catch(() => undefined);

    let slotTitle = 'Sesuaikan Foto';
    if (slot === 'qris') {
      slotTitle = 'Barcode Pembayaran QRIS';
    } else {
      const foundCfg = photoSlotsConfig.find((c) => c.slot === slot);
      if (foundCfg) {
        slotTitle = foundCfg.title;
        if (slot === 'bride' && state.partnerOneName) slotTitle += ` (${state.partnerOneName})`;
        if (slot === 'groom' && state.partnerTwoName) slotTitle += ` (${state.partnerTwoName})`;
      }
    }

    // Segera buka modal cropper interaktif agar pengguna dapat zoom & posisikan foto
    setActiveCropper({
      slot,
      slotTitle,
      imageSrc: blobUrl,
      imageName: file.name,
      rawFile: file,
      originalPreviewUrl: blobUrl,
      originalDataUrl: rawDataUrl,
    });

    e.target.value = '';
  };

  const handleOpenCropperForExisting = (
    slot: 'hero' | 'closing' | 'bride' | 'groom' | 'story' | 'qris',
    slotTitle: string,
    photoItem: {
      previewUrl: string;
      fileName?: string;
      dataUrl?: string;
      originalPreviewUrl?: string;
      originalDataUrl?: string;
    },
  ) => {
    // Selalu gunakan foto asli uncropped jika ada agar pengguna bebas zoom out kembali
    const sourceImage = photoItem.originalPreviewUrl || photoItem.previewUrl;
    setActiveCropper({
      slot,
      slotTitle,
      imageSrc: sourceImage,
      imageName: photoItem.fileName || `${slot}.jpg`,
      originalPreviewUrl: photoItem.originalPreviewUrl || photoItem.previewUrl,
      originalDataUrl: photoItem.originalDataUrl || photoItem.dataUrl,
    });
  };

  const handleCropperConfirm = useCallback(
    (result: ImageCropperResult) => {
      if (!activeCropper) return;

      const { slot, originalPreviewUrl, originalDataUrl } = activeCropper;
      const previewUrl = URL.createObjectURL(result.blob);
      const stateKey =
        slot === 'hero'
          ? 'heroPhoto'
          : slot === 'closing'
            ? 'closingPhoto'
            : slot === 'bride'
              ? 'bridePhoto'
              : slot === 'groom'
                ? 'groomPhoto'
                : slot === 'qris'
                  ? 'qrisPhoto'
                  : 'storyPhoto';

      const existingItem = state[stateKey];
      const resolvedOriginalPreview =
        originalPreviewUrl || existingItem?.originalPreviewUrl || activeCropper.imageSrc;
      const resolvedOriginalData =
        originalDataUrl || existingItem?.originalDataUrl;

      setState((prev) => ({
        ...prev,
        [stateKey]: {
          slot,
          previewUrl,
          dataUrl: result.dataUrl,
          originalPreviewUrl: resolvedOriginalPreview,
          originalDataUrl: resolvedOriginalData,
          isCropped: true,
          fileName: result.fileName,
          order: 0,
        },
      }));

      setActiveCropper(null);
    },
    [activeCropper, state],
  );

  const handleCropperUseOriginal = useCallback(async () => {
    if (!activeCropper) return;
    const { slot, rawFile, imageSrc, imageName, originalPreviewUrl, originalDataUrl } = activeCropper;

    const stateKey =
      slot === 'hero'
        ? 'heroPhoto'
        : slot === 'closing'
          ? 'closingPhoto'
          : slot === 'bride'
            ? 'bridePhoto'
            : slot === 'groom'
              ? 'groomPhoto'
              : slot === 'qris'
                ? 'qrisPhoto'
                : 'storyPhoto';

    let resolvedDataUrl = originalDataUrl;
    if (!resolvedDataUrl && rawFile) {
      resolvedDataUrl = await compressImageToDataUrl(rawFile).catch(() => undefined);
    }

    const resolvedPreviewUrl = originalPreviewUrl || imageSrc;

    setState((prev) => ({
      ...prev,
      [stateKey]: {
        slot,
        previewUrl: resolvedPreviewUrl,
        dataUrl: resolvedDataUrl || prev[stateKey]?.dataUrl,
        originalPreviewUrl: resolvedPreviewUrl,
        originalDataUrl: resolvedDataUrl || prev[stateKey]?.originalDataUrl,
        isCropped: false,
        fileName: imageName,
        order: 0,
      },
    }));

    setActiveCropper(null);
  }, [activeCropper]);

  const handleRevertToOriginal = useCallback(
    (slot: 'hero' | 'closing' | 'bride' | 'groom' | 'story' | 'qris') => {
      const stateKey =
        slot === 'hero'
          ? 'heroPhoto'
          : slot === 'closing'
            ? 'closingPhoto'
            : slot === 'bride'
              ? 'bridePhoto'
              : slot === 'groom'
                ? 'groomPhoto'
                : slot === 'qris'
                  ? 'qrisPhoto'
                  : 'storyPhoto';

      setState((prev) => {
        const item = prev[stateKey];
        if (!item) return prev;
        const targetPreview = item.originalPreviewUrl || item.previewUrl;
        const targetData = item.originalDataUrl || item.dataUrl;
        return {
          ...prev,
          [stateKey]: {
            ...item,
            previewUrl: targetPreview,
            dataUrl: targetData,
            isCropped: false,
          },
        };
      });
    },
    [],
  );

  const handleCropperCancel = useCallback(() => {
    setActiveCropper(null);
  }, []);

  const handleGalleryPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const rawFiles = Array.from(e.target.files || []);
    if (rawFiles.length === 0) return;

    const validFiles: File[] = [];
    for (const file of rawFiles) {
      if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
        alert(
          `Ukuran foto "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) melebihi batas maksimal 25 MB dan dilewati.\n\nSilakan pilih foto di bawah 25 MB.`,
        );
      } else {
        validFiles.push(file);
      }
    }

    const files = validFiles.slice(0, galleryMaxItems);
    if (files.length === 0) {
      e.target.value = '';
      return;
    }

    const newItems = await Promise.all(
      files.map(async (file, idx) => {
        const blobUrl = URL.createObjectURL(file);
        const dataUrl = await compressImageToDataUrl(file).catch(
          () => undefined,
        );
        return {
          slot: 'gallery' as const,
          previewUrl: blobUrl,
          dataUrl,
          fileName: file.name,
          order: idx,
        };
      }),
    );

    setState((prev) => ({
      ...prev,
      galleryPhotos: [...prev.galleryPhotos, ...newItems].slice(
        0,
        galleryMaxItems,
      ),
    }));
    e.target.value = '';
  };

  const handleResetAll = () => {
    setState(extractInitialCustomizationState(initialFixture));
    setSubmittedResult(null);
    setDateAsked(null);
  };

  const handleSubmitOrderToAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !clientWhatsapp.trim()) {
      setSubmitError('Mohon lengkapi Nama Pemesan dan Nomor WhatsApp Anda.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    const draft = buildDraftSubmissionPayload({
      themeCode,
      clientName,
      clientWhatsapp,
      clientNotes,
      packageCode: selectedPackageCode,
      options: packageOptions,
      state,
      sample: defaultState,
    });
    const payload = {
      ...draft,
      photos: await fitPhotosToBudget(draft.photos, shrinkDataUrl),
    };

    const result = await submitOrder(payload);
    setSubmitting(false);
    if (result.kind === 'signed-out') {
      askToSignInAgain(null);
      return;
    }
    if (result.kind === 'refused') {
      setSubmitError(result.message);
      return;
    }

    const savedToServer = result.kind === 'saved';
    const referenceCode =
      (savedToServer && result.referenceCode) ||
      `IRV-${Math.random().toString(16).substring(2, 8).toUpperCase()}`;
    const savedPhotosCount = savedToServer ? result.savedPhotosCount : 0;
    const submittedPhotosCount = payload.photos.length;
    const whatsappUrl = buildWhatsappOrderUrl({
      referenceCode,
      templateDisplayName,
      themeCode,
      clientName,
      clientWhatsapp,
      clientNotes,
      packageCode: selectedPackageCode,
      options: packageOptions,
      saved: savedToServer,
      state,
      sample: defaultState,
    });
    setSubmittedResult({
      referenceCode,
      whatsappUrl,
      savedToServer,
      submittedPhotosCount,
      savedPhotosCount,
      droppedPhotosCount: Math.max(0, submittedPhotosCount - savedPhotosCount),
    });
    if (savedToServer) window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const uploadedPhotoCount = countSupportedUploadedPhotos(
    themeCode,
    state,
    initialFixture,
  );

  return (
    <div
      className={`irv-studio-shell ${drawerOpen ? 'is-drawer-open' : ''}`}
      data-testid="template-customizer-studio"
    >
      {/* ── Top Floating Sandbox Control Bar ── */}
      <header className="irv-studio-bar" role="region" aria-label="Panel Kontrol Simulasi Undangan">
        <div className="irv-studio-bar__left">
          {adminMode ? (
            <button
              type="button"
              onClick={() => window.history.back()}
              className="irv-studio-bar__back"
              title="Kembali"
              aria-label="Kembali"
            >
              <span aria-hidden="true">←</span>
              <span className="irv-studio-bar__back-text">Kembali</span>
            </button>
          ) : (
            <Link
              href="/design"
              className="irv-studio-bar__back"
              title="Kembali ke Design"
              aria-label="Kembali ke Design"
            >
              <span aria-hidden="true">←</span>
              <span className="irv-studio-bar__back-text">Design</span>
            </Link>
          )}
          <div className="irv-studio-bar__title-group">
            <span className="irv-studio-bar__template-name">
              {templateDisplayName}
            </span>
            <span
              className="irv-studio-bar__sandbox-pill"
              title={adminMode ? "Pratinjau template untuk admin" : "Ini adalah halaman pratinjau simulasi pribadi Anda, bukan tautan undangan publik aktif."}
            >
              {adminMode ? "Pratinjau Admin" : "Pratinjau Simulasi"}
            </span>
          </div>
        </div>

        {/* ── Figma-Style Viewport & Scale Switcher ── */}
        <div className="irv-studio-viewport-switcher" role="group" aria-label="Pilih ukuran layar pratinjau">
          <button
            type="button"
            className={`irv-studio-vp-btn ${viewportDevice === 'desktop' ? 'is-active' : ''}`}
            onClick={() => setViewportDevice('desktop')}
            title="Pratinjau Layar Laptop / Desktop (Penuh)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
            </svg>
            <span className="irv-studio-vp-btn__label">Desktop</span>
          </button>
          <button
            type="button"
            className={`irv-studio-vp-btn ${viewportDevice === 'tablet' ? 'is-active' : ''}`}
            onClick={() => {
              setViewportDevice('tablet');
              setDeviceZoom(80);
            }}
            title="Pratinjau Tablet (768 × 920 px)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
            <span className="irv-studio-vp-btn__label">Tablet</span>
          </button>
          <button
            type="button"
            className={`irv-studio-vp-btn ${viewportDevice === 'mobile' ? 'is-active' : ''}`}
            onClick={() => {
              setViewportDevice('mobile');
              setDeviceZoom(85);
            }}
            title="Pratinjau Layar HP / Smartphone (390 × 812 px)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
            <span className="irv-studio-vp-btn__label">HP (Mobile)</span>
          </button>

          {viewportDevice !== 'desktop' && (
            <div className="irv-studio-zoom-group" aria-label="Skala Zoom Layar">
              {[75, 85, 100].map((zoomVal) => (
                <button
                  key={zoomVal}
                  type="button"
                  className={`irv-studio-zoom-btn ${deviceZoom === zoomVal ? 'is-active' : ''}`}
                  onClick={() => setDeviceZoom(zoomVal)}
                  title={`Zoom ${zoomVal}%`}
                >
                  {zoomVal}%
                </button>
              ))}
            </div>
          )}
        </div>

        {!adminMode && (
          <div className="irv-studio-bar__actions">
            {clientAccount ? (
              <Link
                href="/undangan-saya"
                className="irv-studio-btn irv-studio-btn--customize"
                title="Buka Undangan Saya"
              >
                <span className="irv-studio-btn__label-full">Undangan Saya</span>
                <span className="irv-studio-btn__label-short">Akun</span>
              </Link>
            ) : (
              <button
                type="button"
                className="irv-studio-btn irv-studio-btn--customize"
                onClick={() => {
                  setPendingAuthAction(null);
                  setAuthModalReason('Masuk atau daftar akun gratis IRVITE untuk menyimpan draft dan memesan undangan.');
                  setAuthModalOpen(true);
                }}
              >
                <span className="irv-studio-btn__label-full">Masuk / Daftar</span>
                <span className="irv-studio-btn__label-short">Masuk</span>
              </button>
            )}

            <button
              type="button"
              className="irv-studio-btn irv-studio-btn--customize"
              disabled={savingDraft || loadingDraft}
              onClick={askToSave}
            >
              <span className="irv-studio-btn__label-full">{savingDraft ? 'Menyimpan...' : 'Simpan'}</span>
              <span className="irv-studio-btn__label-short">Simpan</span>
            </button>

            <button
              type="button"
              id="btn-toggle-customizer"
              className={`irv-studio-btn irv-studio-btn--customize ${drawerOpen ? 'is-active' : ''}`}
              onClick={() => setDrawerOpen((open) => !open)}
              aria-label={drawerOpen ? 'Tutup Panel Kustomisasi' : 'Buka Panel Kustomisasi Data & Foto'}
            >
              <span className="irv-studio-btn__label-full">{drawerOpen ? '✕ Tutup Panel' : 'Ubah Data & Foto'}</span>
              <span className="irv-studio-btn__label-short">{drawerOpen ? '✕ Tutup' : 'Ubah Data'}</span>
            </button>

            <button
              type="button"
              id="btn-open-submit-draft-modal"
              className="irv-studio-btn irv-studio-btn--submit"
              onClick={askToOrder}
              aria-label="Pesan Undangan Sekarang"
            >
              <span className="irv-studio-btn__label-full">Pesan Sekarang →</span>
              <span className="irv-studio-btn__label-short">Pesan →</span>
            </button>
          </div>
        )}
      </header>

      {/* ── Interactive Side Drawer ── */}
      {!adminMode && (
        <aside
          className={`irv-studio-drawer ${drawerOpen ? 'is-open' : ''}`}
          aria-label="Editor Personalisasi Klien"
        >
          <div className="irv-studio-drawer__header">
            <div className="irv-studio-drawer__header-top">
              <h2 className="irv-studio-drawer__title">
                Studio Simulasi • {templateDisplayName}
              </h2>
              <button
                type="button"
                className="irv-studio-drawer__reset-btn"
                onClick={handleResetAll}
                title="Kembalikan ke data contoh bawaan"
              >
                ↺ Kembalikan Semula
              </button>
            </div>
            <p className="irv-studio-drawer__subtitle">
              Sesuaikan nama, jadwal, dan foto untuk melihat simulasi undangan secara real-time. Format tampilan tetap tertata rapi sesuai standar desain <strong>IRVITE</strong>.
            </p>
          </div>

          {/* Drawer Navigation Tabs */}
          <div className="irv-studio-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'couple'}
              className={`irv-studio-tab ${activeTab === 'couple' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('couple')}
            >
              Mempelai
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'schedule'}
              className={`irv-studio-tab ${activeTab === 'schedule' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('schedule')}
            >
              Acara
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'story'}
              className={`irv-studio-tab ${activeTab === 'story' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('story')}
            >
              Kisah Cinta
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'photos'}
              className={`irv-studio-tab ${activeTab === 'photos' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('photos')}
            >
              Foto ({uploadedPhotoCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'words'}
              className={`irv-studio-tab ${activeTab === 'words' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('words')}
            >
              Kata &amp; Doa
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'patent'}
              className={`irv-studio-tab ${activeTab === 'patent' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('patent')}
            >
              Ketentuan
            </button>
          </div>

          {/* Drawer Body */}
          <div className="irv-studio-drawer__body">
            {/* TAB 1: COUPLE */}
            {activeTab === 'couple' && (
              <>
                <div className="irv-studio-section-banner">
                  Ketik nama panggilan dan nama lengkap Anda. Tampilan sampul dan profil mempelai di layar pratinjau akan langsung berubah otomatis.
                </div>

                <div className="irv-studio-card-group">
                  <h3 className="irv-studio-card-group__title">
                    <span>Mempelai Wanita (Pasangan 1)</span>
                  </h3>
                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Nama Panggilan</span>
                      <span className="irv-studio-label__hint">Tampil di Sampul</span>
                    </label>
                    <input
                      type="text"
                      className="irv-studio-input"
                      maxLength={40}
                      value={state.partnerOneName}
                      onKeyDown={(e) => {
                        if (/[0-9]/.test(e.key)) {
                          e.preventDefault();
                        }
                      }}
                      onChange={(e) => updateField('partnerOneName', e.target.value.replace(/[0-9]/g, ''))}
                      placeholder="Contoh: Nara"
                    />
                  </div>
                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Nama Lengkap & Gelar</span>
                    </label>
                    <input
                      type="text"
                      className="irv-studio-input"
                      maxLength={120}
                      value={state.partnerOneFullName}
                      onChange={(e) => updateField('partnerOneFullName', e.target.value)}
                      placeholder="Contoh: Rr. Nara Pramudita, S.Sn."
                    />
                  </div>
                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Keluarga / Nama Orang Tua</span>
                    </label>
                    <textarea
                      className="irv-studio-textarea"
                      rows={2}
                      maxLength={250}
                      value={state.partnerOneFamily}
                      onChange={(e) => updateField('partnerOneFamily', e.target.value)}
                      placeholder="Putri dari Bapak ... & Ibu ..."
                    />
                  </div>
                </div>

                <div className="irv-studio-card-group">
                  <h3 className="irv-studio-card-group__title">
                    <span>Mempelai Pria (Pasangan 2)</span>
                  </h3>
                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Nama Panggilan</span>
                      <span className="irv-studio-label__hint">Tampil di Sampul</span>
                    </label>
                    <input
                      type="text"
                      className="irv-studio-input"
                      maxLength={40}
                      value={state.partnerTwoName}
                      onKeyDown={(e) => {
                        if (/[0-9]/.test(e.key)) {
                          e.preventDefault();
                        }
                      }}
                      onChange={(e) => updateField('partnerTwoName', e.target.value.replace(/[0-9]/g, ''))}
                      placeholder="Contoh: Arka"
                    />
                  </div>
                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Nama Lengkap & Gelar</span>
                    </label>
                    <input
                      type="text"
                      className="irv-studio-input"
                      maxLength={120}
                      value={state.partnerTwoFullName}
                      onChange={(e) => updateField('partnerTwoFullName', e.target.value)}
                      placeholder="Contoh: Rm. Arka Suryaningrat, M.Ars."
                    />
                  </div>
                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Keluarga / Nama Orang Tua</span>
                    </label>
                    <textarea
                      className="irv-studio-textarea"
                      rows={2}
                      maxLength={250}
                      value={state.partnerTwoFamily}
                      onChange={(e) => updateField('partnerTwoFamily', e.target.value)}
                      placeholder="Putra dari Bapak ... & Ibu ..."
                    />
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: SCHEDULE & VENUE */}
            {activeTab === 'schedule' && (
              <>
                <div className="irv-studio-section-banner">
                  Atur tanggal, jam, dan lokasi acara. Hitung mundur (countdown) di undangan akan otomatis menyesuaikan dengan jadwal Anda.
                </div>

                <div className="irv-studio-field">
                  <label className="irv-studio-label">Zona Waktu Indonesia</label>
                  <select
                    className="irv-studio-select"
                    value={state.timeZone}
                    onChange={(e) =>
                      updateField(
                        'timeZone',
                        e.target.value as 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura',
                      )
                    }
                  >
                    <option value="Asia/Jakarta">WIB (Waktu Indonesia Barat)</option>
                    <option value="Asia/Makassar">WITA (Waktu Indonesia Tengah)</option>
                    <option value="Asia/Jayapura">WIT (Waktu Indonesia Timur)</option>
                  </select>
                </div>

                {state.ceremonies.map((ceremony, idx) => (
                  <div key={idx} className="irv-studio-card-group">
                    <h3 className="irv-studio-card-group__title">
                      <span>Rangkaian Acara #{idx + 1}</span>
                      {state.ceremonies.length > 1 && (
                        <button
                          type="button"
                          className="irv-studio-remove-btn"
                          style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                          onClick={() =>
                            updateField(
                              'ceremonies',
                              state.ceremonies.filter((_, i) => i !== idx),
                            )
                          }
                        >
                          Hapus
                        </button>
                      )}
                    </h3>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">Nama Acara</label>
                      <input
                        type="text"
                        className="irv-studio-input"
                        maxLength={80}
                        value={ceremony.title}
                        onChange={(e) =>
                          updateCeremony(idx, { title: e.target.value })
                        }
                        placeholder={idx === 0 ? 'Akad Nikah / Pemberkatan' : 'Resepsi Pernikahan'}
                      />
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label" htmlFor={`irv-ceremony-start-${idx}`}>
                        Waktu Mulai
                      </label>
                      <input
                        id={`irv-ceremony-start-${idx}`}
                        type="datetime-local"
                        className="irv-studio-input"
                        value={ceremony.startDateTime}
                        onFocus={() => {
                          beforeTypingRef.current = state;
                        }}
                        onBlur={() => {
                          beforeTypingRef.current = null;
                        }}
                        onChange={(e) =>
                          updateCeremony(idx, { startDateTime: e.target.value })
                        }
                        aria-invalid={dateAsked && missingDate?.index === idx ? true : undefined}
                        aria-describedby={missingDate?.index === idx ? `irv-ceremony-start-${idx}-note` : undefined}
                      />
                      {missingDate?.index === idx && (
                        <div
                          id={`irv-ceremony-start-${idx}-note`}
                          className={`irv-studio-date-note ${dateAsked ? 'is-asked' : ''}`}
                          role={dateAsked ? 'alert' : undefined}
                        >
                          <span>{missingDate.message}</span>
                          {ceremony.startDateTime && !state.eventDayChosen && (
                            <button type="button" onClick={() => setState(keepEventDay)}>
                              Tanggal ini sudah benar
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">Waktu Selesai</label>
                      <input
                        type="datetime-local"
                        className="irv-studio-input"
                        value={ceremony.endDateTime}
                        onChange={(e) =>
                          updateCeremony(idx, { endDateTime: e.target.value })
                        }
                      />
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">Nama Gedung / Tempat</label>
                      <input
                        type="text"
                        className="irv-studio-input"
                        maxLength={150}
                        value={ceremony.venue}
                        onChange={(e) =>
                          updateCeremony(idx, { venue: e.target.value })
                        }
                        placeholder="Contoh: Pendopo Agung / The Glasshouse"
                      />
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">Alamat Lengkap</label>
                      <textarea
                        className="irv-studio-textarea"
                        rows={2}
                        maxLength={300}
                        value={ceremony.address}
                        onChange={(e) =>
                          updateCeremony(idx, { address: e.target.value })
                        }
                        placeholder="Jl. ..."
                      />
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">
                        <span>Tautan Google Maps (Opsional)</span>
                      </label>
                      <input
                        type="url"
                        className="irv-studio-input"
                        value={ceremony.mapsUrl}
                        onChange={(e) =>
                          updateCeremony(idx, { mapsUrl: e.target.value })
                        }
                        placeholder="https://maps.google.com/..."
                      />
                    </div>
                  </div>
                ))}

                {state.ceremonies.length < 2 && (
                  <button
                    type="button"
                    className="irv-studio-drawer__reset-btn"
                    style={{ padding: '9px', width: '100%' }}
                    onClick={() =>
                      updateField('ceremonies', [
                        ...state.ceremonies,
                        receptionAfter(state.ceremonies[0]),
                      ])
                    }
                  >
                    + Tambah Sesi Acara Kedua (Resepsi)
                  </button>
                )}
              </>
            )}

            {/* TAB: STORY / KISAH CINTA */}
            {activeTab === 'story' && (
              <>
                <div className="irv-studio-section-banner">
                  Susun rangkuman perjalanan cinta Anda dalam babak-babak kisah penuh kenangan. Setiap perubahan teks dan tahun akan langsung tampil di linimasa pratinjau.
                </div>

                {state.stories.map((item, idx) => (
                  <div key={idx} className="irv-studio-card-group">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: '10px',
                      }}
                    >
                      <h3
                        className="irv-studio-card-group__title"
                        style={{ margin: 0 }}
                      >
                        <span>Babak {idx + 1}</span>
                      </h3>
                      {state.stories.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeStory(idx)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#f87171',
                            fontSize: '12px',
                            cursor: 'pointer',
                            fontWeight: 500,
                            padding: '2px 6px',
                          }}
                        >
                          ✕ Hapus
                        </button>
                      )}
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">
                        <span>Tahun / Momen Waktu</span>
                        <span className="irv-studio-label__hint">
                          Contoh: 2022 atau 14 Feb 2022
                        </span>
                      </label>
                      <input
                        type="text"
                        className="irv-studio-input"
                        maxLength={30}
                        value={item.year}
                        onChange={(e) =>
                          updateStory(idx, { year: e.target.value })
                        }
                        placeholder="Contoh: 2022"
                      />
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">
                        <span>Judul Babak</span>
                      </label>
                      <input
                        type="text"
                        className="irv-studio-input"
                        maxLength={70}
                        value={item.title}
                        onChange={(e) =>
                          updateStory(idx, { title: e.target.value })
                        }
                        placeholder="Contoh: Pertemuan Pertama"
                      />
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">
                        <span>Kisah & Cerita Singkat</span>
                        <span className="irv-studio-label__hint">
                          {item.description.length}/350
                        </span>
                      </label>
                      <textarea
                        className="irv-studio-textarea"
                        rows={3}
                        maxLength={350}
                        value={item.description}
                        onChange={(e) =>
                          updateStory(idx, { description: e.target.value })
                        }
                        placeholder="Tuliskan kisah singkat perjalanan cinta pada babak ini..."
                      />
                    </div>
                  </div>
                ))}

                {state.stories.length < 6 && (
                  <button
                    type="button"
                    className="irv-studio-drawer__reset-btn"
                    style={{ padding: '9px', width: '100%', marginTop: '6px' }}
                    onClick={addStory}
                  >
                    + Tambah Babak Kisah Cinta
                  </button>
                )}
              </>
            )}

            {/* TAB 3: PHOTOS */}
            {activeTab === 'photos' && (
              <>
                <div className="irv-studio-section-banner">
                  Template <strong>{templateDisplayName}</strong> menyediakan{' '}
                  <strong>{photoSlotsConfig.length} bagian foto</strong> sesuai
                  tata letak aslinya. Unggah foto Anda untuk melihat pratinjau
                  langsung dan mengirimkannya ke Dashboard Super Admin!
                </div>

                {photoSlotsConfig.map((slotCfg, idx) => {
                  const slotNumber = idx + 1;

                  if (slotCfg.slot === 'gallery') {
                    return (
                      <div key={slotCfg.slot} className="irv-studio-photo-box">
                        <div className="irv-studio-label">
                          <span>
                            {slotNumber}. {slotCfg.title}
                          </span>
                          <span className="irv-studio-label__hint">
                            {state.galleryPhotos.length}/{slotCfg.maxItems} Foto •{' '}
                            {slotCfg.hint}
                          </span>
                        </div>

                        {state.galleryPhotos.length > 0 && (
                          <div className="irv-studio-gallery-grid">
                            {state.galleryPhotos
                              .slice(0, slotCfg.maxItems)
                              .map((item, gIdx) => (
                                <div
                                  key={gIdx}
                                  className="irv-studio-gallery-item"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={item.previewUrl}
                                    alt={`Galeri Klien ${gIdx + 1}`}
                                  />
                                  <button
                                    type="button"
                                    title="Hapus foto ini"
                                    onClick={() =>
                                      updateField(
                                        'galleryPhotos',
                                        state.galleryPhotos.filter(
                                          (_, i) => i !== gIdx,
                                        ),
                                      )
                                    }
                                  >
                                    ✕
                                  </button>
                                </div>
                              ))}
                          </div>
                        )}

                        <div className="irv-studio-photo-actions">
                          {state.galleryPhotos.length < slotCfg.maxItems && (
                            <label className="irv-studio-upload-btn">
                              <span>{slotCfg.uploadButtonLabel}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                                multiple
                                style={{ display: 'none' }}
                                onChange={handleGalleryPhotoUpload}
                              />
                            </label>
                          )}
                          {state.galleryPhotos.length > 0 && (
                            <button
                              type="button"
                              className="irv-studio-remove-btn"
                              onClick={() => updateField('galleryPhotos', [])}
                            >
                              {slotCfg.resetButtonLabel}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }

                  const singleSlot = slotCfg.slot as Exclude<
                    CustomPhotoSlotKey,
                    'gallery'
                  >;
                  const stateKey =
                    singleSlot === 'hero'
                      ? 'heroPhoto'
                      : singleSlot === 'bride'
                        ? 'bridePhoto'
                        : singleSlot === 'groom'
                          ? 'groomPhoto'
                          : singleSlot === 'story'
                            ? 'storyPhoto'
                            : 'closingPhoto';

                  const currentPhoto = state[stateKey];
                  const dynamicTitle =
                    singleSlot === 'bride'
                      ? `${slotCfg.title} (${state.partnerOneName || 'Mempelai Wanita'})`
                      : singleSlot === 'groom'
                        ? `${slotCfg.title} (${state.partnerTwoName || 'Mempelai Pria'})`
                        : slotCfg.title;

                  return (
                    <div key={slotCfg.slot} className="irv-studio-photo-box">
                      <div className="irv-studio-label">
                        <span>
                          {slotNumber}. {dynamicTitle}
                        </span>
                        <span className="irv-studio-label__hint">
                          {slotCfg.hint}
                        </span>
                      </div>
                      {currentPhoto && (
                        <div className="irv-studio-photo-preview-row">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={currentPhoto.previewUrl}
                            alt={`Pratinjau ${slotCfg.title}`}
                            className="irv-studio-photo-thumb"
                          />
                          <div style={{ fontSize: '0.76rem', color: '#394640' }}>
                            <strong>
                              {currentPhoto.fileName || slotCfg.title}
                            </strong>
                            <div>{slotCfg.description}</div>
                          </div>
                        </div>
                      )}
                      <div className="irv-studio-photo-actions">
                        <label className="irv-studio-upload-btn">
                          <span>{slotCfg.uploadButtonLabel}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                            style={{ display: 'none' }}
                            onChange={(e) =>
                              handleSinglePhotoUpload(singleSlot, e)
                            }
                          />
                        </label>
                        {currentPhoto && (
                          <button
                            type="button"
                            className="irv-studio-crop-trigger-btn"
                            onClick={() =>
                              handleOpenCropperForExisting(
                                singleSlot,
                                dynamicTitle,
                                currentPhoto,
                              )
                            }
                            title="Atur ulang posisi, zoom in/out, atau rotasi foto dari file asli"
                          >
                            Atur Posisi / Zoom
                          </button>
                        )}
                        {currentPhoto && currentPhoto.isCropped && (
                          <button
                            type="button"
                            className="irv-studio-revert-btn"
                            onClick={() => handleRevertToOriginal(singleSlot)}
                            title="Hapus editan potongan dan kembali ke foto asli"
                          >
                            ↺ Hapus Editan
                          </button>
                        )}
                        {currentPhoto && (
                          <button
                            type="button"
                            className="irv-studio-remove-btn"
                            onClick={() => updateField(stateKey, null)}
                          >
                            {slotCfg.resetButtonLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {/* TAB 4: WORDS, PRAYER & GIFTS */}
            {activeTab === 'words' && (
              <>
                <div className="irv-studio-section-banner">
                  Sesuaikan kutipan romantis, kalimat pengantar undangan, doa pernikahan, dan rekening tanda kasih.
                </div>

                <div className="irv-studio-card-group">
                  <h3 className="irv-studio-card-group__title">
                    <span>Untaian Kata & Doa</span>
                  </h3>

                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Kutipan Cinta / Statement</span>
                    </label>
                    <textarea
                      className="irv-studio-textarea"
                      rows={2}
                      maxLength={255}
                      value={state.quoteText}
                      onChange={(e) => updateField('quoteText', e.target.value)}
                    />
                    <div className="irv-studio-counter">
                      {state.quoteText.length} / 255 karakter
                    </div>
                  </div>

                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Kalimat Pembuka Undangan</span>
                    </label>
                    <textarea
                      className="irv-studio-textarea"
                      rows={3}
                      maxLength={255}
                      value={state.openingText}
                      onChange={(e) => updateField('openingText', e.target.value)}
                    />
                    <div className="irv-studio-counter">
                      {state.openingText.length} / 255 karakter
                    </div>
                  </div>

                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Doa / Ayat Suci Pernikahan</span>
                    </label>
                    <textarea
                      className="irv-studio-textarea"
                      rows={3}
                      maxLength={255}
                      value={state.prayerText}
                      onChange={(e) => updateField('prayerText', e.target.value)}
                    />
                    <div className="irv-studio-counter">
                      {state.prayerText.length} / 255 karakter
                    </div>
                  </div>

                  <div className="irv-studio-field">
                    <label className="irv-studio-label">
                      <span>Kalimat Penutup & Ucapan Terima Kasih</span>
                    </label>
                    <textarea
                      className="irv-studio-textarea"
                      rows={3}
                      maxLength={255}
                      value={state.closingText}
                      onChange={(e) => updateField('closingText', e.target.value)}
                    />
                    <div className="irv-studio-counter">
                      {state.closingText.length} / 255 karakter
                    </div>
                  </div>
                </div>

                <div className="irv-studio-card-group">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '8px',
                    }}
                  >
                    <h3 className="irv-studio-card-group__title" style={{ margin: 0 }}>
                      <span>Nomor Rekening Bank (Bisa 1 atau 2 Rekening)</span>
                    </h3>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        color: state.giftAccounts.length >= 2 ? '#b45309' : '#475569',
                        background: state.giftAccounts.length >= 2 ? '#fef3c7' : '#f1f5f9',
                        padding: '2px 8px',
                        borderRadius: '999px',
                      }}
                    >
                      {state.giftAccounts.length} / 2 Rekening
                    </span>
                  </div>

                  {state.giftAccounts.length === 0 ? (
                    <div
                      style={{
                        padding: '14px',
                        borderRadius: '8px',
                        background: '#fdfbf7',
                        border: '1px dashed #d6cbba',
                        fontSize: '12px',
                        color: '#665b4c',
                        textAlign: 'center',
                        lineHeight: 1.5,
                      }}
                    >
                      Belum ada nomor rekening bank yang ditambahkan. Anda dapat menambahkan 1 atau 2 rekening bank transfer, atau cukup menggunakan Barcode QRIS di bawah.
                    </div>
                  ) : (
                    state.giftAccounts.map((acc, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          padding: '12px',
                          background: '#fdfbf7',
                          borderRadius: '8px',
                          border: '1px solid #e8e2d5',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span
                            style={{
                              fontSize: '12px',
                              fontWeight: 700,
                              color: '#8c6527',
                              letterSpacing: '0.04em',
                            }}
                          >
                            Rekening #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeGiftAccount(idx)}
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              color: '#b91c1c',
                              background: '#fef2f2',
                              border: '1px solid #fecaca',
                              borderRadius: '4px',
                              padding: '3px 8px',
                              cursor: 'pointer',
                            }}
                            aria-label={`Hapus rekening ${idx + 1}`}
                          >
                            Hapus Rekening
                          </button>
                        </div>

                        <div className="irv-studio-field-row">
                          <div className="irv-studio-field">
                            <label className="irv-studio-label">Nama Bank</label>
                            <input
                              type="text"
                              className="irv-studio-input"
                              value={acc.bankName}
                              onChange={(e) =>
                                updateGiftAccount(idx, { bankName: e.target.value })
                              }
                              placeholder="Contoh: BCA / Mandiri / BRI"
                            />
                          </div>
                          <div className="irv-studio-field">
                            <label className="irv-studio-label">No. Rekening</label>
                            <input
                              type="text"
                              className="irv-studio-input"
                              value={acc.accountNumber}
                              onChange={(e) =>
                                updateGiftAccount(idx, {
                                  accountNumber: e.target.value,
                                })
                              }
                              placeholder="1234567890"
                            />
                          </div>
                        </div>
                        <div className="irv-studio-field">
                          <label className="irv-studio-label">Atas Nama (Pemilik)</label>
                          <input
                            type="text"
                            className="irv-studio-input"
                            value={acc.accountHolder}
                            onChange={(e) =>
                              updateGiftAccount(idx, {
                                accountHolder: e.target.value,
                              })
                            }
                            placeholder="Nama Lengkap Pemilik Rekening"
                          />
                        </div>
                      </div>
                    ))
                  )}

                  {state.giftAccounts.length < 2 && (
                    <button
                      type="button"
                      onClick={addGiftAccount}
                      style={{
                        padding: '8px 12px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#1b4332',
                        background: '#f0fdf4',
                        border: '1px dashed #86efac',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                      }}
                    >
                      <span>+ Tambah Rekening {state.giftAccounts.length === 0 ? 'Pertama' : 'Kedua'} (Maks. 2)</span>
                    </button>
                  )}

                  {/* Barcode QRIS Upload */}
                  <div
                    style={{
                      marginTop: '8px',
                      paddingTop: '12px',
                      borderTop: '1px dashed #e2ddd3',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <label className="irv-studio-label">
                      <span>Barcode QRIS Amplop Digital (Opsional)</span>
                      <span className="irv-studio-label-hint">
                        Scan Semua Bank &amp; e-Wallet
                      </span>
                    </label>

                    {state.qrisPhoto ? (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          padding: '10px',
                          borderRadius: '10px',
                          border: '1px solid #d4c4a8',
                          background: '#fdfbf7',
                        }}
                      >
                        <img
                          src={state.qrisPhoto.previewUrl}
                          alt="Pratinjau QRIS"
                          style={{
                            width: '64px',
                            height: '64px',
                            objectFit: 'contain',
                            background: '#fff',
                            borderRadius: '6px',
                            border: '1px solid #e5e0d5',
                            padding: '4px',
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: '12px',
                              fontWeight: 700,
                              color: '#2c251d',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {state.qrisPhoto.fileName || 'Barcode QRIS Terpasang'}
                          </div>
                          <div style={{ fontSize: '11px', color: '#7a6f62', marginTop: '2px' }}>
                            Tampil di seksi Amplop Digital &amp; siap untuk Pajangan Meja
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <button
                            type="button"
                            className="irv-studio-crop-trigger-btn"
                            onClick={() =>
                              handleOpenCropperForExisting(
                                'qris',
                                'Barcode Pembayaran QRIS',
                                state.qrisPhoto!,
                              )
                            }
                            title="Atur ulang posisi dan zoom barcode QRIS dari file asli"
                          >
                            Atur Posisi / Zoom
                          </button>
                          {state.qrisPhoto.isCropped && (
                            <button
                              type="button"
                              className="irv-studio-revert-btn"
                              onClick={() => handleRevertToOriginal('qris')}
                              title="Hapus editan potongan dan kembali ke gambar barcode asli"
                            >
                              ↺ Hapus Editan
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => updateField('qrisPhoto', null)}
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              color: '#b91c1c',
                              background: '#fef2f2',
                              border: '1px solid #fecaca',
                              borderRadius: '6px',
                              padding: '5px 10px',
                              cursor: 'pointer',
                            }}
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <label className="irv-studio-upload-zone">
                      <span className="irv-studio-upload-btn">
                        {state.qrisPhoto
                          ? 'Ganti Gambar Barcode QRIS'
                          : 'Unggah Gambar Barcode QRIS'}
                      </span>
                      <span style={{ fontSize: '11px', color: '#7a6f62' }}>
                        Tamu dapat langsung scan atau mengunduh QRIS dari undangan
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        style={{ display: 'none' }}
                        onChange={(e) => handleSinglePhotoUpload('qris', e)}
                      />
                    </label>
                  </div>
                </div>
              </>
            )}

            {/* TAB 5: PATENTED / LOCKED DESIGN */}
            {activeTab === 'patent' && (
              <>
                <div className="irv-studio-section-banner">
                  Untuk menjaga kualitas visual setara undangan editorial mewah, elemen struktur dan artistik di bawah ini <strong>merupakan ketentuan desain baku</strong> dari tim <strong>IRVITE</strong> dan tidak dapat diubah.
                </div>

                {PATENTED_DESIGN_RULES.map((rule) => (
                  <div key={rule.id} className="irv-studio-patent-card">
                    <div className="irv-studio-patent-card__top">
                      <span className="irv-studio-patent-card__title">
                        {rule.title}
                      </span>
                      <span className="irv-studio-patent-badge">
                        Ketentuan Desain
                      </span>
                    </div>
                    <p className="irv-studio-patent-card__desc">
                      {rule.description}
                    </p>
                  </div>
                ))}
              </>
            )}
          </div>

          {/* Drawer Footer CTA */}
          <div className="irv-studio-drawer__footer">
            <button
              type="button"
              className="irv-studio-drawer__footer-cta"
              onClick={askToOrder}
            >
              Cocok dengan Tampilan Ini? Pesan Sekarang →
            </button>
          </div>
        </aside>
      )}

      {/* ── Live Preview Stage (Figma-Style Canvas & Device Frame) ── */}
      <div className={`irv-studio-preview-stage is-device-${viewportDevice}`}>
        {viewportDevice !== 'desktop' && (
          <div className="irv-studio-canvas-hud">
            <span className="irv-studio-canvas-hud__badge">
              {viewportDevice === 'mobile'
                ? 'Mobile View • 390 × 812 px'
                : 'Tablet View • 768 × 920 px'}
            </span>
            <span className="irv-studio-canvas-hud__hint">
              Scroll di dalam layar perangkat untuk menjelajahi undangan
            </span>
          </div>
        )}

        <div
          className={`irv-studio-device-shell is-device-${viewportDevice}`}
          style={
            viewportDevice !== 'desktop'
              ? {
                transform: `scale(${deviceZoom / 100})`,
                transformOrigin: 'top center',
              }
              : undefined
          }
        >
          {viewportDevice === 'mobile' && (
            <div className="irv-studio-phone-notch" aria-hidden="true">
              <span className="irv-studio-phone-camera" />
            </div>
          )}
          <div className={`irv-studio-device-frame is-device-${viewportDevice}`}>
            <div ref={setPageFrame} className="irv-studio-device-scroller">
              <PageFrameContext.Provider value={pageFrame}>
                <RenderTheme
                  themeCode={themeCode}
                  data={liveFixture}
                  uniqueCode=""
                  isPreview={true}
                  previewFocus="cover"
                  mode="PUBLIC"
                />
              </PageFrameContext.Provider>
            </div>
            <PreviewWatermark
              show={shouldShowPreviewWatermark({ kind: 'demo', adminMode })}
              note="Tanda air IRVITE hilang otomatis setelah undangan diaktifkan."
            />
          </div>
          {viewportDevice === 'mobile' && (
            <div className="irv-studio-phone-homebar" aria-hidden="true" />
          )}
        </div>
      </div>

      {/* ── Submit to Super Admin & WhatsApp Modal (2-Step Flow) ── */}
      {!adminMode && showOrderModal && (
        <div
          className="irv-studio-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="studio-order-modal-title"
        >
          <div
            className="irv-studio-modal"
            style={{ maxWidth: '680px', maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="irv-studio-modal__header">
              <div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#0f766e',
                    marginBottom: '2px',
                  }}
                >
                  Langkah {orderModalStep} dari 2 •{' '}
                  {orderModalStep === 1
                    ? 'Pilih Paket & Sesuaikan Komponen'
                    : 'Ringkasan Harga & Data Pemesan'}
                </div>
                <h2
                  id="studio-order-modal-title"
                  className="irv-studio-modal__title"
                >
                  {orderModalStep === 1
                    ? 'Pilih Paket Layanan Pernikahan'
                    : 'Kirim Draf Personalisasi ke Admin IRVITE'}
                </h2>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#59655f' }}>
                  {orderModalStep === 1
                    ? 'Pilih paket atau rakit sendiri sesuai kebutuhan tamu dan petugas di lokasi acara.'
                    : 'Periksa rincian paket dan lengkapi data pemesan untuk menyimpan draf ke Dashboard Admin.'}
                </p>
              </div>
              <button
                type="button"
                className="irv-studio-modal__close"
                onClick={() => setShowOrderModal(false)}
                aria-label="Tutup modal"
              >
                ✕
              </button>
            </div>

            {orderModalStep === 1 ? (
              <div
                data-testid="order-modal-step-1"
                style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
              >
                {/* Tab Filter Kategori Layanan */}
                <div
                  role="tablist"
                  aria-label="Filter kategori paket layanan"
                  data-testid="order-modal-category-tabs"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '6px',
                    padding: '6px',
                    borderRadius: '10px',
                    background: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  {(
                    [
                      { id: 'ALL', label: 'Semua Paket' },
                      { id: 'UNDANGAN', label: 'Undangan Digital Saja' },
                      { id: 'BUKU_TAMU', label: 'Undangan + Buku Tamu QR' },
                      { id: 'CUSTOM', label: 'Rakit Sendiri' },
                    ] as const
                  ).map((tab) => {
                    const active = modalCategoryFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`modal-filter-tab-${tab.id}`}
                        onClick={() => {
                          setModalCategoryFilter(tab.id);
                          if (tab.id === 'CUSTOM') {
                            handleSelectPackage('CUSTOM');
                          } else if (
                            tab.id === 'UNDANGAN' &&
                            selectedPackageCode !== 'SACRED'
                          ) {
                            handleSelectPackage('SACRED');
                          } else if (
                            tab.id === 'BUKU_TAMU' &&
                            (selectedPackageCode === 'SACRED' ||
                              selectedPackageCode === 'CUSTOM')
                          ) {
                            handleSelectPackage('SIGNATURE');
                          }
                        }}
                        style={{
                          flex: '1 1 auto',
                          padding: '7px 12px',
                          borderRadius: '7px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          border: active
                            ? '1px solid #0f766e'
                            : '1px solid transparent',
                          background: active ? '#0f766e' : 'transparent',
                          color: active ? '#ffffff' : '#334155',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Preset Package Cards + Rakit Sendiri */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
                    gap: '10px',
                  }}
                >
                  {/* Undangan Digital Saja Cards (Sacred 50 / 150 / 300 when UNDANGAN filter is active, or Sacred base when ALL) */}
                  {modalCategoryFilter === 'UNDANGAN'
                    ? UNDANGAN_SHOWCASE_CARDS.map((card, idx) => {
                      const masterCard = masterConfig.undanganShowcaseCards.find(
                        (c) => c.capacityTier === card.capacityTier,
                      );
                      const cardPrice =
                        masterCard?.price ??
                        masterConfig.serviceRates.capacityPrices[card.capacityTier] ??
                        card.price;
                      const cardOriginalPrice = masterCard?.originalPrice ?? card.originalPrice;
                      const isSelected =
                        selectedPackageCode === 'SACRED' &&
                        (packageOptions.capacityTier ?? 50) ===
                        card.capacityTier;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          data-testid={
                            idx === 0
                              ? 'modal-pkg-card-SACRED'
                              : `modal-pkg-card-${card.id}`
                          }
                          onClick={() => {
                            setSelectedPackageCode('SACRED');
                            setPackageOptions({
                              ...getDefaultOptionsForPackage('SACRED'),
                              capacityTier: card.capacityTier,
                            });
                          }}
                          style={{
                            textAlign: 'left',
                            padding: '12px',
                            borderRadius: '10px',
                            border: isSelected
                              ? '2px solid #0f766e'
                              : '1px solid #d1dbd6',
                            background: isSelected ? '#f0fdfa' : '#ffffff',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '4px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '0.65rem',
                                fontWeight: 700,
                                background: '#f1f5f9',
                                color: '#475569',
                                padding: '2px 7px',
                                borderRadius: '999px',
                              }}
                            >
                              Undangan Saja (Tanpa QR)
                            </span>
                            {card.popular && (
                              <span
                                style={{
                                  fontSize: '0.65rem',
                                  fontWeight: 700,
                                  background: '#ccfbf1',
                                  color: '#115e59',
                                  padding: '2px 6px',
                                  borderRadius: '999px',
                                }}
                              >
                                Favorit
                              </span>
                            )}
                          </div>
                          <strong
                            style={{ fontSize: '0.9rem', color: '#14261c' }}
                          >
                            {card.name}
                          </strong>
                          {cardOriginalPrice > cardPrice && (
                            <div
                              style={{
                                fontSize: '0.72rem',
                                color: '#64748b',
                                lineHeight: 1.1,
                              }}
                            >
                              Rp{' '}
                              <span style={{ textDecoration: 'line-through' }}>
                                {Math.round(cardOriginalPrice).toLocaleString(
                                  'id-ID',
                                )}
                              </span>
                            </div>
                          )}
                          <div
                            style={{
                              fontSize: '0.95rem',
                              fontWeight: 700,
                              color: '#0f766e',
                            }}
                          >
                            {formatRupiah(cardPrice)}
                          </div>
                          <div
                            style={{ fontSize: '0.73rem', color: '#475569' }}
                          >
                            hingga {card.capacityTier} undangan (1 undangan
                            bisa untuk keluarga) • Sebar WA, RSVP &amp; Amplop
                            Digital
                          </div>
                        </button>
                      );
                    })
                    : PRESET_PACKAGE_CODES.filter((code) => {
                      if (modalCategoryFilter === 'CUSTOM') return false;
                      if (modalCategoryFilter === 'BUKU_TAMU') {
                        return (
                          WEDDING_PACKAGE_CATALOG[code].serviceCategory ===
                          'BUKU_TAMU'
                        );
                      }
                      return true;
                    }).map((code) => {
                      const pkg = WEDDING_PACKAGE_CATALOG[code];
                      const presetCfg = masterConfig.presetPackages[code];
                      const price = presetCfg?.price ?? PACKAGE_PRICES[ACTIVE_PRICE_TIER][code];
                      const originalPrice = presetCfg?.originalPrice ?? PACKAGE_PRICES.NORMAL[code];
                      const isSelected = selectedPackageCode === code;
                      const isBukuTamu = pkg.serviceCategory === 'BUKU_TAMU';
                      return (
                        <button
                          key={code}
                          type="button"
                          data-testid={`modal-pkg-card-${code}`}
                          onClick={() => handleSelectPackage(code)}
                          style={{
                            textAlign: 'left',
                            padding: '12px',
                            borderRadius: '10px',
                            border: isSelected
                              ? '2px solid #0f766e'
                              : '1px solid #d1dbd6',
                            background: isSelected ? '#f0fdfa' : '#ffffff',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '4px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '0.65rem',
                                fontWeight: 700,
                                background: isBukuTamu
                                  ? '#eff6ff'
                                  : '#f1f5f9',
                                color: isBukuTamu ? '#1d4ed8' : '#475569',
                                padding: '2px 7px',
                                borderRadius: '999px',
                              }}
                            >
                              {isBukuTamu
                                ? 'Undangan + Buku Tamu QR'
                                : 'Undangan Saja'}
                            </span>
                            {pkg.popular && (
                              <span
                                style={{
                                  fontSize: '0.66rem',
                                  fontWeight: 700,
                                  background: '#ccfbf1',
                                  color: '#115e59',
                                  padding: '2px 6px',
                                  borderRadius: '999px',
                                }}
                              >
                                Populer
                              </span>
                            )}
                          </div>
                          <strong
                            style={{ fontSize: '0.88rem', color: '#14261c' }}
                          >
                            {pkg.name}
                          </strong>
                          {originalPrice > price && (
                            <div
                              style={{
                                fontSize: '0.72rem',
                                color: '#64748b',
                                lineHeight: 1.1,
                              }}
                            >
                              Rp{' '}
                              <span style={{ textDecoration: 'line-through' }}>
                                {Math.round(originalPrice).toLocaleString(
                                  'id-ID',
                                )}
                              </span>
                            </div>
                          )}
                          <div
                            style={{
                              fontSize: '0.95rem',
                              fontWeight: 700,
                              color: '#0f766e',
                            }}
                          >
                            {formatRupiah(price)}
                          </div>
                          <div
                            style={{ fontSize: '0.73rem', color: '#475569' }}
                          >
                            hingga {pkg.baseCapacity} undangan (1 undangan bisa
                            untuk keluarga) •{' '}
                            {pkg.includedPetugas === 0 && isBukuTamu
                              ? '0 petugas (Mandiri HP Keluarga)'
                              : `${pkg.includedPetugas} petugas`}
                            {pkg.includedSupervisor ? ' + 1 spv' : ''}
                            {pkg.includesAkrilik ? ' • akrilik' : ''}
                          </div>
                          {code === 'SEWA_SISTEM' && (
                            <div
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 600,
                                color: '#047857',
                                background: '#ecfdf5',
                                padding: '3px 6px',
                                borderRadius: '5px',
                                marginTop: '2px',
                              }}
                            >
                              ✓ Gratis Video &amp; PDF Panduan Panitia Keluarga
                            </div>
                          )}
                        </button>
                      );
                    })}

                  {(modalCategoryFilter === 'ALL' ||
                    modalCategoryFilter === 'CUSTOM') && (
                      <button
                        type="button"
                        data-testid="modal-pkg-card-CUSTOM"
                        onClick={() => handleSelectPackage('CUSTOM')}
                        style={{
                          textAlign: 'left',
                          padding: '12px',
                          borderRadius: '10px',
                          border:
                            selectedPackageCode === 'CUSTOM'
                              ? '2px solid #0f766e'
                              : '1px solid #d1dbd6',
                          background:
                            selectedPackageCode === 'CUSTOM'
                              ? '#f0fdfa'
                              : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '5px',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            background: '#fef3c7',
                            color: '#92400e',
                            padding: '2px 7px',
                            borderRadius: '999px',
                            alignSelf: 'flex-start',
                          }}
                        >
                          Fleksibel A La Carte
                        </span>
                        <strong style={{ fontSize: '0.88rem', color: '#14261c' }}>
                          Rakit Sendiri
                        </strong>
                        <div
                          style={{
                            fontSize: '0.95rem',
                            fontWeight: 700,
                            color: '#0f766e',
                          }}
                        >
                          Mulai {formatRupiah(masterConfig.serviceRates.capacityPrices[50] ?? CAPACITY_BASE_PRICES[50])}
                        </div>
                        <div style={{ fontSize: '0.73rem', color: '#475569' }}>
                          Atur kapasitas &amp; komponen bebas tanpa paket
                        </div>
                      </button>
                    )}
                </div>

                {/* Panel Sesuaikan Komponen */}
                <div
                  data-testid="order-modal-customize-panel"
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      color: '#1e293b',
                    }}
                  >
                    Sesuaikan Kapasitas &amp; Add-on (
                    {getPackageDisplayLabel(selectedPackageCode)})
                  </div>

                  {/* Capacity Tier Selector */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <span style={{ fontSize: '0.78rem', color: '#334155' }}>
                      Kapasitas Undangan (1 undangan bisa untuk keluarga)
                    </span>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {CAPACITY_TIERS.map((tier) => {
                        const baseCap = isPresetPackageCode(selectedPackageCode)
                          ? WEDDING_PACKAGE_CATALOG[selectedPackageCode]
                            .baseCapacity
                          : 50;
                        const isDisabled =
                          isPresetPackageCode(selectedPackageCode) &&
                          tier < baseCap;
                        const activeCap =
                          livePricing.entitlements.maxGuests === tier;
                        return (
                          <button
                            key={tier}
                            type="button"
                            disabled={isDisabled}
                            onClick={() =>
                              setPackageOptions((prev) => ({
                                ...prev,
                                capacityTier: tier as CapacityTier,
                              }))
                            }
                            style={{
                              padding: '4px 10px',
                              borderRadius: '6px',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              border: activeCap
                                ? '1.5px solid #0f766e'
                                : '1px solid #cbd5e1',
                              background: activeCap
                                ? '#0f766e'
                                : isDisabled
                                  ? '#f1f5f9'
                                  : '#ffffff',
                              color: activeCap
                                ? '#ffffff'
                                : isDisabled
                                  ? '#94a3b8'
                                  : '#1e293b',
                              cursor: isDisabled ? 'not-allowed' : 'pointer',
                            }}
                          >
                            hingga {tier} undangan
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Extra Petugas Stepper (0..20) */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.78rem', color: '#334155' }}>
                        {selectedPackageCode === 'CUSTOM'
                          ? 'Jumlah Petugas Check-in (per acara, maks. 6 jam)'
                          : `Tambahan Petugas Check-in (Bawaan: ${WEDDING_PACKAGE_CATALOG[selectedPackageCode].includedPetugas})`}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        +{formatRupiah(masterConfig.serviceRates.petugasUnit ?? PETUGAS_UNIT)} / orang (maks. 20)
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <button
                        type="button"
                        aria-label="Kurangi petugas"
                        onClick={() =>
                          setPackageOptions((prev) => ({
                            ...prev,
                            extraPetugas: Math.max(
                              0,
                              (Number(prev.extraPetugas) || 0) - 1,
                            ),
                          }))
                        }
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          cursor: 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        −
                      </button>
                      <span
                        style={{
                          minWidth: '24px',
                          textAlign: 'center',
                          fontSize: '0.84rem',
                          fontWeight: 700,
                        }}
                      >
                        {livePricing.normalizedOptions.extraPetugas}
                      </span>
                      <button
                        type="button"
                        aria-label="Tambah petugas"
                        onClick={() =>
                          setPackageOptions((prev) => ({
                            ...prev,
                            extraPetugas: Math.min(
                              20,
                              (Number(prev.extraPetugas) || 0) + 1,
                            ),
                          }))
                        }
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          cursor: 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Extra Hours Stepper (0..8) */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      opacity:
                        livePricing.entitlements.petugasCount > 0 ? 1 : 0.5,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.78rem', color: '#334155' }}>
                        Tambahan Jam Kerja per Petugas
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        +{formatRupiah(masterConfig.serviceRates.petugasExtraHour ?? PETUGAS_EXTRA_HOUR)} / jam / orang (total{' '}
                        {livePricing.entitlements.petugasCount} petugas)
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <button
                        type="button"
                        aria-label="Kurangi jam petugas"
                        disabled={livePricing.entitlements.petugasCount === 0}
                        onClick={() =>
                          setPackageOptions((prev) => ({
                            ...prev,
                            extraHoursPerPetugas: Math.max(
                              0,
                              (Number(prev.extraHoursPerPetugas) || 0) - 1,
                            ),
                          }))
                        }
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          cursor:
                            livePricing.entitlements.petugasCount === 0
                              ? 'not-allowed'
                              : 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        −
                      </button>
                      <span
                        style={{
                          minWidth: '24px',
                          textAlign: 'center',
                          fontSize: '0.84rem',
                          fontWeight: 700,
                        }}
                      >
                        {livePricing.normalizedOptions.extraHoursPerPetugas}
                      </span>
                      <button
                        type="button"
                        aria-label="Tambah jam petugas"
                        disabled={livePricing.entitlements.petugasCount === 0}
                        onClick={() =>
                          setPackageOptions((prev) => ({
                            ...prev,
                            extraHoursPerPetugas: Math.min(
                              8,
                              (Number(prev.extraHoursPerPetugas) || 0) + 1,
                            ),
                          }))
                        }
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          cursor:
                            livePricing.entitlements.petugasCount === 0
                              ? 'not-allowed'
                              : 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Toggles: Akrilik QRIS, Gladi H-1, Supervisor */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: '8px',
                      paddingTop: '4px',
                    }}
                  >
                    {/* Stand Akrilik QRIS */}
                    {(() => {
                      const included =
                        isPresetPackageCode(selectedPackageCode) &&
                        WEDDING_PACKAGE_CATALOG[selectedPackageCode]
                          .includesAkrilik;
                      return (
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            fontSize: '0.76rem',
                            cursor: included ? 'default' : 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={livePricing.entitlements.akrilikQris}
                            disabled={included}
                            onChange={(e) =>
                              setPackageOptions((prev) => ({
                                ...prev,
                                akrilik: e.target.checked,
                              }))
                            }
                          />
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              Stand Akrilik QRIS
                            </div>
                            <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                              {included
                                ? 'Sudah termasuk'
                                : `+${formatRupiah(masterConfig.serviceRates.akrilik ?? AKRILIK_QRIS)}`}
                            </div>
                          </div>
                        </label>
                      );
                    })()}

                    {/* Gladi H-1 */}
                    {(() => {
                      const included =
                        isPresetPackageCode(selectedPackageCode) &&
                        WEDDING_PACKAGE_CATALOG[selectedPackageCode]
                          .includesGladi;
                      return (
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            fontSize: '0.76rem',
                            cursor: included ? 'default' : 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={livePricing.entitlements.gladiH1}
                            disabled={included}
                            onChange={(e) =>
                              setPackageOptions((prev) => ({
                                ...prev,
                                gladi: e.target.checked,
                              }))
                            }
                          />
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              Sesi Gladi Bersih H-1
                            </div>
                            <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                              {included
                                ? 'Sudah termasuk'
                                : `+${formatRupiah(masterConfig.serviceRates.gladi ?? GLADI_H1)}`}
                            </div>
                          </div>
                        </label>
                      );
                    })()}

                    {/* Supervisor */}
                    {(() => {
                      const included =
                        isPresetPackageCode(selectedPackageCode) &&
                        WEDDING_PACKAGE_CATALOG[selectedPackageCode]
                          .includedSupervisor === 1;
                      return (
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            fontSize: '0.76rem',
                            cursor: included ? 'default' : 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={
                              livePricing.entitlements.supervisorCount === 1
                            }
                            disabled={included}
                            onChange={(e) =>
                              setPackageOptions((prev) => ({
                                ...prev,
                                supervisor: e.target.checked ? 1 : 0,
                              }))
                            }
                          />
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              Supervisor Lapangan
                            </div>
                            <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                              {included
                                ? 'Sudah termasuk'
                                : `+${formatRupiah(masterConfig.serviceRates.supervisor ?? SUPERVISOR)}`}
                            </div>
                          </div>
                        </label>
                      );
                    })()}
                  </div>
                </div>

                {/* Live Total Bar & Continue to Step 2 Button */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.73rem', color: '#166534' }}>
                      Total Estimasi ({getPackageDisplayLabel(selectedPackageCode)}
                      )
                    </div>
                    <div
                      data-testid="order-modal-live-total"
                      style={{
                        fontSize: '1.15rem',
                        fontWeight: 800,
                        color: '#14532d',
                      }}
                    >
                      {formatRupiah(livePricing.total)}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-order-step-next"
                    className="irv-studio-drawer__footer-cta"
                    style={{ width: 'auto', padding: '10px 18px' }}
                    onClick={() => setOrderModalStep(2)}
                  >
                    Lanjut ke Data Pemesan →
                  </button>
                </div>
              </div>
            ) : (
              <div
                data-testid="order-modal-step-2"
                style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <button
                    type="button"
                    data-testid="btn-order-step-back"
                    onClick={() => setOrderModalStep(1)}
                    style={{
                      background: 'transparent',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      padding: '5px 10px',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: '#334155',
                      cursor: 'pointer',
                    }}
                  >
                    ← Ubah Paket
                  </button>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    {uploadedPhotoCount} foto simulasi terlampir
                  </span>
                </div>

                {/* Summary of Client's Customized Data + Package Line Items */}
                <div className="irv-studio-summary-box">
                  <div className="irv-studio-summary-item">
                    <span>Template &amp; Mempelai</span>
                    <strong>
                      {templateDisplayName} •{' '}
                      {state.partnerOneName || 'Mempelai 1'} &amp;{' '}
                      {state.partnerTwoName || 'Mempelai 2'}
                    </strong>
                  </div>
                  <div className="irv-studio-summary-item">
                    <span>Paket Dipilih</span>
                    <strong>
                      {getPackageDisplayLabel(selectedPackageCode)} (hingga{' '}
                      {livePricing.entitlements.maxGuests} undangan — 1 undangan
                      bisa untuk keluarga)
                    </strong>
                  </div>
                  {livePricing.lineItems.map((item) => (
                    <div
                      key={item.code}
                      className="irv-studio-summary-item"
                      style={{ fontSize: '0.78rem' }}
                    >
                      <span>{item.label}</span>
                      <strong>{formatRupiah(item.amount)}</strong>
                    </div>
                  ))}
                  <div
                    className="irv-studio-summary-item"
                    style={{
                      borderTop: '1px dashed #cbd5e1',
                      paddingTop: '6px',
                      marginTop: '2px',
                    }}
                  >
                    <span>Total Estimasi</span>
                    <strong style={{ color: '#0f766e', fontSize: '0.95rem' }}>
                      {formatRupiah(livePricing.total)}{' '}
                      <small style={{ fontWeight: 400, color: '#64748b' }}>
                        (estimasi, final dikonfirmasi admin)
                      </small>
                    </strong>
                  </div>
                </div>

                {!submittedResult ? (
                  <form
                    onSubmit={handleSubmitOrderToAdmin}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    {submitError && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          background: '#fef2f2',
                          border: '1px solid #fecaca',
                          color: '#b91c1c',
                          fontSize: '0.8rem',
                        }}
                      >
                        {submitError}
                      </div>
                    )}

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">
                        <span>Nama Lengkap Pemesan *</span>
                      </label>
                      <input
                        type="text"
                        required
                        className="irv-studio-input"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="Masukkan nama Anda"
                      />
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">
                        <span>Nomor WhatsApp Aktif *</span>
                      </label>
                      <input
                        type="tel"
                        required
                        className="irv-studio-input"
                        value={clientWhatsapp}
                        onChange={(e) => setClientWhatsapp(e.target.value)}
                        placeholder="Contoh: 081234567890"
                      />
                    </div>

                    <div className="irv-studio-field">
                      <label className="irv-studio-label">
                        <span>Catatan Tambahan untuk Admin (Opsional)</span>
                      </label>
                      <textarea
                        className="irv-studio-textarea"
                        rows={2}
                        value={clientNotes}
                        onChange={(e) => setClientNotes(e.target.value)}
                        placeholder="Contoh: Mohon gunakan lagu instrumental Jawa / request warna amplop..."
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="irv-studio-drawer__footer-cta"
                      style={{ marginTop: '4px' }}
                    >
                      {submitting
                        ? 'Menyimpan ke Dashboard Admin...'
                        : 'Simpan Draf & Lanjut ke WhatsApp Admin'}
                    </button>
                  </form>
                ) : submittedResult.savedToServer ? (
                  <div className="irv-studio-success-box">
                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                      Draf Undangan Anda Berhasil Disiapkan!
                    </div>
                    <div style={{ fontSize: '0.82rem', lineHeight: 1.5 }}>
                      Kode Draf Dashboard Super Admin:{' '}
                      <strong
                        style={{
                          background: '#ffffff',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          border: '1px solid #6ee7b7',
                        }}
                      >
                        #{submittedResult.referenceCode}
                      </strong>
                      <br />
                      Data pernikahan, paket, &amp; foto Anda telah tersimpan
                      otomatis di Dashboard Super Admin IRVITE dengan status
                      DRAFT ({submittedResult.savedPhotosCount} dari{' '}
                      {submittedResult.submittedPhotosCount} foto tersimpan).
                    </div>

                    {submittedResult.droppedPhotosCount > 0 && (
                      <div
                        data-testid="draft-dropped-photos-warning"
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          color: '#92400e',
                          fontSize: '0.78rem',
                          lineHeight: 1.45,
                        }}
                      >
                        {submittedResult.droppedPhotosCount} dari{' '}
                        {submittedResult.submittedPhotosCount} foto tidak
                        berhasil disimpan di server (tersimpan:{' '}
                        {submittedResult.savedPhotosCount} foto). Mohon kirimkan
                        foto tersebut secara manual melalui chat WhatsApp Admin.
                      </div>
                    )}

                    <a
                      href={submittedResult.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="irv-studio-drawer__footer-cta"
                      style={{
                        textAlign: 'center',
                        textDecoration: 'none',
                        display: 'block',
                      }}
                    >
                      Buka Chat WhatsApp Admin Sekarang →
                    </a>
                    <Link
                      href="/undangan-saya"
                      style={{ textAlign: 'center', fontWeight: 600, fontSize: '0.86rem', color: '#19382C' }}
                    >
                      Lihat di Undangan Saya
                    </Link>
                  </div>
                ) : (
                  <div
                    data-testid="draft-save-failed-box"
                    style={{
                      padding: '14px',
                      borderRadius: '10px',
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      color: '#991b1b',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                      Draf belum tersimpan di server
                    </div>
                    <div style={{ fontSize: '0.82rem', lineHeight: 1.5 }}>
                      Kami tidak dapat menyimpan draf Anda ke server saat ini.
                      Anda dapat mencoba menyimpan ulang atau tetap menghubungi
                      Admin via WhatsApp dengan rincian paket Anda (Kode
                      referensi sementara:{' '}
                      <strong>#{submittedResult.referenceCode}</strong>).
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setSubmittedResult(null)}
                        style={{
                          padding: '8px 14px',
                          borderRadius: '8px',
                          border: '1px solid #dc2626',
                          background: '#ffffff',
                          color: '#b91c1c',
                          fontWeight: 600,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                        }}
                      >
                        ↻ Coba Simpan Ulang
                      </button>
                      <a
                        href={submittedResult.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="irv-studio-drawer__footer-cta"
                        style={{
                          textAlign: 'center',
                          textDecoration: 'none',
                          display: 'inline-block',
                          width: 'auto',
                          padding: '8px 16px',
                        }}
                      >
                        Tetap Lanjut via WhatsApp →
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Interactive Photo Cropper & Framing Modal */}
      {activeCropper && (
        <ImageCropperModal
          isOpen={true}
          imageSrc={activeCropper.imageSrc}
          imageName={activeCropper.imageName}
          slotTitle={activeCropper.slotTitle}
          slotType={activeCropper.slot}
          onConfirm={handleCropperConfirm}
          onUseOriginal={handleCropperUseOriginal}
          onCancel={handleCropperCancel}
        />
      )}

      {draftNotice && (
        <div
          style={{
            position: 'fixed',
            // above the drawer, and clear of its bottom button
            bottom: '5.5rem',
            right: '1rem',
            maxWidth: 'calc(100vw - 2rem)',
            zIndex: 10010,
            background: '#19382C',
            color: '#FFFFFF',
            padding: '0.65rem 1rem',
            borderRadius: '10px',
            fontSize: '0.84rem',
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
          }}
          role="status"
        >
          {draftNotice}
        </div>
      )}

      <ClientAuthModal
        open={authModalOpen}
        reason={authModalReason}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingAuthAction(null);
        }}
        onAuthenticated={(client) => {
          setClientAccount(client);
          setAuthModalOpen(false);
          fillContactFromAccount(client, setClientName, setClientWhatsapp);
          const action = pendingAuthAction;
          setPendingAuthAction(null);
          if (action === 'order') {
            openOrderModal();
          } else if (action === 'save-draft') {
            void handleSaveClientDraft();
          }
        }}
      />
    </div>
  );
}

