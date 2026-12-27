import { BLOCK_LIMITS } from './studio-blocks';
import { packageAssetTotalError } from './package-assets';
import { PHOTO_PLACE_WIDTH, photoSizeForAspect } from './photo-placement';
import type { CanvasElement } from './template-studio-model';
import { NETWORK_ERROR_MESSAGE, userFacingError } from './user-facing-error';

export const VIDEO_UPLOAD_TYPES = ['video/mp4', 'video/webm'] as const;
export const VIDEO_UPLOAD_MAX_BYTES = 30 * 1024 * 1024;
export const VIDEO_TYPE_MESSAGE = 'Format video harus MP4 atau WebM.';
export const VIDEO_SIZE_MESSAGE = 'Ukuran video maksimal 30 MB.';
export const VIDEO_LIMIT_MESSAGE = 'Maksimal 3 video per template.';
export const POSTER_FAILED_MESSAGE = 'Sampul video gagal dibuat. Coba file lain.';
export const VIDEO_BUSY_MESSAGE = 'Tunggu unggahan video sebelumnya selesai.';
export const VIDEO_NETWORK_MESSAGE = 'Upload video gagal. Periksa koneksi internet lalu coba lagi.';

/** A video upload failure whose message is already written for the user. */
export class VideoUploadError extends Error {}

/** The user-facing text for a failed video upload; never the browser's own (English) text. */
export function videoUploadErrorMessage(error: unknown): string {
  if (error instanceof VideoUploadError) return error.message;
  const text = userFacingError(error, 'Upload video gagal. Coba lagi.');
  return text === NETWORK_ERROR_MESSAGE ? VIDEO_NETWORK_MESSAGE : 'Upload video gagal. Coba lagi.';
}

/**
 * Refusal when adding this video and its poster would push the template's assets past the
 * package total. The video and poster already at `order` are being replaced, so they don't count.
 */
export function videoTotalError(
  assets: ReadonlyArray<{ slot: string; order: number; blob: Blob }>,
  order: number,
  video: Blob,
  poster: Blob,
): string | null {
  const kept = assets.filter((a) => !((a.slot === 'video' || a.slot === 'videoPoster') && a.order === order));
  return packageAssetTotalError([...kept, { blob: video }, { blob: poster }]);
}

/** Widest poster exported; taller videos keep their own width. */
const POSTER_MAX_WIDTH = 1280;
const POSTER_MAX_BYTES = 5 * 1024 * 1024;

/** Tried in order: WebP first, then JPEG (no WebP encoder, or WebP over 5 MB), then a smaller JPEG. */
export const POSTER_ENCODINGS: ReadonlyArray<{ type: 'image/webp' | 'image/jpeg'; quality: number }> = [
  { type: 'image/webp', quality: 0.82 },
  { type: 'image/jpeg', quality: 0.85 },
  { type: 'image/jpeg', quality: 0.65 },
];

/** A poster the `videoPoster` slot accepts: the asked type (not a PNG fallback), not empty, at most 5 MB. */
export function acceptablePoster(blob: Blob | null, type: string): blob is Blob {
  return Boolean(blob && blob.type === type && blob.size > 0 && blob.size <= POSTER_MAX_BYTES);
}
const POSTER_SEEK_SECONDS = 0.1;
/** A file that never loads or seeks rejects after this long instead of hanging the upload. */
const POSTER_TIMEOUT_MS = 20000;
/** Box for a video of unknown size: 16:9 at the placement width. */
const FALLBACK_VIDEO_SIZE = { w: 16, h: 9 };

/** Check of the picked video file; returns the Indonesian error message or null. */
export function videoSourceError(file: { type: string; size: number }): string | null {
  if (!(VIDEO_UPLOAD_TYPES as readonly string[]).includes(file.type)) return VIDEO_TYPE_MESSAGE;
  if (file.size > VIDEO_UPLOAD_MAX_BYTES) return VIDEO_SIZE_MESSAGE;
  return null;
}

/**
 * Video orders in use: videos in the preview, plus stored ones still loading into it, minus
 * the stored ones the user removed this session (their order is free again).
 */
export function takenVideoOrders(
  shownOrders: readonly number[],
  storedAssets: ReadonlyArray<{ slot: string; order: number }> | undefined,
  removedOrders: ReadonlySet<number>,
): Set<number> {
  const orders = new Set(shownOrders);
  for (const a of storedAssets ?? []) {
    if (a.slot === 'video' && !removedOrders.has(a.order)) orders.add(a.order);
  }
  return orders;
}

/** Lowest free `video` order (0..2), or null when all are taken. */
export function nextFreeVideoOrder(used: Set<number>): number | null {
  for (let order = 0; order < BLOCK_LIMITS.maxVideoAssets; order++) {
    if (!used.has(order)) return order;
  }
  return null;
}

/** Element fields for a video placed from a `video` asset: 240 wide, height from its aspect. */
export function videoElementFromAsset(order: number, size: { w: number; h: number } | null): Partial<CanvasElement> {
  const { w, h } = size && size.w > 0 && size.h > 0 ? size : FALLBACK_VIDEO_SIZE;
  const box = photoSizeForAspect(w, h);
  return {
    kind: 'video',
    label: `Video ${order + 1}`,
    videoAssetOrder: order,
    videoMode: 'autoplay',
    videoFit: 'cover',
    width: PHOTO_PLACE_WIDTH,
    heightPx: box.heightPx,
  };
}

/** Poster canvas size: at most 1280 wide, same aspect; null for an unreadable video size. */
export function posterSize(videoW: number, videoH: number): { width: number; height: number } | null {
  if (!Number.isFinite(videoW) || !Number.isFinite(videoH) || videoW <= 0 || videoH <= 0) return null;
  const scale = Math.min(1, POSTER_MAX_WIDTH / videoW);
  return { width: Math.round(videoW * scale), height: Math.max(1, Math.round(videoH * scale)) };
}

/** Frame time for the poster: 0.1 s, or half the clip when it is shorter. */
export function posterSeekTime(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return POSTER_SEEK_SECONDS;
  return Math.min(POSTER_SEEK_SECONDS, duration / 2);
}

function waitFor(video: HTMLVideoElement, event: 'loadedmetadata' | 'seeked'): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error(`video ${event} timed out`)), POSTER_TIMEOUT_MS);
    const onDone = () => finish();
    const onError = () => finish(new Error('video could not be decoded'));
    function finish(error?: Error) {
      window.clearTimeout(timer);
      video.removeEventListener(event, onDone);
      video.removeEventListener('error', onError);
      if (error) reject(error);
      else resolve();
    }
    video.addEventListener(event, onDone);
    video.addEventListener('error', onError);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * First-frame poster of a video file (DOM only): once its metadata is known, an off-DOM muted
 * video seeks to 0.1 s and, after `seeked` (the frame is decoded), is
 * drawn to a canvas, exported as WebP (JPEG where the browser cannot encode WebP), at most
 * 1280 px wide. Rejects when the video cannot be decoded.
 */
export async function capturePoster(file: File): Promise<{ poster: Blob; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    // Metadata gives the duration and frame size; seeking then decodes the frame we draw.
    // (`loadeddata` is not waited for: with preload limits some browsers never fire it.)
    const loaded = waitFor(video, 'loadedmetadata');
    video.src = url;
    await loaded;
    const seeked = waitFor(video, 'seeked');
    video.currentTime = posterSeekTime(video.duration);
    await seeked;
    const size = posterSize(video.videoWidth, video.videoHeight);
    if (!size) throw new Error('video has no frame size');
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d context unavailable');
    ctx.drawImage(video, 0, 0, size.width, size.height);
    for (const encoding of POSTER_ENCODINGS) {
      const poster = await canvasToBlob(canvas, encoding.type, encoding.quality);
      if (acceptablePoster(poster, encoding.type)) return { poster, ...size };
    }
    throw new Error('poster could not be encoded');
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
