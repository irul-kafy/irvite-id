'use client';

import React, { useState, useEffect } from 'react';
import { resolveAdminShowcaseImageUrl } from '@/utils/hero-showcase';
import { StoryPhotoCropModal } from './StoryPhotoCropModal';

export type StoryMediaType = 'none' | 'image' | 'video';

export interface AdminTestimonialItem {
  id: string;
  isActive: boolean;
  order: number;
  coupleNames: string;
  subtitle: string;
  quote: string;
  mediaType: StoryMediaType;
  imageUrl?: string;
  videoUrl?: string;
  posterUrl?: string;
}

export interface AdminClientReviewItem {
  id: string;
  eventId: string | null;
  coupleName: string;
  eventDate: string;
  location: string | null;
  rating: number;
  comment: string;
  photoUrl: string | null;
  isVisible: boolean;
  createdAt: string;
}

function makeNewTestimonialId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `t-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `t-${Math.random().toString(36).slice(2, 10)}`;
}

async function compressAdminImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 450 * 1024) return file;
  try {
    const imgUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.84),
    );
    if (!blob || blob.size >= file.size) return file;
    const safeName = file.name.replace(/\.[^.]+$/, '') || 'story-photo';
    return new File([blob], `${safeName}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export function TestimonialsReviewsTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [cropPending, setCropPending] = useState<{
    field: 'imageUrl' | 'posterUrl';
    file: File;
  } | null>(null);
  const [actionReviewId, setActionReviewId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [testimonials, setTestimonials] = useState<AdminTestimonialItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [clientReviews, setClientReviews] = useState<AdminClientReviewItem[]>([]);

  useEffect(() => {
    let ignore = false;
    void (async () => {
      try {
        const res = await fetch('/api/showcase/stories', { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (ignore) return;
        if (!res.ok) {
          throw new Error(data.message || 'Gagal memuat data Testimoni & Ulasan.');
        }
        const items: AdminTestimonialItem[] = Array.isArray(
          data?.testimonialsConfig?.items,
        )
          ? data.testimonialsConfig.items
          : [];
        setTestimonials(items);
        if (items[0]) {
          setSelectedId((prev) =>
            items.some((x) => x.id === prev) ? prev : items[0].id,
          );
        }
        setClientReviews(Array.isArray(data?.clientReviews) ? data.clientReviews : []);
      } catch (err: unknown) {
        if (!ignore) {
          setBanner({
            type: 'error',
            message:
              err instanceof Error ? err.message : 'Gagal memuat Testimoni & Ulasan.',
          });
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, []);

  const selectedItem =
    testimonials.find((t) => t.id === selectedId) || testimonials[0] || null;

  const updateSelected = (patch: Partial<AdminTestimonialItem>) => {
    if (!selectedItem) return;
    setTestimonials((prev) =>
      prev.map((item) =>
        item.id === selectedItem.id ? { ...item, ...patch } : item,
      ),
    );
  };

  const handleAddTestimonial = () => {
    const newItem: AdminTestimonialItem = {
      id: makeNewTestimonialId(),
      isActive: true,
      order: testimonials.length,
      coupleNames: 'Nama Mempelai',
      subtitle: 'Jakarta · 2026',
      quote: 'Tuliskan kesan atau cerita bahagia pasangan pengantin di sini.',
      mediaType: 'none',
    };
    setTestimonials((prev) => [...prev, newItem]);
    setSelectedId(newItem.id);
  };

  const handleMoveTestimonial = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= testimonials.length) return;
    const next = [...testimonials];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setTestimonials(next.map((it, i) => ({ ...it, order: i })));
  };

  const handleDeleteTestimonial = (id: string) => {
    const remaining = testimonials
      .filter((t) => t.id !== id)
      .map((t, idx) => ({ ...t, order: idx }));
    setTestimonials(remaining);
    if (selectedId === id) {
      setSelectedId(remaining[0]?.id || '');
    }
  };

  const uploadPreparedMedia = async (
    field: 'imageUrl' | 'videoUrl' | 'posterUrl',
    file: File,
  ) => {
    const isImage = file.type.startsWith('image/');
    if (!isImage && file.size > 4 * 1024 * 1024) {
      setBanner({
        type: 'error',
        message:
          'Ukuran video melebihi 4 MB. Untuk video berdurasi panjang, tempel Link YouTube / URL Video pada kolom yang tersedia.',
      });
      return;
    }

    setUploadingKey(field);
    setBanner(null);
    try {
      const readyFile = isImage ? await compressAdminImageIfNeeded(file) : file;
      if (readyFile.size > 4 * 1024 * 1024) {
        throw new Error(
          'Ukuran file masih melebihi 4 MB. Gunakan gambar atau video yang lebih ringan.',
        );
      }
      const formData = new FormData();
      formData.append('file', readyFile, readyFile.name);
      const res = await fetch('/api/showcase/stories/media', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Gagal mengunggah file media.');
      }

      if (field === 'videoUrl') {
        updateSelected({ mediaType: 'video', videoUrl: data.url });
      } else if (field === 'imageUrl') {
        updateSelected({ mediaType: 'image', imageUrl: data.url });
      } else {
        updateSelected({ posterUrl: data.url });
      }

      setCropPending(null);
      setBanner({
        type: 'success',
        message: 'Media berhasil diunggah! Jangan lupa klik "Simpan Testimoni Pilihan".',
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah media.',
      });
    } finally {
      setUploadingKey(null);
    }
  };

  const handleUploadMedia = (
    field: 'imageUrl' | 'videoUrl' | 'posterUrl',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedItem) return;

    if (field === 'imageUrl' || field === 'posterUrl') {
      if (!file.type.startsWith('image/')) {
        setBanner({
          type: 'error',
          message: 'Mohon pilih file gambar berformat JPG, PNG, atau WebP.',
        });
        return;
      }
      setCropPending({ field, file });
      return;
    }

    void uploadPreparedMedia(field, file);
  };

  const handleSaveTestimonials = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch('/api/showcase/stories', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: {
            items: testimonials.map((it, idx) => ({ ...it, order: idx })),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Gagal menyimpan Testimoni.');
      }
      if (Array.isArray(data?.items)) {
        setTestimonials(data.items);
      }
      setBanner({
        type: 'success',
        message:
          'Testimoni Pilihan berhasil disimpan dan langsung diperbarui di halaman /undangan!',
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan Testimoni.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReviewVisibility = async (review: AdminClientReviewItem) => {
    setActionReviewId(review.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/showcase/reviews/${review.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isVisible: !review.isVisible }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Gagal memperbarui status ulasan.');
      }
      setClientReviews((prev) =>
        prev.map((r) =>
          r.id === review.id ? { ...r, isVisible: !review.isVisible } : r,
        ),
      );
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memperbarui ulasan.',
      });
    } finally {
      setActionReviewId(null);
    }
  };

  const handleDeleteReview = async (review: AdminClientReviewItem) => {
    if (
      !window.confirm(
        `Hapus permanen ulasan dari "${review.coupleName}"? Tindakan ini tidak dapat dibatalkan.`,
      )
    ) {
      return;
    }
    setActionReviewId(review.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/showcase/reviews/${review.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Gagal menghapus ulasan.');
      }
      setClientReviews((prev) => prev.filter((r) => r.id !== review.id));
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghapus ulasan.',
      });
    } finally {
      setActionReviewId(null);
    }
  };

  if (loading) {
    return (
      <div className="sc-card" style={{ textAlign: 'center', padding: '2.5rem' }}>
        Memuat Testimoni Pilihan &amp; Ulasan Klien…
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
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

      {/* SECTION 1: CURATED TESTIMONIALS (TEXT + PHOTO + VIDEO) */}
      <div className="sc-card">
        <div
          className="sc-card__header"
          style={{ flexWrap: 'wrap', gap: '0.75rem' }}
        >
          <div>
            <h2 className="sc-card__title">
              Testimoni Pilihan Editor (Teks, Foto &amp; Video)
            </h2>
            <p className="sc-hint" style={{ margin: '0.2rem 0 0' }}>
              Testimoni kurasi Super Admin yang digabung dalam barisan scroll
              samping pada bagian <em>&ldquo;Dari Hari Bahagia Mereka&rdquo;</em> di{' '}
              <code>/undangan</code>.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="sc-btn sc-btn--secondary"
              onClick={handleAddTestimonial}
            >
              + Tambah Testimoni
            </button>
            <button
              type="button"
              id="btn-save-testimonials"
              className="sc-btn sc-btn--primary"
              onClick={handleSaveTestimonials}
              disabled={saving}
            >
              {saving ? 'Menyimpan…' : 'Simpan Testimoni Pilihan'}
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(240px, 320px) 1fr',
            gap: '1.25rem',
            marginTop: '1rem',
          }}
        >
          {/* Left: Testimonial Items List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {testimonials.length === 0 ? (
              <div
                style={{
                  padding: '1.25rem',
                  border: '1px dashed var(--admin-border)',
                  borderRadius: '10px',
                  textAlign: 'center',
                  fontSize: '0.85rem',
                  color: 'var(--text-secondary)',
                }}
              >
                Belum ada testimoni pilihan. Klik <strong>+ Tambah Testimoni</strong>.
              </div>
            ) : (
              testimonials.map((item, idx) => {
                const isSelected = selectedItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    style={{
                      padding: '0.75rem 0.85rem',
                      borderRadius: '10px',
                      border: isSelected
                        ? '2px solid var(--admin-accent, #1b4332)'
                        : '1px solid var(--admin-border)',
                      background: isSelected
                        ? 'rgba(27, 67, 50, 0.05)'
                        : 'var(--admin-surface)',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '0.875rem',
                          color: 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.coupleNames}
                      </div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--text-secondary)',
                          display: 'flex',
                          gap: '0.4rem',
                          alignItems: 'center',
                          marginTop: '0.15rem',
                        }}
                      >
                        <span>
                          {item.mediaType === 'video'
                            ? 'Video'
                            : item.mediaType === 'image'
                              ? 'Foto'
                              : 'Teks'}
                        </span>
                        <span>•</span>
                        <span>{item.isActive ? 'Aktif' : 'Nonaktif'}</span>
                      </div>
                    </div>

                    <div
                      style={{ display: 'flex', gap: '0.2rem', flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="sc-icon-btn"
                        disabled={idx === 0}
                        onClick={() => handleMoveTestimonial(idx, -1)}
                        title="Geser naik"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="sc-icon-btn"
                        disabled={idx === testimonials.length - 1}
                        onClick={() => handleMoveTestimonial(idx, 1)}
                        title="Geser turun"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="sc-icon-btn"
                        onClick={() => handleDeleteTestimonial(item.id)}
                        title="Hapus item"
                        style={{ color: '#dc2626' }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Right: Editor Form for Selected Testimonial */}
          <div>
            {selectedItem ? (
              <div
                style={{
                  border: '1px solid var(--admin-border)',
                  borderRadius: '12px',
                  padding: '1.15rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <strong style={{ fontSize: '0.95rem' }}>
                    Edit Testimoni: {selectedItem.coupleNames}
                  </strong>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedItem.isActive}
                      onChange={(e) =>
                        updateSelected({ isActive: e.target.checked })
                      }
                    />
                    Tampilkan di Landing Page
                  </label>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '0.85rem',
                  }}
                >
                  <div className="sc-field">
                    <label className="sc-label">Nama Pasangan *</label>
                    <input
                      type="text"
                      className="sc-input"
                      value={selectedItem.coupleNames}
                      onChange={(e) =>
                        updateSelected({ coupleNames: e.target.value })
                      }
                      placeholder="Contoh: Rania & Aditya"
                    />
                  </div>
                  <div className="sc-field">
                    <label className="sc-label">Kota &amp; Tahun / Subjudul</label>
                    <input
                      type="text"
                      className="sc-input"
                      value={selectedItem.subtitle}
                      onChange={(e) =>
                        updateSelected({ subtitle: e.target.value })
                      }
                      placeholder="Contoh: Bandung · 2026"
                    />
                  </div>
                </div>

                <div className="sc-field">
                  <label className="sc-label">Kutipan Testimoni *</label>
                  <textarea
                    rows={3}
                    className="sc-input"
                    value={selectedItem.quote}
                    onChange={(e) => updateSelected({ quote: e.target.value })}
                    placeholder="Kesan pasangan pengantin selama menggunakan IRVITE..."
                    style={{ resize: 'vertical' }}
                  />
                </div>

                {/* Media Mode Selector */}
                <div className="sc-field">
                  <label className="sc-label">Tipe Media Pendukung</label>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {(
                      [
                        { id: 'none', label: 'Teks Saja' },
                        { id: 'image', label: 'Teks + Foto' },
                        { id: 'video', label: 'Teks + Video' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`sc-btn sc-btn--sm ${
                          selectedItem.mediaType === opt.id
                            ? 'sc-btn--primary'
                            : 'sc-btn--secondary'
                        }`}
                        onClick={() => updateSelected({ mediaType: opt.id })}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedItem.mediaType === 'image' && (
                  <div className="sc-field">
                    <label className="sc-label">Foto Pasangan / Momen</label>
                    <div
                      style={{
                        display: 'flex',
                        gap: '0.5rem',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                      }}
                    >
                      <input
                        type="text"
                        className="sc-input"
                        style={{ flex: '1 1 220px' }}
                        value={selectedItem.imageUrl || ''}
                        onChange={(e) =>
                          updateSelected({ imageUrl: e.target.value })
                        }
                        placeholder="Unggah foto atau tempel URL gambar..."
                      />
                      <label className="sc-btn sc-btn--secondary" style={{ cursor: 'pointer' }}>
                        {uploadingKey === 'imageUrl'
                          ? 'Mengunggah…'
                          : 'Upload Foto'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          style={{ display: 'none' }}
                          disabled={uploadingKey !== null}
                          onChange={(e) => handleUploadMedia('imageUrl', e)}
                        />
                      </label>
                    </div>
                    {selectedItem.imageUrl && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={resolveAdminShowcaseImageUrl(selectedItem.imageUrl)}
                        alt={selectedItem.coupleNames}
                        style={{
                          marginTop: '0.5rem',
                          width: '100%',
                          maxWidth: '320px',
                          aspectRatio: '16 / 10',
                          borderRadius: '10px',
                          objectFit: 'cover',
                          border: '1px solid var(--admin-border)',
                        }}
                      />
                    )}
                  </div>
                )}

                {selectedItem.mediaType === 'video' && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.85rem',
                    }}
                  >
                    <div className="sc-field">
                      <label className="sc-label">
                        Video Testimoni (Upload MP4 ≤ 4 MB atau Link YouTube / Shorts / MP4)
                      </label>
                      <div
                        style={{
                          display: 'flex',
                          gap: '0.5rem',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                        }}
                      >
                        <input
                          type="text"
                          className="sc-input"
                          style={{ flex: '1 1 240px' }}
                          value={selectedItem.videoUrl || ''}
                          onChange={(e) =>
                            updateSelected({ videoUrl: e.target.value })
                          }
                          placeholder="https://youtube.com/shorts/... atau upload MP4"
                        />
                        <label
                          className="sc-btn sc-btn--secondary"
                          style={{ cursor: 'pointer' }}
                        >
                          {uploadingKey === 'videoUrl'
                            ? 'Mengunggah…'
                            : 'Upload MP4'}
                          <input
                            type="file"
                            accept="video/mp4"
                            style={{ display: 'none' }}
                            disabled={uploadingKey !== null}
                            onChange={(e) => handleUploadMedia('videoUrl', e)}
                          />
                        </label>
                      </div>
                      <span className="sc-hint">
                        Tips: Untuk video panjang/HD, cukup tempel link YouTube atau
                        YouTube Shorts agar loading halaman super ringan.
                      </span>
                    </div>

                    <div className="sc-field">
                      <label className="sc-label">
                        Foto Cover / Thumbnail Video (Opsional)
                      </label>
                      <div
                        style={{
                          display: 'flex',
                          gap: '0.5rem',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                        }}
                      >
                        <input
                          type="text"
                          className="sc-input"
                          style={{ flex: '1 1 220px' }}
                          value={selectedItem.posterUrl || ''}
                          onChange={(e) =>
                            updateSelected({ posterUrl: e.target.value })
                          }
                          placeholder="Opsional: gambar sampul sebelum tombol Play diklik"
                        />
                        <label
                          className="sc-btn sc-btn--secondary"
                          style={{ cursor: 'pointer' }}
                        >
                          {uploadingKey === 'posterUrl'
                            ? 'Mengunggah…'
                            : 'Upload Cover'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            style={{ display: 'none' }}
                            disabled={uploadingKey !== null}
                            onChange={(e) => handleUploadMedia('posterUrl', e)}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  padding: '2rem',
                  textAlign: 'center',
                  color: 'var(--text-secondary)',
                }}
              >
                Pilih salah satu testimoni di sebelah kiri atau klik{' '}
                <strong>+ Tambah Testimoni</strong>.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 2: CLIENT REVIEWS FROM PORTAL */}
      <div className="sc-card">
        <div className="sc-card__header">
          <div>
            <h2 className="sc-card__title">
              Ulasan Klien Terverifikasi dari Portal ({clientReviews.length})
            </h2>
            <p className="sc-hint" style={{ margin: '0.2rem 0 0' }}>
              Ulasan yang dikirim pengantin dari Portal Klien otomatis langsung
              tayang di <code>/undangan</code>. Anda dapat menyembunyikan atau
              menghapus ulasan kapan saja.
            </p>
          </div>
        </div>

        {clientReviews.length === 0 ? (
          <div
            style={{
              padding: '2rem',
              textAlign: 'center',
              color: 'var(--text-secondary)',
              fontSize: '0.875rem',
            }}
          >
            Belum ada ulasan yang dikirim klien dari Portal Pengantin.
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              marginTop: '1rem',
            }}
          >
            {clientReviews.map((rev) => (
              <div
                key={rev.id}
                style={{
                  border: '1px solid var(--admin-border)',
                  borderRadius: '10px',
                  padding: '0.9rem 1rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  opacity: rev.isVisible ? 1 : 0.65,
                }}
              >
                <div style={{ display: 'flex', gap: '0.9rem', flex: '1 1 320px' }}>
                  {rev.photoUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={resolveAdminShowcaseImageUrl(rev.photoUrl)}
                      alt={rev.coupleName}
                      style={{
                        width: '72px',
                        height: '72px',
                        borderRadius: '8px',
                        objectFit: 'cover',
                        flexShrink: 0,
                        border: '1px solid var(--admin-border)',
                      }}
                    />
                  )}
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong style={{ fontSize: '0.92rem' }}>
                        {rev.coupleName}
                      </strong>
                      <span style={{ color: '#eab308', fontSize: '0.9rem' }}>
                        {'★'.repeat(rev.rating)}
                      </span>
                      <span
                        className="showcase-pill"
                        style={{
                          background: rev.isVisible ? '#ecfdf5' : '#f1f5f9',
                          color: rev.isVisible ? '#065f46' : '#475569',
                        }}
                      >
                        {rev.isVisible ? '● Tayang di Web' : '○ Disembunyikan'}
                      </span>
                    </div>
                    <p
                      style={{
                        margin: '0.35rem 0',
                        fontSize: '0.875rem',
                        color: 'var(--text-primary)',
                        lineHeight: 1.5,
                      }}
                    >
                      &ldquo;{rev.comment}&rdquo;
                    </p>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Tanggal Acara:{' '}
                      {new Date(rev.eventDate).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                      {rev.location ? ` · ${rev.location}` : ''}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', flexShrink: 0 }}>
                  <button
                    type="button"
                    className="sc-btn sc-btn--secondary sc-btn--sm"
                    disabled={actionReviewId === rev.id}
                    onClick={() => handleToggleReviewVisibility(rev)}
                  >
                    {rev.isVisible ? 'Sembunyikan' : 'Tampilkan'}
                  </button>
                  <button
                    type="button"
                    className="sc-btn sc-btn--danger sc-btn--sm"
                    disabled={actionReviewId === rev.id}
                    onClick={() => handleDeleteReview(rev)}
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <StoryPhotoCropModal
        file={cropPending?.file || null}
        title={
          cropPending?.field === 'posterUrl'
            ? 'Crop Cover Video Testimoni (16:10)'
            : 'Crop Foto Testimoni (16:10)'
        }
        busy={uploadingKey !== null}
        onCancel={() => setCropPending(null)}
        onConfirm={(croppedFile) => {
          if (cropPending) {
            void uploadPreparedMedia(cropPending.field, croppedFile);
          }
        }}
      />
    </div>
  );
}
