const LONGEST_SIDE = 2000;
/** Above this a photo is stored smaller; the server takes at most 4.5 MB in one request. */
const MAX_BYTES = 4 * 1024 * 1024;
const KEEP_BYTES = 1.5 * 1024 * 1024;
const WEB_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function photoSize(width: number, height: number, longest = LONGEST_SIDE): [number, number] {
  const scale = Math.min(1, longest / Math.max(width, height, 1));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

async function readImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A photo from a phone, made small enough to upload. Throws when the browser cannot read it. */
export async function preparePhoto(file: File): Promise<File> {
  const image = await readImage(file);
  const [width, height] = photoSize(image.naturalWidth, image.naturalHeight);
  if (WEB_TYPES.includes(file.type) && file.size <= KEEP_BYTES && width === image.naturalWidth) return file;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('no canvas');
  // JPEG has no transparency; without this it would turn black.
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, width, height);
  pen.drawImage(image, 0, 0, width, height);
  for (const quality of [0.88, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= MAX_BYTES) {
      return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'foto'}.jpg`, { type: 'image/jpeg' });
    }
  }
  throw new Error('too big');
}
