'use client';

import React, { useState, useRef } from 'react';
import { PhotoCropper } from '../../../components/photo-cropper';
import {
  IconCamera,
  IconCheck,
  IconClose,
  IconLock,
  IconStar,
} from './portal-icons';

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

async function compressPhotoIfNeeded(file: File): Promise<File> {
  if (file.size <= 450 * 1024) return file;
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
    const safeName = file.name.replace(/\.[^.]+$/, '') || 'review-photo';
    return new File([blob], `${safeName}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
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
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const uploadCroppedPhoto = async (croppedFile: File) => {
    setUploadingPhoto(true);
    setError('');
    try {
      const readyFile = await compressPhotoIfNeeded(croppedFile);
      if (readyFile.size > 3 * 1024 * 1024) {
        throw new Error('Ukuran foto setelah kompresi masih di atas 3 MB. Pilih foto lain yang lebih ringan.');
      }
      const formData = new FormData();
      formData.append('file', readyFile, readyFile.name);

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
      setPendingCropFile(null);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengunggah foto ulasan.',
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;
    setError('');

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Hanya foto berformat JPG, PNG, atau WebP yang didukung.');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setError('Ukuran foto terlalu besar (maksimal 15 MB).');
      return;
    }

    setPendingCropFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanComment = comment.trim();
    if (cleanComment.length < 5) {
      setError('Mohon tuliskan kesan atau ulasan minimal 5 karakter.');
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
      className="portal-modal-backdrop"
      onClick={() => {
        if (!submitting && !uploadingPhoto) onClose();
      }}
    >
      <div
        className="portal-modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: '500px',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '90vh',
          padding: 0,
          overflow: 'hidden',
        }}
      >
        <div
          className="portal-modal-header"
          style={{
            margin: 0,
            padding: '1.15rem 1.35rem 0.9rem',
            flexShrink: 0,
            background: '#ffffff',
          }}
        >
          <h2 className="portal-modal-title" style={{ fontSize: '1.125rem' }}>
            {existingReview
              ? 'Ulasan Pernikahan Anda'
              : 'Bagikan Pengalaman Anda'}
          </h2>
          <button
            type="button"
            className="portal-modal-close"
            onClick={onClose}
            disabled={submitting || uploadingPhoto}
            aria-label="Tutup"
            style={{ display: 'inline-flex', alignItems: 'center' }}
          >
            <IconClose size={18} />
          </button>
        </div>
        <div style={{ padding: '1rem 1.35rem 1.35rem', overflowY: 'auto', flex: 1 }}>

        {existingReview ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div
              style={{
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                padding: '0.8rem 0.95rem',
                borderRadius: '10px',
                fontSize: '0.84rem',
                lineHeight: 1.5,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
              }}
            >
              <span style={{ marginTop: '2px', flexShrink: 0 }}>
                <IconCheck size={15} />
              </span>
              <span>
                Terima kasih. Ulasan Anda sudah tersimpan dan tampil pada halaman
                utama undangan pernikahan <strong>IRVITE</strong>.
              </span>
            </div>

            <div
              style={{
                background: '#f8faf8',
                border: '1px solid #e2e8e3',
                borderRadius: '12px',
                padding: '1rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                  marginBottom: '0.55rem',
                }}
              >
                {[1, 2, 3, 4, 5].map((star) => (
                  <span
                    key={star}
                    style={{
                      color:
                        star <= existingReview.rating ? '#b45309' : '#cbd5e1',
                      display: 'inline-flex',
                    }}
                  >
                    <IconStar
                      size={16}
                      filled={star <= existingReview.rating}
                    />
                  </span>
                ))}
              </div>
              <p
                style={{
                  margin: '0 0 0.75rem',
                  fontSize: '0.9rem',
                  color: '#181e1b',
                  lineHeight: 1.6,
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
                    border: '1px solid #e2e8e3',
                  }}
                />
              )}
              <div style={{ fontSize: '0.8rem', color: '#5c6b64' }}>
                <strong style={{ color: '#181e1b' }}>{lockedCoupleName}</strong>{' '}
                · {formattedEventDate}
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
                fontSize: '0.84rem',
                color: '#5c6b64',
                lineHeight: 1.55,
              }}
            >
              Ceritakan pengalaman Anda menggunakan undangan digital IRVITE.
              Ulasan Anda akan langsung tampil di halaman utama IRVITE.
            </p>

            {error && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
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
                gap: '0.75rem',
                marginBottom: '1rem',
                background: '#f8faf8',
                border: '1px solid #e2e8e3',
                borderRadius: '10px',
                padding: '0.75rem 0.9rem',
              }}
            >
              <div>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#5c6b64',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    marginBottom: '0.25rem',
                  }}
                >
                  <IconLock size={11} />
                  <span>Nama Pasangan</span>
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
                    fontSize: '0.84rem',
                    color: '#181e1b',
                    padding: 0,
                    cursor: 'not-allowed',
                  }}
                />
              </div>
              <div>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#5c6b64',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    marginBottom: '0.25rem',
                  }}
                >
                  <IconLock size={11} />
                  <span>Tanggal Acara</span>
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
                    fontSize: '0.81rem',
                    color: '#374151',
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
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: '#181e1b',
                  marginBottom: '0.4rem',
                }}
              >
                Penilaian *
              </label>
              <div
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
              >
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
                      cursor: 'pointer',
                      padding: '0.15rem',
                      color: star <= activeStars ? '#b45309' : '#cbd5e1',
                      display: 'inline-flex',
                      alignItems: 'center',
                      transition: 'transform 0.12s ease',
                    }}
                  >
                    <IconStar size={24} filled={star <= activeStars} />
                  </button>
                ))}
                <span
                  style={{
                    marginLeft: '0.5rem',
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    color: '#5c6b64',
                  }}
                >
                  {rating} dari 5
                </span>
              </div>
            </div>

            {/* Review Comment */}
            <div style={{ marginBottom: '1rem' }}>
              <label
                htmlFor="portal-review-comment"
                style={{
                  display: 'block',
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: '#181e1b',
                  marginBottom: '0.375rem',
                }}
              >
                Kesan &amp; Ulasan Anda *
              </label>
              <textarea
                id="portal-review-comment"
                rows={3}
                required
                maxLength={800}
                placeholder="Tuliskan kesan Anda selama menggunakan undangan digital dan fitur kelola tamu IRVITE..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="portal-form-textarea"
                style={{ resize: 'vertical' }}
              />
            </div>

            {/* Optional Photo Upload (No Video, Manual 16:10 Crop) */}
            <div style={{ marginBottom: '1.15rem' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: '#181e1b',
                  marginBottom: '0.375rem',
                }}
              >
                Foto Momen Pernikahan (Opsional)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoSelect}
                style={{ display: 'none' }}
              />
              {pendingCropFile ? (
                <PhotoCropper
                  key={`${pendingCropFile.name}-${pendingCropFile.size}-${pendingCropFile.lastModified}`}
                  file={pendingCropFile}
                  aspectRatio={16 / 10}
                  outputWidth={1280}
                  outputHeight={800}
                  busy={uploadingPhoto}
                  onCancel={() => setPendingCropFile(null)}
                  onConfirm={uploadCroppedPhoto}
                />
              ) : previewSrc ? (
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    aspectRatio: '16 / 10',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    border: '1px solid #d7e0da',
                    background: '#0f1c16',
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewSrc}
                    alt="Preview foto ulasan"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: '8px',
                      right: '8px',
                      display: 'flex',
                      gap: '0.4rem',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        background: 'rgba(24, 30, 27, 0.82)',
                        color: '#fff',
                        border: '1px solid rgba(255,255,255,0.22)',
                        borderRadius: '999px',
                        padding: '0.3rem 0.65rem',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                      }}
                    >
                      <IconCamera size={12} />
                      <span>Ganti Foto</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoUrl(null)}
                      style={{
                        background: 'rgba(24, 30, 27, 0.82)',
                        color: '#fff',
                        border: '1px solid rgba(255,255,255,0.22)',
                        borderRadius: '999px',
                        padding: '0.3rem 0.65rem',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                      }}
                    >
                      <IconClose size={12} />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPhoto || submitting}
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    borderRadius: '10px',
                    border: '1.5px dashed #cbd5e1',
                    background: '#f8faf8',
                    color: '#374151',
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    cursor: uploadingPhoto ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <IconCamera size={16} />
                  <span>
                    {uploadingPhoto
                      ? 'Mengunggah foto...'
                      : 'Pilih & Crop Foto (JPG, PNG, WebP)'}
                  </span>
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
                disabled={submitting || uploadingPhoto || Boolean(pendingCropFile)}
              >
                {submitting ? 'Mengirim...' : 'Kirim Ulasan'}
              </button>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}
