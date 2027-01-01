import { fitPhotosToBudget, type ReencodePhoto } from './photo-budget';
import type { ClientCustomizationState, CustomPhotoItem } from './template-customizer';

const TEXT_KEYS = [
  'partnerOneName',
  'partnerTwoName',
  'partnerOneFullName',
  'partnerTwoFullName',
  'partnerOneFamily',
  'partnerTwoFamily',
  'openingText',
  'quoteText',
  'prayerText',
  'prayerSource',
  'closingText',
] as const;

const PHOTO_KEYS = [
  'heroPhoto',
  'bridePhoto',
  'groomPhoto',
  'storyPhoto',
  'closingPhoto',
  'qrisPhoto',
] as const;

const TIME_ZONES: readonly ClientCustomizationState['timeZone'][] = [
  'Asia/Jakarta',
  'Asia/Makassar',
  'Asia/Jayapura',
];

/**
 * What is kept of a photo in a saved draft. blob: addresses die with the tab and
 * the uncropped original is too big for one request, so only the compressed copy
 * travels. Without the original there is no crop to undo, so isCropped goes too.
 * A photo with neither copy nor lasting address is dropped.
 */
function slimPhoto(photo: CustomPhotoItem): CustomPhotoItem | null {
  const dataUrl = photo.dataUrl || photo.originalDataUrl;
  if (!dataUrl && photo.previewUrl.startsWith('blob:')) return null;
  return {
    slot: photo.slot,
    previewUrl: dataUrl ? '' : photo.previewUrl,
    ...(dataUrl ? { dataUrl } : {}),
    ...(photo.fileName ? { fileName: photo.fileName } : {}),
    order: photo.order,
  };
}

/** The state to store: same shape, with photos small enough for one request. */
export async function packDraftState(
  state: ClientCustomizationState,
  reencode: ReencodePhoto,
): Promise<ClientCustomizationState> {
  const singles = PHOTO_KEYS.map((key) => {
    const photo = state[key];
    return photo ? slimPhoto(photo) : null;
  });
  const gallery = state.galleryPhotos
    .map(slimPhoto)
    .filter((photo): photo is CustomPhotoItem => photo !== null);

  const withData = [...singles, ...gallery].filter(
    (photo): photo is CustomPhotoItem => Boolean(photo?.dataUrl),
  );
  const fitted = await fitPhotosToBudget(
    withData.map((photo) => ({
      slot: photo.slot,
      dataUrl: photo.dataUrl as string,
      order: photo.order,
    })),
    reencode,
  );
  withData.forEach((photo, index) => {
    photo.dataUrl = fitted[index].dataUrl;
  });

  const packed: ClientCustomizationState = { ...state, galleryPhotos: gallery };
  PHOTO_KEYS.forEach((key, index) => {
    packed[key] = singles[index];
  });
  return packed;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Entries whose named fields are all text; other entries are ignored. */
function textRows<T>(value: unknown, required: readonly string[]): T[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (row) => isRecord(row) && required.every((field) => typeof row[field] === 'string'),
  ) as T[];
}

function restorePhoto(value: unknown): CustomPhotoItem | null {
  if (!isRecord(value) || typeof value.slot !== 'string') return null;
  const dataUrl =
    typeof value.dataUrl === 'string' && value.dataUrl.startsWith('data:image/')
      ? value.dataUrl
      : undefined;
  const address =
    typeof value.previewUrl === 'string' && value.previewUrl.startsWith('/')
      ? value.previewUrl
      : undefined;
  const previewUrl = dataUrl ?? address;
  if (!previewUrl) return null;
  return {
    slot: value.slot as CustomPhotoItem['slot'],
    previewUrl,
    ...(dataUrl ? { dataUrl } : {}),
    ...(typeof value.fileName === 'string' ? { fileName: value.fileName } : {}),
    order: typeof value.order === 'number' ? value.order : 0,
  };
}

/** A stored draft laid over the template's own content; anything unusable is ignored. */
export function restoreDraftState(
  defaults: ClientCustomizationState,
  stored: unknown,
): ClientCustomizationState {
  if (!isRecord(stored)) return defaults;
  const next: ClientCustomizationState = { ...defaults };

  for (const key of TEXT_KEYS) {
    const value = stored[key];
    if (typeof value === 'string') next[key] = value;
  }

  const timeZone = TIME_ZONES.find((zone) => zone === stored.timeZone);
  if (timeZone) next.timeZone = timeZone;

  const stories = textRows<ClientCustomizationState['stories'][number]>(stored.stories, [
    'year',
    'title',
    'description',
  ]);
  if (stories.length > 0) next.stories = stories;

  const ceremonies = textRows<ClientCustomizationState['ceremonies'][number]>(
    stored.ceremonies,
    ['title', 'startDateTime', 'endDateTime', 'venue', 'address', 'mapsUrl'],
  );
  if (ceremonies.length > 0) next.ceremonies = ceremonies;
  if (stored.eventDayChosen === true) next.eventDayChosen = true;
  if (typeof stored.eventDay === 'string' && /^20\d\d-\d\d-\d\d$/.test(stored.eventDay)) {
    next.eventDay = stored.eventDay;
  }

  if (Array.isArray(stored.giftAccounts)) {
    next.giftAccounts = textRows<ClientCustomizationState['giftAccounts'][number]>(
      stored.giftAccounts,
      ['bankName', 'accountNumber', 'accountHolder'],
    );
  }

  for (const key of PHOTO_KEYS) {
    const photo = restorePhoto(stored[key]);
    if (photo) next[key] = photo;
  }

  if (Array.isArray(stored.galleryPhotos)) {
    const gallery = stored.galleryPhotos
      .map(restorePhoto)
      .filter((photo): photo is CustomPhotoItem => photo !== null);
    if (gallery.length > 0) next.galleryPhotos = gallery;
  }

  return next;
}
