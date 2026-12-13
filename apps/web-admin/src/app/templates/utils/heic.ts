/** HEIC/HEIF (iPhone) photos: detection and conversion to JPEG before the normal upload pipeline. */

const HEIC_TYPES = ['image/heic', 'image/heif'];

export function isHeicFile(file: { name: string; type: string }): boolean {
  const type = (file.type || '').toLowerCase();
  if (HEIC_TYPES.includes(type)) return true;
  if (type !== '' && type !== 'application/octet-stream') return false;
  return /\.(heic|heif)$/i.test(file.name || '');
}

/** `heic2any` touches `window`, so it is only imported when a HEIC file is actually converted. */
async function defaultConvert(blob: Blob): Promise<Blob> {
  const { default: heic2any } = await import('heic2any');
  const out = await heic2any({ blob, toType: 'image/jpeg', quality: 0.9 });
  const first = Array.isArray(out) ? out[0] : out;
  if (!first) throw new Error('HEIC conversion returned nothing');
  return first;
}

export function convertHeicToJpeg(
  file: Blob,
  convert: (b: Blob) => Promise<Blob> = defaultConvert,
): Promise<Blob> {
  return convert(file);
}
