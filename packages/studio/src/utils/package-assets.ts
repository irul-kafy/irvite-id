import { CLIENT_PACKAGE_LIMITS, type PackageAssetSlot, type PackageManifest, type ParsedPackageAsset } from './template-package-contract';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';
import { BLOCK_LIMITS, type StudioBlock } from './studio-blocks';

export interface PackageSourceAsset {
  id?: string;
  slot: PackageAssetSlot;
  order: number;
  blob: Blob;
  name?: string;
  dirty?: boolean;
}

export interface OrderedPackageAsset extends ParsedPackageAsset {
  sourceAssetId?: string;
}

export interface PackageAssetDeclarations {
  manifestAssets: PackageManifest['assets'];
  /** Files in the exact sequence the API derives from the manifest (asset_<index>). */
  orderedAssets: OrderedPackageAsset[];
  /** Old order -> contiguous order (0..n-1). */
  imageOrderMap: Map<number, number>;
  ornamentOrderMap: Map<number, number>;
  videoOrderMap: Map<number, number>;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'audio/mpeg': 'mp3',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

const byOrder = (a: PackageSourceAsset, b: PackageSourceAsset) => a.order - b.order;

/**
 * Declares local assets in the package manifest and orders the files the way the API expects:
 * thumbnail, background, ornaments (by order), images (by order), music. Ornament and image
 * orders must equal their array position, so gaps are renumbered; use the returned maps with
 * remapConfigAssetOrders to keep config references pointing at the same files.
 */
export function buildPackageAssetDeclarations(assets: readonly PackageSourceAsset[]): PackageAssetDeclarations {
  const single = (slot: PackageAssetSlot) => assets.find((a) => a.slot === slot);
  const many = (slot: PackageAssetSlot) => assets.filter((a) => a.slot === slot).sort(byOrder);
  const ornaments = many('ornament');
  const images = many('image');
  const videos = many('video');
  const videoOrderMap = new Map(videos.map((a, i) => [a.order, i] as [number, number]));
  // The API pairs a poster with the video at the same ARRAY INDEX, so a gap cannot be declared.
  // Posters follow their video's new order; one whose video is gone is dropped, and so is any
  // poster after the first video that has none (losing a poster beats pairing the wrong video).
  const videoPosters = many('videoPoster')
    .flatMap((a) => (videoOrderMap.has(a.order) ? [{ asset: a, order: videoOrderMap.get(a.order) as number }] : []))
    .sort((x, y) => x.order - y.order)
    .filter((p, i) => p.order === i);

  const entries: Array<{ asset: PackageSourceAsset; order: number; path: string }> = [];
  const pathFor = (asset: PackageSourceAsset, base: string) => {
    const ext = EXTENSIONS[asset.blob.type] ?? 'bin';
    return `assets/${base}.${ext}`;
  };
  const thumbnail = assets.find((a) => a.slot === 'thumbnail' && a.order === 0);
  const thumbnailInner = assets.find((a) => a.slot === 'thumbnail' && a.order === 1);
  const background = single('background');
  const music = single('music');
  if (thumbnail) entries.push({ asset: thumbnail, order: 0, path: pathFor(thumbnail, 'thumbnail') });
  if (thumbnailInner) entries.push({ asset: thumbnailInner, order: 1, path: pathFor(thumbnailInner, 'thumbnail-inner') });
  if (background) entries.push({ asset: background, order: 0, path: pathFor(background, 'background') });
  ornaments.forEach((asset, order) => entries.push({ asset, order, path: pathFor(asset, `ornament-${order}`) }));
  images.forEach((asset, order) => entries.push({ asset, order, path: pathFor(asset, `image-${order}`) }));
  if (music) entries.push({ asset: music, order: 0, path: pathFor(music, 'music') });
  // The API derives the expected file sequence from the manifest: videos, then their posters, after music.
  videos.forEach((asset, order) => entries.push({ asset, order, path: pathFor(asset, `video-${order}`) }));
  videoPosters.forEach(({ asset, order }) => entries.push({ asset, order, path: pathFor(asset, `video-poster-${order}`) }));

  const orderedAssets: OrderedPackageAsset[] = entries.map(({ asset, order, path }, index) => ({
    fieldName: `asset_${index}`,
    slot: asset.slot,
    order,
    path,
    blob: asset.blob,
    ...(asset.id && !asset.dirty ? { sourceAssetId: asset.id } : {}),
  }));

  const pathsOf = (slot: PackageAssetSlot) => orderedAssets.filter((a) => a.slot === slot).map((a) => a.path);
  let manifestAssets: PackageManifest['assets'];
  if (orderedAssets.length > 0) {
    manifestAssets = {};
    if (thumbnail) {
      manifestAssets.thumbnail = orderedAssets.find((a) => a.slot === 'thumbnail' && a.order === 0)?.path;
    }
    if (thumbnailInner) {
      manifestAssets.thumbnailInner = orderedAssets.find((a) => a.slot === 'thumbnail' && a.order === 1)?.path;
    }
    if (background) manifestAssets.background = pathsOf('background')[0];
    if (ornaments.length) manifestAssets.ornaments = pathsOf('ornament');
    if (images.length) manifestAssets.images = pathsOf('image');
    if (music) manifestAssets.music = pathsOf('music')[0];
    if (videos.length) manifestAssets.videos = pathsOf('video');
    if (videoPosters.length) manifestAssets.videoPosters = pathsOf('videoPoster');
  }

  return {
    manifestAssets,
    orderedAssets,
    imageOrderMap: new Map(images.map((a, i) => [a.order, i])),
    ornamentOrderMap: new Map(ornaments.map((a, i) => [a.order, i])),
    videoOrderMap,
  };
}

type OrderRemap = (order: number) => number | undefined;

const identity: OrderRemap = (order) => order;

/**
 * Remap for one slot. When the slot is renumbered, an order missing from the map (its asset is
 * gone) returns undefined: keeping the old number could hit a renumbered asset, a wrong photo.
 */
function remapperFor(map: Map<number, number>): OrderRemap {
  const renumbered = [...map].some(([from, to]) => from !== to);
  return renumbered ? (order) => map.get(order) : identity;
}

function withOrder<T extends object, K extends keyof T>(obj: T, key: K, value: number | undefined): T {
  if (obj[key] === value) return obj;
  const next = { ...obj };
  if (value === undefined) delete next[key];
  else (next as Record<K, unknown>)[key] = value;
  return next;
}

/** Remapped sample orders in sequence, without dropped or duplicate ones; undefined when none remain. */
function remapSampleOrders(orders: readonly number[], image: OrderRemap): number[] | undefined {
  const mapped = [...new Set(orders.map(image).filter((o): o is number => o !== undefined))];
  return mapped.length > 0 ? mapped : undefined;
}

function remapElement(el: CanvasElement, image: OrderRemap, ornament: OrderRemap, video: OrderRemap): CanvasElement {
  let next = el;
  if (el.sampleImageOrders !== undefined) {
    const mapped = remapSampleOrders(el.sampleImageOrders, image);
    const unchanged =
      mapped !== undefined &&
      mapped.length === el.sampleImageOrders.length &&
      mapped.every((o, i) => o === el.sampleImageOrders?.[i]);
    if (!unchanged) {
      next = { ...next };
      if (mapped === undefined) delete next.sampleImageOrders;
      else next.sampleImageOrders = mapped;
    }
  }
  if (el.imageAssetOrder !== undefined) next = withOrder(next, 'imageAssetOrder', image(el.imageAssetOrder));
  if (el.assetOrder !== undefined) next = withOrder(next, 'assetOrder', ornament(el.assetOrder));
  if (el.videoAssetOrder !== undefined) next = withOrder(next, 'videoAssetOrder', video(el.videoAssetOrder));
  return next;
}

/**
 * Rewrites image/ornament order references after renumbering; references to assets that are
 * not in the package are cleared (animated layers dropped). Returns the input when no slot
 * was renumbered.
 */
export function remapConfigAssetOrders(
  config: TemplateConfigV1,
  imageMap: Map<number, number>,
  ornamentMap: Map<number, number>,
  videoMap: Map<number, number> = new Map(),
): TemplateConfigV1 {
  const image = remapperFor(imageMap);
  const ornament = remapperFor(ornamentMap);
  const video = remapperFor(videoMap);
  if (image === identity && ornament === identity && video === identity) return config;
  const next: TemplateConfigV1 = { ...config };
  if (config.canvasElements) {
    next.canvasElements = config.canvasElements.map((el) => remapElement(el, image, ornament, video));
  }
  if (config.animatedLayers) {
    next.animatedLayers = config.animatedLayers.flatMap((layer) => {
      const order = ornament(layer.assetOrder);
      if (order === undefined) return [];
      return [order === layer.assetOrder ? layer : { ...layer, assetOrder: order }];
    });
  }
  if (config.blocks) {
    next.blocks = config.blocks.map((block): StudioBlock => {
      let bg = block.background;
      if (bg && bg.imageAssetOrder !== undefined) bg = withOrder(bg, 'imageAssetOrder', image(bg.imageAssetOrder));
      if (bg && bg.videoAssetOrder !== undefined) bg = withOrder(bg, 'videoAssetOrder', video(bg.videoAssetOrder));
      return {
        ...block,
        background: bg,
        elements: block.elements.map((el) => remapElement(el, image, ornament, video)),
      };
    });
  }
  return next;
}

const API_ERROR_MESSAGES: Array<[RegExp, string]> = [
  [/must match the manifest declarations|declared exactly once|metadata entries must match|undeclared asset/i,
    'Aset yang diunggah tidak cocok dengan paket. Coba simpan lagi.'],
  [/themeCode is already used/i, 'Kode template sudah dipakai template lain. Gunakan kode lain.'],
  [/built-in theme codes are reserved/i, 'Kode template bawaan sistem tidak boleh dipakai. Gunakan kode lain.'],
  [/assets exceed .*(in total|package limit)|upload exceeds .* in total/i, 'Total aset template maksimal 150 MB.'],
  [/could not verify stored asset sizes/i, 'Ukuran aset tersimpan belum dapat diperiksa. Coba lagi sebentar lagi.'],
  [/^video asset exceeds its size limit/i, 'Ukuran video maksimal 30 MB.'],
  [/at most \d+ videos|^video order must be between/i, 'Maksimal 3 video per template.'],
  [/^video only accepts/i, 'Format video harus MP4 atau WebM.'],
  [/asset exceeds its size limit|file too large|upload exceeds \d+ ?MB limit/i,
    'Ukuran salah satu aset melebihi batas (foto 5 MB, video 30 MB, musik 10 MB).'],
  [/manifest\.json exceeds|configuration exceeds|field value too long|payload too large|request entity too large/i,
    'Desain terlalu besar untuk disimpan (maks 256 KB). Kurangi elemen atau bagian.'],
  [/requires TEMPLATE_STUDIO_V2/i,
    'Tata letak Bagian belum diaktifkan di server (TEMPLATE_STUDIO_V2). Hubungi admin teknis.'],
  [/import is in progress/i, 'Impor template lain sedang berjalan. Periksa katalog sebelum mencoba lagi.'],
  [/asset update for this template is in progress/i,
    'Perubahan aset lain pada template ini sedang berjalan. Muat ulang halaman sebelum mencoba lagi.'],
  [/uploaded file content does not match declared type/i, 'Isi file tidak sesuai jenisnya. Pilih file lain.'],
  [/upload is temporarily unavailable/i, 'Unggahan sedang tidak tersedia. Hubungi admin.'],
  [/storage is temporarily unavailable/i, 'Penyimpanan sedang tidak dapat dihubungi. Coba simpan lagi sebentar lagi.'],
  [/package metadata exceeds its size limit/i,
    'Data paket terlalu besar untuk disimpan. Kurangi elemen, bagian, atau jumlah aset.'],
  [/unrecognized asset file signature|only accepts|music slot only/i,
    'Format aset tidak didukung. Gunakan PNG, JPG, atau WebP untuk foto dan MP3 untuk musik.'],
  [/too many asset files|at most \d+ assets|too many files/i, 'Terlalu banyak aset dalam satu penyimpanan.'],
  [/content-length/i, 'Ukuran unggahan tidak diketahui oleh server. Coba simpan lagi.'],
  [/upload timed out/i,
    'Unggahan terlalu lama. Template mungkin sudah tersimpan: periksa daftar template sebelum mencoba lagi.'],
  [/can be used only once/i, 'Ada widget yang dipakai lebih dari sekali. Setiap widget hanya boleh dipakai satu kali.'],
  [/upload ticket is invalid or expired/i, 'Sesi unggah kedaluwarsa. Simpan lagi.'],
  [/uploaded file was not found in storage/i, 'File belum sampai ke penyimpanan. Simpan lagi.'],
  [/source asset not found/i, 'Aset template asal sudah tidak ada. Muat ulang lalu duplikat lagi.'],
];

/**
 * Indonesian message for known API errors. Unknown (usually English) API text is never shown:
 * it goes to the console and the caller's Indonesian fallback is returned.
 */
export function friendlyPackageError(raw: unknown, fallback: string): string {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const text = Array.isArray(raw) ? raw.join('; ') : typeof raw === 'string' ? raw : '';
  for (const [pattern, message] of API_ERROR_MESSAGES) {
    if (pattern.test(text)) return message;
  }
  console.error('[studio] unmapped API error', raw);
  return fallback;
}

/** Legacy (non-blocks) configs keep the API's original 64 KB limit. */
export const LEGACY_CONFIG_MAX_BYTES = 65536;

/**
 * Same size rule as the API's validateTemplateConfig (UTF-8 bytes of the JSON config):
 * 256 KB for blocks, 64 KB for legacy. Returns an Indonesian message, or null when it fits.
 */
export function configSizeError(config: TemplateConfigV1): string | null {
  const max = config.layoutMode === 'blocks' ? BLOCK_LIMITS.maxConfigBytesBlocks : LEGACY_CONFIG_MAX_BYTES;
  const bytes = new TextEncoder().encode(JSON.stringify(config)).byteLength;
  if (bytes <= max) return null;
  return `Desain terlalu besar untuk disimpan (maks ${max / 1024} KB). Kurangi elemen atau bagian.`;
}

/** Blob bytes of one non-video upload request (the asset proxy route allows 36 MB per request). */
export const UPLOAD_REQUEST_BUDGET_BYTES = 30 * 1024 * 1024;

/**
 * Splits dirty assets into upload requests that fit the 36 MB asset route: every video goes
 * alone with its poster (same order); the other assets are batched up to 30 MB per request.
 */
export function planAssetUploads<T extends { slot: string; order: number; blob: Blob }>(dirty: readonly T[]): T[][] {
  const videos = dirty.filter((a) => a.slot === 'video').sort((a, b) => a.order - b.order);
  const videoOrders = new Set(videos.map((a) => a.order));
  const rest = dirty.filter((a) => a.slot !== 'video' && !(a.slot === 'videoPoster' && videoOrders.has(a.order)));
  const requests: T[][] = [];
  let batch: T[] = [];
  let batchBytes = 0;
  for (const asset of rest) {
    if (batch.length > 0 && batchBytes + asset.blob.size > UPLOAD_REQUEST_BUDGET_BYTES) {
      requests.push(batch);
      batch = [];
      batchBytes = 0;
    }
    batch.push(asset);
    batchBytes += asset.blob.size;
  }
  if (batch.length > 0) requests.push(batch);
  for (const video of videos) {
    const poster = dirty.find((a) => a.slot === 'videoPoster' && a.order === video.order);
    requests.push(poster ? [video, poster] : [video]);
  }
  return requests;
}

/** Blocks a save the API would reject: the package (and asset upload) total is 150 MB. */
export function packageAssetTotalError(assets: ReadonlyArray<{ blob: Blob }>): string | null {
  const total = assets.reduce((sum, a) => sum + a.blob.size, 0);
  const max = CLIENT_PACKAGE_LIMITS.totalAssetBytes;
  if (total <= max) return null;
  const mb = (bytes: number) => Math.ceil(bytes / (1024 * 1024));
  return `Total aset ${mb(total)} MB melebihi batas ${mb(max)} MB. Hapus beberapa foto atau ganti dengan ukuran lebih kecil sebelum menyimpan.`;
}
