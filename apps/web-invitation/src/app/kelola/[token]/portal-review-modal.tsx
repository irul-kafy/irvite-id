'use client';

import React, { useState, useRef } from 'react';

export interface SubmittedPortalReview {
  id: string;
  rating: number;
  comment: string;
  photoUrl: string | null;
  isVisible: boolean;
  createdAt: string;
}

export interface PortalReviewStateData {
  isEventCompleted: boolean;
  lockedCoupleName: string;
  lockedEventDate: string;
  lockedLocation: string | null;
  existingReview: SubmittedPortalReview | null;
}

interface PortalReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventId: string;
  accessKey: string;
  lockedCoupleName: string;
  formattedEventDate: string;
  existingReview: SubmittedPortalReview | null;
  onReviewSubmitted: (review: SubmittedPortalReview) => void;
}

function resolvePreviewPhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/showcase/assets/')) {
    return `/api-proxy${url}`;
  }
  return url;
}

export function PortalReviewModal({
  isOpen,
  onClose,
  eventId,
  accessKey,
  lockedCoupleName,
  formattedEventDate,
  existingReview,
  onReviewSubmitted,
}: PortalReviewModalProps) {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Hanya foto berformat JPG, PNG, atau WebP yang didukung.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      setError('Ukuran foto maksimal 3 MB.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(
        `/api-proxy/api/v1/client-portal/${encodeURIComponent(eventId)}/review/photo`,
        {
          method: 'POST',
          headers: {
            'x-client-portal-key': accessKey,
          },
          body: formData,
        },
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Gagal mengunggah foto ulasan.');
      }

      setPhotoUrl(data.url || null);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengunggah foto ulasan.',
      );
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanComment = comment.trim();
    if (cleanComment.length < 5) {
      setError('Mohon tuliskan kesan/ulasan singkat minimal 5 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api-proxy/api/v1/client-portal/${encodeURIComponent(eventId)}/review`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-client-portal-key': accessKey,
          },
          body: JSON.stringify({
            rating,
            comment: cleanComment,
            ...(photoUrl ? { photoUrl } : {}),
          }),
        },
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Gagal mengirim ulasan.');
      }

      onReviewSubmitted({
        id: data.id,
        rating: data.rating ?? rating,
        comment: data.comment ?? cleanComment,
        photoUrl: data.photoUrl ?? photoUrl,
        isVisible: data.isVisible !== false,
        createdAt: data.createdAt || '',
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim ulasan.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeStars = hoverRating || rating;
  const previewSrc = resolvePreviewPhotoUrl(
    existingReview ? existingReview.photoUrl : photoUrl,
  );

  return (
    <div
      className="portal-modal-overlay"
      onClick={() => {
        if (!submitting && !uploadingPhoto) onClose();
      }}
    >
      <div
        className="portal-modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '500px' }}
      >
        <div className="portal-modal-header">
          <h2 className="portal-modal-title">
            {existingReview
              ? '✨ Ulasan Hari Bahagia Anda'
              : '💛 Bagikan Cerita Hari Bahagia Anda'}
          </h2>
          <button
            type="button"
            className="portal-modal-close"
            onClick={onClose}
            disabled={submitting || uploadingPhoto}
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        {existingReview ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div
              style={{
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                padding: '0.85rem 1rem',
                borderRadius: '10px',
                fontSize: '0.85rem',
                lineHeight: 1.5,
              }}
            >
              Terima kasih! Ulasan Anda sudah tersimpan dan ditampilkan di halaman
              utama undangan pernikahan <strong>IRVITE</strong>.
            </div>

            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '1rem',
              }}
            >
              <div
                style={{
                  color: '#eab308',
                  fontSize: '1.2rem',
                  letterSpacing: '2px',
                  marginBottom: '0.4rem',
                }}
              >
                {'★'.repeat(existingReview.rating)}
                <span style={{ color: '#cbd5e1' }}>
                  {'★'.repeat(Math.max(0, 5 - existingReview.rating))}
                </span>
              </div>
              <p
                style={{
                  margin: '0 0 0.75rem',
                  fontSize: '0.92rem',
                  color: '#1e293b',
                  lineHeight: 1.55,
                  fontStyle: 'italic',
                }}
              >
                &ldquo;{existingReview.comment}&rdquo;
              </p>
              {previewSrc && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={previewSrc}
                  alt={lockedCoupleName}
                  style={{
                    width: '100%',
                    maxHeight: '200px',
                    objectFit: 'cover',
                    borderRadius: '8px',
                    marginBottom: '0.75rem',
                    border: '1px solid #e2e8f0',
                  }}
                />
              )}
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                <strong style={{ color: '#0f172a' }}>{lockedCoupleName}</strong> ·{' '}
                {formattedEventDate}
              </div>
            </div>

            <div className="portal-modal-actions">
              <button
                type="button"
                className="btn-portal-primary"
                onClick={onClose}
              >
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <p
              style={{
                margin: '0 0 1rem',
                fontSize: '0.85rem',
                color: '#475569',
                lineHeight: 1.5,
              }}
            >
              Selamat atas pernikahan Anda! Ceritakan pengalaman Anda menggunakan
              undangan digital IRVITE — ulasan Anda otomatis tampil di halaman
              IRVITE.
            </p>

            {error && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  fontSize: '0.82rem',
                  marginBottom: '1rem',
                }}
              >
                {error}
              </div>
            )}

            {/* Locked Couple Name & Wedding Date (Read-Only) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.65rem',
                marginBottom: '1rem',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '0.75rem 0.85rem',
              }}
            >
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#64748b',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    marginBottom: '0.2rem',
                  }}
                >
                  🔒 Nama Pasangan
                </label>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={lockedCoupleName}
                  style={{
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    color: '#0f172a',
                    padding: 0,
                    cursor: 'not-allowed',
                  }}
                />
              </div>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#64748b',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    marginBottom: '0.2rem',
                  }}
                >
                  🔒 Tanggal Pernikahan
                </label>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={formattedEventDate}
                  style={{
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    fontWeight: 600,
                    fontSize: '0.82rem',
                    color: '#334155',
                    padding: 0,
                    cursor: 'not-allowed',
                  }}
                />
              </div>
            </div>

            {/* Star Rating */}
            <div style={{ marginBottom: '1rem' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#1e293b',
                  marginBottom: '0.35rem',
                }}
              >
                Rating Kepuasan *
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    aria-label={`Beri ${star} bintang`}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      fontSize: '1.85rem',
                      lineHeight: 1,
                      cursor: 'pointer',
                      padding: '0 0.1rem',
                      color: star <= activeStars ? '#eab308' : '#cbd5e1',
                      transition: 'transform 0.12s ease',
                    }}
                  >
                    ★
                  </button>
                ))}
                <span
                  style={{
                    marginLeft: '0.5rem',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: '#475569',
                  }}
                >
                  {rating}/5 Bintang
                </span>
              </div>
            </div>

            {/* Review Comment */}
            <div style={{ marginBottom: '1rem' }}>
              <label
                htmlFor="portal-review-comment"
                style={{
                  display: 'block',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#1e293b',
                  marginBottom: '0.35rem',
                }}
              >
                Kesan &amp; Ulasan Anda *
              </label>
              <textarea
                id="portal-review-comment"
                rows={4}
                required
                maxLength={800}
                placeholder="Ceritakan pengalaman Anda memakai undangan digital & fitur tamu IRVITE..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                style={{
                  width: '100%',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  padding: '0.65rem 0.8rem',
                  fontSize: '0.875rem',
                  fontFamily: 'inherit',
                  resize: 'vertical',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            {/* Optional Photo Upload (No Video) */}
            <div style={{ marginBottom: '1.25rem' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#1e293b',
                  marginBottom: '0.35rem',
                }}
              >
                Foto Momen Bahagia (Opsional)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoSelect}
                style={{ display: 'none' }}
              />
              {previewSrc ? (
                <div
                  style={{
                    position: 'relative',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    border: '1px solid #cbd5e1',
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewSrc}
                    alt="Preview foto ulasan"
                    style={{
                      width: '100%',
                      maxHeight: '180px',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoUrl(null)}
                    style={{
                      position: 'absolute',
                      top: '8px',
                      right: '8px',
                      background: 'rgba(15, 23, 42, 0.78)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '999px',
                      padding: '0.25rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    ✕ Hapus Foto
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPhoto || submitting}
                  style={{
                    width: '100%',
                    padding: '0.7rem',
                    borderRadius: '10px',
                    border: '1.5px dashed #94a3b8',
                    background: '#f8fafc',
                    color: '#334155',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: uploadingPhoto ? 'wait' : 'pointer',
                  }}
                >
                  {uploadingPhoto
                    ? '⏳ Mengunggah foto...'
                    : '📷 Tambah Foto Momen (JPG / PNG / WebP, maks 3 MB)'}
                </button>
              )}
            </div>

            <div className="portal-modal-actions">
              <button
                type="button"
                className="btn-portal-secondary"
                onClick={onClose}
                disabled={submitting || uploadingPhoto}
              >
                Nanti Saja
              </button>
              <button
                type="submit"
                className="btn-portal-primary"
                disabled={submitting || uploadingPhoto}
              >
                {submitting ? 'Mengirim Ulasan...' : '✨ Kirim Ulasan'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
