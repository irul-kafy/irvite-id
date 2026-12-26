'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ALLOWED_SHOWCASE_DAYS,
  ALLOWED_SHOWCASE_EMBLEMS,
  BUILT_IN_THUMBNAIL_CHOICES,
  createDefaultHeroShowcaseConfig,
  EMBLEM_LABELS,
  generateClientSlideId,
  getFutureDemoDate,
  INDO_MONTHS,
  LUXURY_ACCENT_SWATCHES,
  normalizeHeroShowcaseConfig,
  normalizeHeroShowcasePhones,
  resolveAdminShowcaseImageUrl,
  resolveDisplayDate,
  SHOWCASE_PRESET_LIBRARY,
  type HeroShowcaseConfigData,
  type HeroShowcasePhonesConfig,
  type HeroShowcaseSlide,
  type ShowcaseDayName,
  type ShowcaseEmblemType,
} from '@/utils/hero-showcase';
import { TestimonialsReviewsTab } from './TestimonialsReviewsTab';
import './showcase.css';

interface ImportedTemplateItem {
  id: string;
  name: string;
  themeCode: string;
  previewImageUrl?: string | null;
  renderer?: string;
}

function ShowcaseEmblemIcon({
  type,
  color,
}: {
  type: ShowcaseEmblemType;
  color: string;
}) {
  if (type === 'none') return null;

  return (
    <svg
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      aria-hidden="true"
    >
      {type === 'stars' && (
        <path
          d="M12 2l2.4 6.6L21 11l-5.4 4.2L17.2 22 12 18.2 6.8 22l1.6-6.8L3 11l6.6-2.4L12 2z"
          fill={`${color}33`}
        />
      )}
      {type === 'gunungan' && (
        <>
          <path
            d="M12 2c0 0-8 7-8 14 0 3.3 2.7 6 6 6h4c3.3 0 6-2.7 6-6 0-7-8-14-8-14z"
            fill={`${color}33`}
          />
          <path d="M12 6v16M8 14h8" />
        </>
      )}
      {type === 'minang' && (
        <>
          <path
            d="M3 10l9-7 9 7v10a1 1 0 01-1 1H4a1 1 0 01-1-1V10z"
            fill={`${color}33`}
          />
          <path d="M12 3v18M7 10h10" />
        </>
      )}
      {type === 'nocturne' && (
        <>
          <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
          <path d="M12 7c2.8 0 5 2.2 5 5s-2.2 5-5 5" fill={`${color}33`} />
        </>
      )}
      {type === 'castle' && (
        <>
          <path
            d="M4 21V11l3-3 2 2V6l3-3 3 3v4l2-2 3 3v10H4z"
            fill={`${color}33`}
            strokeLinejoin="round"
          />
          <path d="M10 21v-5a2 2 0 014 0v5" />
        </>
      )}
      {type === 'crown' && (
        <path
          d="M3 18h18l-2-10-4.5 4L12 6 9.5 12 5 8 3 18z"
          fill={`${color}33`}
          strokeLinejoin="round"
        />
      )}
      {type === 'floral' && (
        <>
          <circle cx="12" cy="12" r="3" fill={`${color}44`} />
          <path d="M12 3c2 2.5 2 4.5 0 6-2-1.5-2-3.5 0-6zM12 21c2-2.5 2-4.5 0-6-2 1.5-2 3.5 0 6zM3 12c2.5-2 4.5-2 6 0-1.5 2-3.5 2-6 0zM21 12c-2.5-2-4.5-2-6 0 1.5 2 3.5 2 6 0z" />
        </>
      )}
    </svg>
  );
}

export default function ShowcaseLandingStudioPage() {
  const [userRole, setUserRole] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [studioTab, setStudioTab] = useState<'hero' | 'stories'>('hero');

  const [config, setConfig] = useState<HeroShowcaseConfigData>(() =>
    createDefaultHeroShowcaseConfig(),
  );
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [selectedSlideId, setSelectedSlideId] = useState<string>('aetheria');
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<'single' | 'autoplay'>('single');
  const [autoPlayIdx, setAutoPlayIdx] = useState(0);

  const [uploadingField, setUploadingField] = useState<'bg' | 'arch' | null>(null);
  const [importedTemplates, setImportedTemplates] = useState<ImportedTemplateItem[]>([]);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const archFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      fetch('/api/auth/me', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/api/showcase', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/api/templates?limit=50', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([authJson, showcaseJson, templatesJson]) => {
      if (!mounted) return;
      setUserRole(authJson?.user?.role || null);
      setAuthChecked(true);

      const normalized = showcaseJson
        ? normalizeHeroShowcaseConfig(showcaseJson)
        : createDefaultHeroShowcaseConfig();
      setConfig(normalized);
      setSavedSnapshot(JSON.stringify(normalized));
      if (normalized.slides.length > 0) {
        setSelectedSlideId(normalized.slides[0].id);
      }

      if (Array.isArray(templatesJson?.data)) {
        setImportedTemplates(
          templatesJson.data.filter(
            (t: ImportedTemplateItem) => t.renderer === 'GENERIC',
          ),
        );
      }

      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const isDirty = useMemo(() => {
    if (!savedSnapshot) return false;
    return JSON.stringify(config) !== savedSnapshot;
  }, [config, savedSnapshot]);

  const activeSlides = useMemo(
    () => config.slides.filter((s) => s.isActive),
    [config.slides],
  );

  const resolvedPhones = useMemo(
    () => normalizeHeroShowcasePhones(config.phones, config.slides),
    [config.phones, config.slides],
  );

  const phoneSlides = useMemo(() => {
    const byId = new Map(activeSlides.map((s) => [s.id, s]));
    return {
      front: resolvedPhones.front ? byId.get(resolvedPhones.front) || null : null,
      left: resolvedPhones.left ? byId.get(resolvedPhones.left) || null : null,
      right: resolvedPhones.right ? byId.get(resolvedPhones.right) || null : null,
    };
  }, [activeSlides, resolvedPhones]);

  const handleChangePhoneSlot = (
    slot: keyof Pick<HeroShowcasePhonesConfig, 'front' | 'left' | 'right'>,
    nextSlideId: string,
  ) => {
    setBanner(null);
    setConfig((prev) => {
      const current = normalizeHeroShowcasePhones(prev.phones, prev.slides);
      const updated: HeroShowcasePhonesConfig = { ...current };
      const slots: Array<'front' | 'left' | 'right'> = ['front', 'left', 'right'];
      const otherSlot = slots.find((s) => s !== slot && updated[s] === nextSlideId);
      if (otherSlot) {
        updated[otherSlot] = current[slot];
      }
      updated[slot] = nextSlideId;
      return {
        ...prev,
        phones: normalizeHeroShowcasePhones(updated, prev.slides),
      };
    });
  };

  const handleTogglePhonesRotate = (rotate: boolean) => {
    setConfig((prev) => ({
      ...prev,
      phones: {
        ...normalizeHeroShowcasePhones(prev.phones, prev.slides),
        rotate,
      },
    }));
  };

  const selectedSlide = useMemo(() => {
    return (
      config.slides.find((s) => s.id === selectedSlideId) ||
      config.slides[0] ||
      null
    );
  }, [config.slides, selectedSlideId]);

  useEffect(() => {
    if (previewMode !== 'autoplay' || activeSlides.length <= 1) return;
    const timer = setInterval(() => {
      setAutoPlayIdx((prev) => (prev + 1) % activeSlides.length);
    }, config.autoSlideMs || 3500);
    return () => clearInterval(timer);
  }, [previewMode, activeSlides.length, config.autoSlideMs]);

  const previewSlide = useMemo(() => {
    if (previewMode === 'autoplay' && activeSlides.length > 0) {
      return activeSlides[autoPlayIdx % activeSlides.length];
    }
    return selectedSlide;
  }, [previewMode, activeSlides, autoPlayIdx, selectedSlide]);

  const updateSelectedSlide = (patch: Partial<HeroShowcaseSlide>) => {
    if (!selectedSlide) return;
    setConfig((prev) => ({
      ...prev,
      slides: prev.slides.map((s) => {
        if (s.id !== selectedSlide.id) return s;
        const next: HeroShowcaseSlide = { ...s, ...patch };
        if (next.dateMode === 'auto') {
          next.dateStr = getFutureDemoDate(
            next.autoMonthIdx,
            next.autoDay,
            next.autoDayName,
          );
        }
        return next;
      }),
    }));
  };

  const handleToggleSlideActive = (slideId: string) => {
    const target = config.slides.find((s) => s.id === slideId);
    if (!target) return;
    if (target.isActive && activeSlides.length <= 1) {
      setBanner({
        type: 'error',
        message:
          'Minimal harus ada 1 slide yang Aktif agar mockup HP di Landing Page tidak kosong.',
      });
      return;
    }
    setBanner(null);
    setConfig((prev) => {
      const nextSlides = prev.slides.map((s) =>
        s.id === slideId ? { ...s, isActive: !s.isActive } : s,
      );
      return {
        ...prev,
        slides: nextSlides,
        phones: normalizeHeroShowcasePhones(prev.phones, nextSlides),
      };
    });
  };

  const handleMoveSlide = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= config.slides.length) return;
    setConfig((prev) => {
      const nextSlides = [...prev.slides];
      const [moved] = nextSlides.splice(index, 1);
      nextSlides.splice(targetIndex, 0, moved);
      return {
        ...prev,
        slides: nextSlides.map((s, idx) => ({ ...s, order: idx })),
      };
    });
  };

  const handleDeleteSlide = (slideId: string) => {
    if (config.slides.length <= 1) {
      setBanner({
        type: 'error',
        message: 'Tidak dapat menghapus satu-satunya slide yang tersisa.',
      });
      return;
    }
    const target = config.slides.find((s) => s.id === slideId);
    if (target?.isActive && activeSlides.length <= 1) {
      setBanner({
        type: 'error',
        message:
          'Aktifkan minimal 1 slide lain terlebih dahulu sebelum menghapus slide aktif terakhir.',
      });
      return;
    }

    setBanner(null);
    const remaining = config.slides
      .filter((s) => s.id !== slideId)
      .map((s, idx) => ({ ...s, order: idx }));

    setConfig((prev) => ({ ...prev, slides: remaining }));
    if (selectedSlideId === slideId && remaining[0]) {
      setSelectedSlideId(remaining[0].id);
    }
  };

  const handleDuplicateSlide = (slide: HeroShowcaseSlide) => {
    if (config.slides.length >= 20) {
      setBanner({
        type: 'error',
        message: 'Batas maksimal 20 slide telah tercapai.',
      });
      return;
    }
    const newSlide: HeroShowcaseSlide = {
      ...slide,
      id: generateClientSlideId(`${slide.id}-copy`),
      name: `${slide.name} (Salinan)`,
      order: config.slides.length,
    };
    setConfig((prev) => ({
      ...prev,
      slides: [...prev.slides, newSlide],
    }));
    setSelectedSlideId(newSlide.id);
  };

  const handleAddFromPreset = (buildFn: (order: number) => HeroShowcaseSlide) => {
    if (config.slides.length >= 20) {
      setBanner({
        type: 'error',
        message: 'Batas maksimal 20 slide telah tercapai.',
      });
      return;
    }
    const created = buildFn(config.slides.length);
    setConfig((prev) => ({
      ...prev,
      slides: [...prev.slides, created],
    }));
    setSelectedSlideId(created.id);
    setPresetMenuOpen(false);
    setBanner(null);
  };

  const handleAddFromImportedTemplate = (tpl: ImportedTemplateItem) => {
    handleAddFromPreset((order) => ({
      id: generateClientSlideId(`pkg-${tpl.id.slice(0, 8)}`),
      isActive: true,
      order,
      themeCode: tpl.themeCode || 'CUSTOM',
      name: tpl.name,
      badge: 'Custom Package',
      eyebrow: 'THE WEDDING CELEBRATION',
      coupleNames: 'Romeo & Juliet',
      dateMode: 'auto',
      autoMonthIdx: 6,
      autoDay: 20,
      autoDayName: 'SABTU',
      dateStr: getFutureDemoDate(6, 20, 'SABTU'),
      locationStr: 'Jakarta, Indonesia',
      guestLabel: 'Kepada Yth.',
      guestTitle: 'Bapak / Ibu / Saudara/i',
      guestName: 'Tamu Undangan',
      ctaLabel: 'Buka Undangan',
      demoUrl: `/templates/custom/${tpl.id}`,
      bgImage:
        tpl.previewImageUrl && tpl.previewImageUrl.startsWith('/')
          ? tpl.previewImageUrl
          : '/templates/sekar-kedaton/thumbnail.webp',
      musicTitle: 'Wedding Instrumental',
      accentColor: '#d8b87e',
      emblemType: 'stars',
    }));
  };

  const handleUploadImage = async (
    file: File | undefined,
    targetField: 'bg' | 'arch',
  ) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setBanner({
        type: 'error',
        message: 'Ukuran gambar maksimal 2 MB. Kompres ke WebP/JPG terlebih dahulu.',
      });
      return;
    }

    try {
      setUploadingField(targetField);
      setBanner(null);
      const fd = new FormData();
      fd.append('file', file, file.name);

      const res = await fetch('/api/showcase/assets', {
        method: 'POST',
        body: fd,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(data?.message || 'Gagal mengunggah gambar');
      }

      if (targetField === 'bg') {
        updateSelectedSlide({ bgImage: data.url });
      } else {
        updateSelectedSlide({ hasArchPhoto: data.url });
      }

      setBanner({
        type: 'success',
        message:
          'Gambar berhasil diunggah! Jangan lupa klik "Simpan & Tayangkan" untuk menerbitkan perubahan.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal mengunggah gambar',
      });
    } finally {
      setUploadingField(null);
      if (bgFileInputRef.current) bgFileInputRef.current.value = '';
      if (archFileInputRef.current) archFileInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setBanner(null);

      const res = await fetch('/api/showcase', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(', ')
          : data?.message || 'Gagal menyimpan pengaturan Showcase';
        throw new Error(msg);
      }

      const normalized = normalizeHeroShowcaseConfig(data);
      setConfig(normalized);
      setSavedSnapshot(JSON.stringify(normalized));
      setBanner({
        type: 'success',
        message: `Showcase Landing Page berhasil disimpan (Versi v${normalized.version}) dan langsung aktif untuk halaman /undangan.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat menyimpan Showcase',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    try {
      setResetting(true);
      setBanner(null);
      const res = await fetch('/api/showcase/reset', {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || 'Gagal mereset Showcase');
      }
      const normalized = normalizeHeroShowcaseConfig(data);
      setConfig(normalized);
      setSavedSnapshot(JSON.stringify(normalized));
      if (normalized.slides[0]) {
        setSelectedSlideId(normalized.slides[0].id);
      }
      setConfirmReset(false);
      setBanner({
        type: 'success',
        message:
          'Showcase berhasil dikembalikan ke 4 template standar awal (Aetheria, Sekar Kedaton, Ranah Cinta, Opaline Nocturne).',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal mereset Showcase',
      });
    } finally {
      setResetting(false);
    }
  };

  if (loading || !authChecked) {
    return (
      <div className="showcase-studio">
        <div className="sc-card" style={{ textAlign: 'center', padding: '3rem' }}>
          Memuat Studio Showcase Landing Page…
        </div>
      </div>
    );
  }

  if (userRole !== 'SUPER_ADMIN') {
    return (
      <div className="showcase-studio">
        <div className="sc-card" style={{ maxWidth: 520, margin: '2rem auto', textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>Akses Khusus Super Admin</h2>
          <p className="sc-hint" style={{ fontSize: '0.9rem', marginBottom: '1.25rem' }}>
            Halaman pengelolaan Showcase Mockup HP Landing Page hanya dapat diakses oleh akun dengan peran <strong>SUPER_ADMIN</strong>.
          </p>
          <Link href="/dashboard" className="sc-btn sc-btn--primary">
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="showcase-studio">
      {/* Header */}
      <header className="showcase-header">
        <div>
          <h1 className="showcase-header__title">
            Showcase Mockup HP Landing Page
          </h1>
          <p className="showcase-header__sub">
            Atur daftar template, urutan slide, foto mempelai, teks undangan, dan warna aksen yang tampil pada mockup HP interaktif di halaman <code>/undangan</code>.
          </p>
          <div className="showcase-meta-pills">
            <span className="showcase-pill showcase-pill--active">
              ● {activeSlides.length} Aktif dari {config.slides.length} Slide
            </span>
            <span className="showcase-pill">Versi v{config.version}</span>
            <span className="showcase-pill">
              Auto-Slide {(config.autoSlideMs / 1000).toFixed(1)} dtk
            </span>
            {isDirty && (
              <span className="showcase-pill showcase-pill--dirty">
                Ada perubahan belum disimpan
              </span>
            )}
          </div>
        </div>

        {studioTab === 'hero' && (
          <div className="showcase-header__actions">
            {!confirmReset ? (
              <button
                type="button"
                className="sc-btn sc-btn--secondary"
                onClick={() => setConfirmReset(true)}
                disabled={saving || resetting}
              >
                Reset ke Default
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="sc-btn sc-btn--danger"
                  onClick={handleConfirmReset}
                  disabled={resetting}
                >
                  {resetting ? 'Mereset…' : 'Ya, Kembalikan 4 Default'}
                </button>
                <button
                  type="button"
                  className="sc-btn sc-btn--secondary"
                  onClick={() => setConfirmReset(false)}
                  disabled={resetting}
                >
                  Batal
                </button>
              </>
            )}

            <button
              type="button"
              id="save-showcase-btn"
              className="sc-btn sc-btn--primary"
              onClick={handleSave}
              disabled={saving || resetting}
            >
              {saving ? 'Menyimpan…' : 'Simpan & Tayangkan'}
            </button>
          </div>
        )}
      </header>

      {/* Studio Mode Tabs */}
      <div
        role="tablist"
        aria-label="Bagian Showcase Landing Page"
        style={{
          display: 'flex',
          gap: '0.5rem',
          borderBottom: '1px solid var(--admin-border)',
          paddingBottom: '0.75rem',
          marginBottom: '1.25rem',
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === 'hero'}
          id="tab-showcase-hero"
          className={`sc-btn ${studioTab === 'hero' ? 'sc-btn--primary' : 'sc-btn--secondary'}`}
          onClick={() => setStudioTab('hero')}
        >
          Mockup HP Hero ({activeSlides.length} Aktif)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === 'stories'}
          id="tab-showcase-stories"
          className={`sc-btn ${studioTab === 'stories' ? 'sc-btn--primary' : 'sc-btn--secondary'}`}
          onClick={() => setStudioTab('stories')}
        >
          Testimoni &amp; Ulasan Klien
        </button>
      </div>

      {studioTab === 'stories' ? (
        <TestimonialsReviewsTab />
      ) : (
        <>
          {banner && (
            <div
              role="status"
              className={`showcase-banner showcase-banner--${banner.type}`}
            >
              <span>{banner.message}</span>
              <button
                type="button"
                className="sc-icon-btn"
                onClick={() => setBanner(null)}
              >
                Tutup
              </button>
            </div>
          )}

          {/* 3-Phone Hero Configuration & Preview */}
          <section className="sc-card sc-phones-section" aria-label="Pengaturan 3 HP Beranda">
            <div className="sc-phones-grid">
              <div>
                <h2 className="sc-card__title" style={{ marginBottom: '0.75rem' }}>
                  Layar tiap HP
                </h2>
                <p className="sc-hint" style={{ marginTop: 0, marginBottom: '1rem' }}>
                  Atur tiga layar HP di bagian atas beranda. Satu slide hanya dipakai satu HP; memilih slide yang sama otomatis menukar posisinya.
                </p>

                {(
                  [
                    ['front', 'HP depan'],
                    ['left', 'HP kiri belakang'],
                    ['right', 'HP kanan belakang'],
                  ] as const
                ).map(([slotKey, slotLabel]) => {
                  const chosenId = resolvedPhones[slotKey];
                  const chosenSlide = phoneSlides[slotKey];
                  return (
                    <label key={slotKey} className="sc-phone-slot-row">
                      <div className="sc-phone-slot-thumb">
                        {chosenSlide ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={resolveAdminShowcaseImageUrl(chosenSlide.bgImage)}
                            alt={chosenSlide.name}
                          />
                        ) : (
                          <span>—</span>
                        )}
                      </div>
                      <span className="sc-phone-slot-body">
                        <span className="sc-label" style={{ margin: 0 }}>
                          {slotLabel}
                        </span>
                        <select
                          className="sc-select"
                          value={chosenId}
                          disabled={activeSlides.length < (slotKey === 'front' ? 1 : slotKey === 'left' ? 2 : 3)}
                          onChange={(e) => handleChangePhoneSlot(slotKey, e.target.value)}
                        >
                          {!chosenId && <option value="">Disembunyikan (slide aktif &lt; 3)</option>}
                          {activeSlides.map((slide) => (
                            <option key={slide.id} value={slide.id}>
                              {slide.name} — {slide.coupleNames}
                            </option>
                          ))}
                        </select>
                      </span>
                    </label>
                  );
                })}

                <div className="sc-phone-toggle-row">
                  <span>
                    <strong>Bergantian otomatis</strong>
                    <small className="sc-hint" style={{ display: 'block' }}>
                      HP di belakang maju ke depan secara bergiliran
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    checked={resolvedPhones.rotate}
                    onChange={(e) => handleTogglePhonesRotate(e.target.checked)}
                    aria-label="Bergantian otomatis"
                  />
                </div>

                <div className="sc-phone-toggle-row">
                  <span>
                    <strong>Lama tiap layar</strong>
                    <small className="sc-hint" style={{ display: 'block' }}>
                      {(config.autoSlideMs / 1000).toFixed(1)} detik
                    </small>
                  </span>
                  <input
                    type="range"
                    min={2000}
                    max={15000}
                    step={500}
                    disabled={!resolvedPhones.rotate}
                    value={config.autoSlideMs}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        autoSlideMs: Number(e.target.value),
                      }))
                    }
                    aria-label="Lama tiap layar"
                    style={{ width: '48%' }}
                  />
                </div>
              </div>

              <div>
                <h2 className="sc-card__title" style={{ marginBottom: '0.75rem' }}>
                  Pratinjau 3 HP
                </h2>
                <div className="sc-trio-preview">
                  {(['left', 'front', 'right'] as const).map((pos) => {
                    const s = phoneSlides[pos];
                    if (!s) return null;
                    return (
                      <div
                        key={pos}
                        className={`sc-trio-phone sc-trio-phone--${pos}`}
                        style={{
                          backgroundImage: `linear-gradient(180deg, rgba(12, 18, 15, 0.35) 0%, rgba(12, 18, 15, 0.85) 100%), url("${resolveAdminShowcaseImageUrl(s.bgImage)}")`,
                        }}
                      >
                        <span className="sc-trio-pos-badge">
                          {pos === 'front' ? 'Depan' : pos === 'left' ? 'Kiri' : 'Kanan'}
                        </span>
                        <p className="sc-trio-names">{s.coupleNames}</p>
                        <small className="sc-trio-sub">{s.name}</small>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <div className="showcase-grid">
            {/* Left Column: Slide List + Global Settings */}
            <div>
              <div className="sc-card">
                <div className="sc-card__header">
                  <h2 className="sc-card__title">Daftar Slide ({config.slides.length})</h2>
                  <button
                    type="button"
                    className="sc-btn sc-btn--primary sc-btn--sm"
                    onClick={() => setPresetMenuOpen((v) => !v)}
                  >
                    {presetMenuOpen ? 'Tutup Pilihan' : '+ Tambah Slide'}
                  </button>
                </div>

                {presetMenuOpen && (
                  <div className="sc-preset-drawer">
                    <div className="sc-label">Pilih Preset atau Buat Custom:</div>
                    <div className="sc-preset-grid">
                      {SHOWCASE_PRESET_LIBRARY.map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          className="sc-preset-option"
                          onClick={() => handleAddFromPreset(preset.buildSlide)}
                        >
                          <strong style={{ fontSize: '0.82rem' }}>{preset.label}</strong>
                          <span className="sc-hint">{preset.subtitle}</span>
                        </button>
                      ))}

                      {importedTemplates.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          className="sc-preset-option"
                          onClick={() => handleAddFromImportedTemplate(tpl)}
                        >
                          <strong style={{ fontSize: '0.82rem' }}>
                            {tpl.name}
                          </strong>
                          <span className="sc-hint">
                            Paket Template Impor ({tpl.themeCode})
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="sc-slide-list">
                  {config.slides.map((slide, idx) => {
                    const isSelected = selectedSlide?.id === slide.id;
                    const thumbUrl = resolveAdminShowcaseImageUrl(slide.bgImage);
                    return (
                      <div
                        key={slide.id}
                        className={`sc-slide-item ${isSelected ? 'is-selected' : ''} ${!slide.isActive ? 'is-inactive' : ''}`}
                        onClick={() => {
                          setSelectedSlideId(slide.id);
                          setPreviewMode('single');
                        }}
                      >
                        <div className="sc-slide-item__top">
                          <div
                            className="sc-slide-thumb"
                            style={{
                              backgroundImage: thumbUrl ? `url("${thumbUrl}")` : undefined,
                            }}
                          />
                          <div className="sc-slide-info">
                            <div className="sc-slide-name">
                              #{idx + 1} · {slide.name}
                            </div>
                            <div className="sc-slide-couple">{slide.coupleNames}</div>
                          </div>
                          <span
                            className={`sc-slide-badge ${slide.isActive ? 'on' : 'off'}`}
                          >
                            {slide.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>

                        <div
                          className="sc-slide-controls"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div style={{ display: 'flex', gap: '0.28rem' }}>
                            <button
                              type="button"
                              className="sc-icon-btn"
                              title="Geser ke atas"
                              disabled={idx === 0}
                              onClick={() => handleMoveSlide(idx, -1)}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="sc-icon-btn"
                              title="Geser ke bawah"
                              disabled={idx === config.slides.length - 1}
                              onClick={() => handleMoveSlide(idx, 1)}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              className="sc-icon-btn"
                              title="Duplikat slide"
                              onClick={() => handleDuplicateSlide(slide)}
                            >
                              Duplikat
                            </button>
                          </div>

                          <div style={{ display: 'flex', gap: '0.28rem' }}>
                            <button
                              type="button"
                              className="sc-icon-btn"
                              onClick={() => handleToggleSlideActive(slide.id)}
                            >
                              {slide.isActive ? 'Matikan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              className="sc-icon-btn sc-icon-btn--danger"
                              title="Hapus slide"
                              disabled={config.slides.length <= 1}
                              onClick={() => handleDeleteSlide(slide.id)}
                            >
                              Hapus
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="sc-card">
                <h2 className="sc-card__title" style={{ marginBottom: '0.75rem' }}>
                  Pengaturan Rotasi Slider
                </h2>

                <div className="sc-field">
                  <label className="sc-label" htmlFor="auto-slide-range">
                    Durasi Pergantian Otomatis: {(config.autoSlideMs / 1000).toFixed(1)} detik
                  </label>
                  <input
                    id="auto-slide-range"
                    type="range"
                    min={2000}
                    max={12000}
                    step={500}
                    value={config.autoSlideMs}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        autoSlideMs: Number(e.target.value),
                      }))
                    }
                  />
                  <span className="sc-hint">
                    Rekomendasi ideal: 3.5 – 5.0 detik per slide.
                  </span>
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    marginTop: '0.5rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={config.showIndicators}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        showIndicators: e.target.checked,
                      }))
                    }
                  />
                  <span>Tampilkan indikator titik navigasi di bawah tombol</span>
                </label>
              </div>
            </div>

            {/* Middle Column: Active Slide Editor */}
            <div className="sc-card">
              {selectedSlide ? (
                <>
                  <div className="sc-card__header">
                    <div>
                      <h2 className="sc-card__title">
                        Edit Slide: {selectedSlide.name}
                      </h2>
                      <span className="sc-hint">
                        ID: <code>{selectedSlide.id}</code>
                      </span>
                    </div>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        fontSize: '0.83rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedSlide.isActive}
                        onChange={() => handleToggleSlideActive(selectedSlide.id)}
                      />
                      <span>Tampilkan di Landing Page</span>
                    </label>
                  </div>

                  <div className="sc-section-label">1. Identitas Tema &amp; Tautan Demo</div>
                  <div className="sc-form-row">
                    <div className="sc-field">
                      <label className="sc-label">Nama Template / Judul Slide</label>
                      <input
                        type="text"
                        className="sc-input"
                        maxLength={80}
                        value={selectedSlide.name}
                        onChange={(e) => updateSelectedSlide({ name: e.target.value })}
                        placeholder="Contoh: Sekar Kedaton"
                      />
                    </div>
                    <div className="sc-field">
                      <label className="sc-label">Label / Badge Marketing</label>
                      <input
                        type="text"
                        className="sc-input"
                        maxLength={60}
                        value={selectedSlide.badge}
                        onChange={(e) => updateSelectedSlide({ badge: e.target.value })}
                        placeholder="Contoh: Best Seller / Adat Jawa"
                      />
                    </div>
                  </div>

                  <div className="sc-form-row">
                    <div className="sc-field">
                      <label className="sc-label">Link Tujuan Tombol (Demo / Undangan)</label>
                      <input
                        type="text"
                        className="sc-input"
                        value={selectedSlide.demoUrl}
                        onChange={(e) =>
                          updateSelectedSlide({ demoUrl: e.target.value })
                        }
                        placeholder="/templates/sekar-kedaton/demo"
                      />
                      <span className="sc-hint">
                        Awali dengan <code>/</code> (relatif) atau <code>https://</code>
                      </span>
                    </div>
                    <div className="sc-field">
                      <label className="sc-label">Pilih Cepat Link Demo Bawaan</label>
                      <select
                        className="sc-select"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            updateSelectedSlide({ demoUrl: e.target.value });
                          }
                        }}
                      >
                        <option value="">— Pilih rute demo cepat —</option>
                        <option value="/templates/aetheria/demo">
                          Aetheria (/templates/aetheria/demo)
                        </option>
                        <option value="/templates/sekar-kedaton/demo">
                          Sekar Kedaton (/templates/sekar-kedaton/demo)
                        </option>
                        <option value="/templates/ranah-cinta/demo">
                          Ranah Cinta (/templates/ranah-cinta/demo)
                        </option>
                        <option value="/templates/opaline-nocturne/demo">
                          Opaline Nocturne (/templates/opaline-nocturne/demo)
                        </option>
                        <option value="/templates/royal-velvet/demo">
                          Royal Velvet (/templates/royal-velvet/demo)
                        </option>
                        <option value="/templates/swarga-dewata/demo">
                          Swarga Dewata (/templates/swarga-dewata/demo)
                        </option>
                        <option value="/templates">Halaman Semua Katalog (/templates)</option>
                      </select>
                    </div>
                  </div>

                  <div className="sc-section-label">2. Konten Layar Undangan</div>
                  <div className="sc-form-row">
                    <div className="sc-field">
                      <label className="sc-label">Teks Eyebrow Atas</label>
                      <input
                        type="text"
                        className="sc-input"
                        maxLength={100}
                        value={selectedSlide.eyebrow}
                        onChange={(e) =>
                          updateSelectedSlide({ eyebrow: e.target.value })
                        }
                        placeholder="UNDANGAN PERNIKAHAN ADAT JAWA"
                      />
                    </div>
                    <div className="sc-field">
                      <label className="sc-label">Nama Pasangan Mempelai</label>
                      <input
                        type="text"
                        className="sc-input"
                        maxLength={80}
                        value={selectedSlide.coupleNames}
                        onChange={(e) =>
                          updateSelectedSlide({ coupleNames: e.target.value })
                        }
                        placeholder="Laras & Bagas"
                      />
                    </div>
                  </div>

                  <div className="sc-form-row">
                    <div className="sc-field">
                      <label className="sc-label">Mode Tanggal Acara</label>
                      <select
                        className="sc-select"
                        value={selectedSlide.dateMode}
                        onChange={(e) =>
                          updateSelectedSlide({
                            dateMode: e.target.value === 'custom' ? 'custom' : 'auto',
                          })
                        }
                      >
                        <option value="auto">
                          Otomatis Bergulir (Tidak Pernah Kedaluwarsa)
                        </option>
                        <option value="custom">Teks Tanggal Bebas (Custom)</option>
                      </select>
                    </div>

                    {selectedSlide.dateMode === 'custom' ? (
                      <div className="sc-field">
                        <label className="sc-label">Teks Tanggal Custom</label>
                        <input
                          type="text"
                          className="sc-input"
                          maxLength={80}
                          value={selectedSlide.dateStr}
                          onChange={(e) =>
                            updateSelectedSlide({ dateStr: e.target.value })
                          }
                          placeholder="SABTU · 20 JUNI 2027"
                        />
                      </div>
                    ) : (
                      <div className="sc-field">
                        <label className="sc-label">Hari, Tanggal &amp; Bulan Demo</label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.7fr 1.2fr', gap: '0.4rem' }}>
                          <select
                            className="sc-select"
                            value={selectedSlide.autoDayName}
                            onChange={(e) =>
                              updateSelectedSlide({
                                autoDayName: e.target.value as ShowcaseDayName,
                              })
                            }
                          >
                            {ALLOWED_SHOWCASE_DAYS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            className="sc-input"
                            min={1}
                            max={31}
                            value={selectedSlide.autoDay}
                            onChange={(e) =>
                              updateSelectedSlide({
                                autoDay: Math.max(1, Math.min(31, Number(e.target.value) || 1)),
                              })
                            }
                          />
                          <select
                            className="sc-select"
                            value={selectedSlide.autoMonthIdx}
                            onChange={(e) =>
                              updateSelectedSlide({
                                autoMonthIdx: Number(e.target.value),
                              })
                            }
                          >
                            {INDO_MONTHS.map((m, i) => (
                              <option key={m} value={i}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="sc-form-row">
                    <div className="sc-field">
                      <label className="sc-label">Lokasi / Venue Acara</label>
                      <input
                        type="text"
                        className="sc-input"
                        maxLength={120}
                        value={selectedSlide.locationStr}
                        onChange={(e) =>
                          updateSelectedSlide({ locationStr: e.target.value })
                        }
                        placeholder="Pendopo Agung Royal Ambarrukmo"
                      />
                    </div>
                    <div className="sc-field">
                      <label className="sc-label">Judul Musik (Tooltip Piringan)</label>
                      <input
                        type="text"
                        className="sc-input"
                        maxLength={80}
                        value={selectedSlide.musicTitle}
                        onChange={(e) =>
                          updateSelectedSlide({ musicTitle: e.target.value })
                        }
                        placeholder="Gending Sekar Senja"
                      />
                    </div>
                  </div>

                  <div className="sc-form-row">
                    <div className="sc-field">
                      <label className="sc-label">Nama Tamu pada Kartu Undangan</label>
                      <input
                        type="text"
                        className="sc-input"
                        maxLength={60}
                        value={selectedSlide.guestName}
                        onChange={(e) =>
                          updateSelectedSlide({ guestName: e.target.value })
                        }
                        placeholder="Tamu Undangan"
                      />
                    </div>
                    <div className="sc-field">
                      <label className="sc-label">Teks Tombol CTA</label>
                      <input
                        type="text"
                        className="sc-input"
                        maxLength={40}
                        value={selectedSlide.ctaLabel}
                        onChange={(e) =>
                          updateSelectedSlide({ ctaLabel: e.target.value })
                        }
                        placeholder="Buka Undangan"
                      />
                    </div>
                  </div>

                  <div className="sc-section-label">3. Visual, Ornamen &amp; Foto</div>
                  <div className="sc-form-row">
                    <div className="sc-field">
                      <label className="sc-label">Ornamen / Emblem Atas</label>
                      <select
                        className="sc-select"
                        value={selectedSlide.emblemType}
                        onChange={(e) =>
                          updateSelectedSlide({
                            emblemType: e.target.value as ShowcaseEmblemType,
                          })
                        }
                      >
                        {ALLOWED_SHOWCASE_EMBLEMS.map((emb) => (
                          <option key={emb} value={emb}>
                            {EMBLEM_LABELS[emb]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sc-field">
                      <label className="sc-label">Warna Aksen (Hex)</label>
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <input
                          type="color"
                          value={
                            /^#[0-9a-fA-F]{6}$/.test(selectedSlide.accentColor)
                              ? selectedSlide.accentColor
                              : '#d8b87e'
                          }
                          onChange={(e) =>
                            updateSelectedSlide({ accentColor: e.target.value })
                          }
                          style={{
                            width: 42,
                            height: 36,
                            padding: 2,
                            borderRadius: 8,
                            border: '1px solid #cbd5e1',
                            cursor: 'pointer',
                          }}
                        />
                        <input
                          type="text"
                          className="sc-input"
                          maxLength={7}
                          value={selectedSlide.accentColor}
                          onChange={(e) =>
                            updateSelectedSlide({ accentColor: e.target.value })
                          }
                          placeholder="#d8b87e"
                        />
                      </div>
                      <div className="sc-swatches">
                        {LUXURY_ACCENT_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            className={`sc-swatch ${selectedSlide.accentColor.toLowerCase() === hex ? 'is-active' : ''}`}
                            style={{ backgroundColor: hex }}
                            title={hex}
                            onClick={() => updateSelectedSlide({ accentColor: hex })}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Background Image */}
                  <div className="sc-field">
                    <label className="sc-label">Gambar Background Layar HP</label>
                    <input
                      type="text"
                      className="sc-input"
                      value={selectedSlide.bgImage}
                      onChange={(e) =>
                        updateSelectedSlide({ bgImage: e.target.value })
                      }
                      placeholder="/templates/sekar-kedaton/thumbnail.webp"
                    />
                    <div className="sc-upload-bar">
                      <input
                        ref={bgFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        style={{ display: 'none' }}
                        onChange={(e) =>
                          handleUploadImage(e.target.files?.[0], 'bg')
                        }
                      />
                      <button
                        type="button"
                        className="sc-btn sc-btn--secondary sc-btn--sm"
                        disabled={uploadingField !== null}
                        onClick={() => bgFileInputRef.current?.click()}
                      >
                        {uploadingField === 'bg'
                          ? 'Mengunggah…'
                          : 'Upload Foto Background (Maks 2MB)'}
                      </button>

                      <select
                        className="sc-select"
                        style={{ width: 'auto', padding: '0.36rem 0.6rem', fontSize: '0.78rem' }}
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            updateSelectedSlide({ bgImage: e.target.value });
                          }
                        }}
                      >
                        <option value="">Pilih gambar bawaan…</option>
                        {BUILT_IN_THUMBNAIL_CHOICES.map((choice) => (
                          <option key={choice.url} value={choice.url}>
                            {choice.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Optional Arch Photo */}
                  <div className="sc-field" style={{ marginBottom: 0 }}>
                    <label className="sc-label">
                      Foto Bingkai Lengkung Tengah (Opsional — gaya Aetheria)
                    </label>
                    <input
                      type="text"
                      className="sc-input"
                      value={selectedSlide.hasArchPhoto || ''}
                      onChange={(e) =>
                        updateSelectedSlide({
                          hasArchPhoto: e.target.value || undefined,
                        })
                      }
                      placeholder="Kosongkan jika ingin fokus pada foto background penuh"
                    />
                    <div className="sc-upload-bar">
                      <input
                        ref={archFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        style={{ display: 'none' }}
                        onChange={(e) =>
                          handleUploadImage(e.target.files?.[0], 'arch')
                        }
                      />
                      <button
                        type="button"
                        className="sc-btn sc-btn--secondary sc-btn--sm"
                        disabled={uploadingField !== null}
                        onClick={() => archFileInputRef.current?.click()}
                      >
                        {uploadingField === 'arch'
                          ? 'Mengunggah…'
                          : 'Upload Foto Tengah'}
                      </button>
                      {selectedSlide.hasArchPhoto && (
                        <button
                          type="button"
                          className="sc-btn sc-btn--danger sc-btn--sm"
                          onClick={() =>
                            updateSelectedSlide({ hasArchPhoto: undefined })
                          }
                        >
                          Hapus Foto Tengah
                        </button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <p>Pilih salah satu slide di sebelah kiri untuk mengedit.</p>
              )}
            </div>

            {/* Right Column: Live Phone Preview */}
            <div className="showcase-preview-col">
              <div className="sc-card">
                <div className="sc-card__header">
                  <h2 className="sc-card__title">Live Preview HP</h2>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <button
                      type="button"
                      className={`sc-icon-btn ${previewMode === 'single' ? 'sc-btn--primary' : ''}`}
                      onClick={() => setPreviewMode('single')}
                    >
                      Slide Ini
                    </button>
                    <button
                      type="button"
                      className={`sc-icon-btn ${previewMode === 'autoplay' ? 'sc-btn--primary' : ''}`}
                      onClick={() => {
                        setAutoPlayIdx(0);
                        setPreviewMode('autoplay');
                      }}
                    >
                      Auto-Play
                    </button>
                  </div>
                </div>

                {previewSlide && (
                  <div className="sc-preview-wrap">
                    <div className="sc-preview-phone">
                      <div className="sc-phone-island" aria-hidden="true">
                        <span className="sc-island-time">09:41</span>
                        <div className="sc-island-camera">
                          <span className="sc-camera-lens" />
                        </div>
                        <span className="sc-island-signal">
                          <span />
                          <span />
                          <span />
                        </span>
                      </div>

                      <div
                        className="sc-phone-screen"
                        style={{
                          backgroundImage: `linear-gradient(180deg, rgba(12, 18, 15, 0.45) 0%, rgba(12, 18, 15, 0.85) 100%), url("${resolveAdminShowcaseImageUrl(previewSlide.bgImage)}")`,
                        }}
                      >
                        {previewSlide.emblemType !== 'none' && (
                          <div className="sc-phone-emblem">
                            <ShowcaseEmblemIcon
                              type={previewSlide.emblemType}
                              color={previewSlide.accentColor}
                            />
                          </div>
                        )}

                        <p
                          className="sc-phone-eyebrow"
                          style={{ color: previewSlide.accentColor }}
                        >
                          {previewSlide.eyebrow}
                        </p>

                        {previewSlide.hasArchPhoto && (
                          <div
                            className="sc-phone-arch"
                            style={{ borderColor: `${previewSlide.accentColor}88` }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={resolveAdminShowcaseImageUrl(
                                previewSlide.hasArchPhoto,
                              )}
                              alt={previewSlide.coupleNames}
                            />
                          </div>
                        )}

                        <h3 className="sc-phone-names">
                          {previewSlide.coupleNames}
                        </h3>

                        <div
                          className="sc-phone-divider"
                          style={{ background: previewSlide.accentColor }}
                        />

                        <p className="sc-phone-date" suppressHydrationWarning>
                          {resolveDisplayDate(previewSlide)}
                        </p>
                        <p className="sc-phone-location">
                          {previewSlide.locationStr}
                        </p>

                        <div
                          className="sc-phone-guest"
                          style={{ borderColor: `${previewSlide.accentColor}59` }}
                        >
                          <span className="sc-phone-guest__label">
                            {previewSlide.guestLabel || 'Kepada Yth.'}
                          </span>
                          <span className="sc-phone-guest__title">
                            {previewSlide.guestTitle || 'Bapak / Ibu / Saudara/i'}
                          </span>
                          <span
                            className="sc-phone-guest__name"
                            style={{ color: previewSlide.accentColor }}
                          >
                            {previewSlide.guestName || 'Tamu Undangan'}
                          </span>
                        </div>

                        <div className="sc-phone-cta">
                          <span>{previewSlide.ctaLabel || 'Buka Undangan'}</span>
                          <span>→</span>
                        </div>

                        {config.showIndicators && activeSlides.length > 1 && (
                          <div className="sc-phone-dots">
                            {activeSlides.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                className={`sc-phone-dot ${s.id === previewSlide.id ? 'is-active' : ''}`}
                                title={s.name}
                                onClick={() => {
                                  setSelectedSlideId(s.id);
                                  setPreviewMode('single');
                                }}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="sc-hint" style={{ marginTop: '0.75rem', textAlign: 'center' }}>
                      Sedang menampilkan: <strong>{previewSlide.name}</strong>{' '}
                      {!previewSlide.isActive && '(Nonaktif — tidak tayang di publik)'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
