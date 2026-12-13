/** HEIC/HEIF (iPhone) photos: detection and conversion to JPEG before the normal upload pipeline. */

const HEIC_TYPES = ['image/heic', 'image/heif'];

export function isHeicFile(file: { name: string; type: string }): boolean {
  const type = (file.type || '').toLowerCase();
  if (HEIC_TYPES.includes(type)) return true;
  if (type !== '' && type !== 'application/octet-stream') return false;
  return /\.(heic|heif)$/i.test(file.name || '');
}

/**
 * `heic-to` ships a current libheif, which decodes newer iPhone HEIC files (HDR gain map)
 * that older decoders reject. It touches `window`, so it is only imported when a HEIC file
 * is actually converted.
 */
async function defaultConvert(blob: Blob): Promise<Blob> {
  const { heicTo } = await import('heic-to');
  return heicTo({ blob, type: 'image/jpeg', quality: 0.9 });
}

export function convertHeicToJpeg(
  file: Blob,
  convert: (b: Blob) => Promise<Blob> = defaultConvert,
): Promise<Blob> {
  return convert(file);
}
