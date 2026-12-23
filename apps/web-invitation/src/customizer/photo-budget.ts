export interface DraftPhoto {
  slot: string;
  dataUrl: string;
  order: number;
}

export type ReencodePhoto = (
  dataUrl: string,
  maxDimension: number,
  quality: number,
) => Promise<string>;

/**
 * All photos of a draft travel in one JSON request. Vercel refuses requests over 4.5 MB
 * and the API over 4 MB; this leaves room for the text of the invitation.
 */
export const DRAFT_PHOTO_BUDGET_CHARS = 3_600_000;

/** Tried in order until the photos fit: longest side in px, JPEG quality. */
const STEPS: ReadonlyArray<readonly [number, number]> = [
  [1600, 0.8],
  [1200, 0.76],
  [900, 0.72],
  [700, 0.66],
  [520, 0.6],
];

const totalChars = (photos: readonly DraftPhoto[]) =>
  photos.reduce((sum, photo) => sum + photo.dataUrl.length, 0);

/**
 * Shrinks photos step by step until together they fit the budget. Photos that already take
 * less than an equal share stay as they are, and so does the QRIS code: it has to scan.
 */
export async function fitPhotosToBudget(
  photos: readonly DraftPhoto[],
  reencode: ReencodePhoto,
  budget: number = DRAFT_PHOTO_BUDGET_CHARS,
): Promise<DraftPhoto[]> {
  let current = [...photos];
  const share = budget / Math.max(1, photos.length);
  for (const [maxDimension, quality] of STEPS) {
    if (totalChars(current) <= budget) break;
    current = await Promise.all(
      current.map(async (photo, index) => {
        if (photo.slot === 'qris' || photo.dataUrl.length <= share) return photo;
        // Always from the original, so quality is lost only once.
        const smaller = await reencode(photos[index].dataUrl, maxDimension, quality).catch(
          () => photo.dataUrl,
        );
        return smaller.length < photo.dataUrl.length ? { ...photo, dataUrl: smaller } : photo;
      }),
    );
  }
  return current;
}
