/**
 * Photo compression before upload (studio Aset panel and catalog thumbnail).
 * Phone photos are often 3–5 MB; re-encoding them keeps 24 photos well inside the 150 MB
 * package and preview budgets. WebP keeps PNG transparency, so PNGs are re-encoded too.
 */
export const IMAGE_COMPRESSION = {
  maxEdge: 1600,
  quality: 0.85,
  /** Files at or below this size are never decoded or re-encoded. */
  skipBelowBytes: 300 * 1024,
  /** Within maxEdge, re-encode only above this size. */
  reencodeAboveBytes: 1024 * 1024,
} as const;

const COMPRESSIBLE = ['image/png', 'image/jpeg', 'image/webp'];

export interface ImageCompressionPlan {
  width: number;
  height: number;
  type: 'image/webp';
  quality: number;
}

/** Cheap pre-check without decoding the file. */
export function shouldTryCompress(file: { type: string; size: number }): boolean {
  return COMPRESSIBLE.includes(file.type) && file.size > IMAGE_COMPRESSION.skipBelowBytes;
}

/** Target size/encoding for a decoded image, or null to keep the original file. */
export function planImageCompression(
  file: { type: string; size: number },
  dims: { width: number; height: number },
): ImageCompressionPlan | null {
  if (!shouldTryCompress(file)) return null;
  const { width, height } = dims;
  if (!(width > 0) || !(height > 0)) return null;
  const longEdge = Math.max(width, height);
  if (longEdge <= IMAGE_COMPRESSION.maxEdge && file.size <= IMAGE_COMPRESSION.reencodeAboveBytes) return null;
  const scale = Math.min(1, IMAGE_COMPRESSION.maxEdge / longEdge);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    type: 'image/webp',
    quality: IMAGE_COMPRESSION.quality,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function loadImage(file: Blob): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Browser-only: resize/re-encode per planImageCompression. Returns the original file when
 * there is nothing to gain, decoding fails, or the result is not smaller.
 */
export async function compressImageForUpload(file: File): Promise<Blob> {
  if (!shouldTryCompress(file) || typeof document === 'undefined') return file;
  const img = await loadImage(file);
  if (!img) return file;
  const plan = planImageCompression(file, { width: img.naturalWidth, height: img.naturalHeight });
  if (!plan) return file;
  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(img, 0, 0, plan.width, plan.height);
  let blob = await canvasToBlob(canvas, plan.type, plan.quality);
  // Browsers without WebP encoding fall back to PNG; opaque sources can use JPEG instead.
  if (blob && blob.type !== plan.type && file.type !== 'image/png') {
    blob = await canvasToBlob(canvas, 'image/jpeg', plan.quality);
  }
  return blob && blob.size < file.size && COMPRESSIBLE.includes(blob.type) ? blob : file;
}
