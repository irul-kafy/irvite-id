import type {
  ContentFieldDefinition,
  MediaSlotDefinition,
  TemplateDefinition,
} from '../templates/definitions';

/** The parts of Isi data, in the order a client fills them in. */
export const CONTENT_GROUPS = [
  'mempelai',
  'acara',
  'cerita',
  'galeri',
  'hadiah',
  'teks',
  'musik',
] as const;
export type ContentGroup = (typeof CONTENT_GROUPS)[number];

const FIELD_GROUPS: Record<string, ContentGroup> = {
  partnerOneName: 'mempelai',
  partnerTwoName: 'mempelai',
  partnerOneFullName: 'mempelai',
  partnerTwoFullName: 'mempelai',
  partnerOneFamily: 'mempelai',
  partnerTwoFamily: 'mempelai',
  timeZone: 'acara',
  ceremonies: 'acara',
  story: 'cerita',
  giftTitle: 'hadiah',
  giftMessage: 'hadiah',
  giftAccounts: 'hadiah',
};
const SLOT_GROUPS: Record<string, ContentGroup> = {
  bride: 'mempelai',
  groom: 'mempelai',
  story: 'cerita',
  qris: 'hadiah',
  'bg-music': 'musik',
};

export const groupOfField = (key: string): ContentGroup =>
  FIELD_GROUPS[key] ?? 'teks';
export const groupOfSlot = (slot: string): ContentGroup =>
  SLOT_GROUPS[slot] ?? 'galeri';

/** Templates each name the same field their own way; clients see one name. */
const LABELS: Record<string, string> = {
  partnerOneName: 'Nama panggilan mempelai wanita',
  partnerTwoName: 'Nama panggilan mempelai pria',
  partnerOneFullName: 'Nama lengkap mempelai wanita',
  partnerTwoFullName: 'Nama lengkap mempelai pria',
  partnerOneFamily: 'Orang tua mempelai wanita',
  partnerTwoFamily: 'Orang tua mempelai pria',
  timeZone: 'Zona waktu',
  ceremonies: 'Rangkaian acara',
  'ceremonies.title': 'Nama acara',
  'ceremonies.startDateTime': 'Waktu mulai',
  'ceremonies.endDateTime': 'Waktu selesai',
  'ceremonies.venue': 'Tempat acara',
  'ceremonies.address': 'Alamat',
  'ceremonies.mapsUrl': 'Link Google Maps',
  story: 'Kisah perjalanan',
  'story.year': 'Tahun',
  'story.title': 'Judul',
  'story.description': 'Cerita',
  giftTitle: 'Judul bagian hadiah',
  giftMessage: 'Pesan bagian hadiah',
  giftAccounts: 'Rekening hadiah',
  'giftAccounts.bankName': 'Bank atau dompet digital',
  'giftAccounts.accountNumber': 'Nomor rekening',
  'giftAccounts.accountHolder': 'Atas nama',
  openingGreeting: 'Salam pembuka',
  openingText: 'Teks pembuka',
  intro: 'Teks pembuka',
  quote: 'Ayat atau kutipan',
  statement: 'Kutipan',
  prayer: 'Doa',
  prayerSource: 'Sumber doa',
  closing: 'Teks penutup',
  closingMessage: 'Pesan penutup',
};
const SLOT_LABELS: Record<string, string> = {
  hero: 'Foto sampul',
  bride: 'Foto mempelai wanita',
  groom: 'Foto mempelai pria',
  story: 'Foto cerita',
  gallery: 'Galeri foto',
  closing: 'Foto penutup',
  qris: 'QRIS',
  'bg-music': 'Musik latar',
};

const relabel = (
  field: ContentFieldDefinition,
  parent = '',
): ContentFieldDefinition => ({
  ...field,
  label: LABELS[parent + field.key] ?? field.label,
  ...(field.fields && {
    fields: field.fields.map((child) => relabel(child, `${field.key}.`)),
  }),
});

export const fieldLabel = (key: string, definition?: TemplateDefinition) =>
  LABELS[key] ??
  definition?.contentFields.find((field) => field.key === key)?.label ??
  key;

export interface ContentGroupView {
  key: ContentGroup;
  fields: ContentFieldDefinition[];
  slots: MediaSlotDefinition[];
}

/** What a template lets a client fill in, group by group; empty groups are left out. */
export function contentGroupsOf(
  definition: TemplateDefinition | undefined,
): ContentGroupView[] {
  if (!definition) return [];
  return CONTENT_GROUPS.map((key) => ({
    key,
    fields: definition.contentFields
      .filter((field) => groupOfField(field.key) === key)
      .map((field) => relabel(field)),
    slots: definition.mediaSlots
      .filter((slot) => groupOfSlot(slot.key) === key)
      .map((slot) => ({ ...slot, label: SLOT_LABELS[slot.key] ?? slot.label })),
  })).filter(({ fields, slots }) => fields.length + slots.length > 0);
}

const GROUP_LABELS: Record<ContentGroup, string> = {
  mempelai: 'Mempelai',
  acara: 'Acara',
  cerita: 'Cerita',
  galeri: 'Galeri',
  hadiah: 'Hadiah',
  teks: 'Teks',
  musik: 'Musik',
};
const REASONS: [RegExp, (match: RegExpMatchArray) => string][] = [
  [/is required$|cannot be empty$/, () => 'wajib diisi'],
  [/maximum length of (\d+)$/, ([, max]) => `maksimal ${max} huruf`],
  [/maximum items of (\d+)$/, ([, max]) => `maksimal ${max}`],
  [/Google Maps HTTPS URL$/, () => 'harus link Google Maps'],
  [/HTTPS URL$/, () => 'harus link yang diawali https://'],
];

/** The content checks answer in developer terms; this is what a client reads. */
export function explainContentError(
  message: string,
  definition: TemplateDefinition,
  group: ContentGroup,
): string {
  if (/^Content exceeds/.test(message)) return 'Isi undangan terlalu panjang.';
  const [, key, index, child] =
    message.match(/(?:Field|in field) (\w+)(?:\[(\d+)\]\.(\w+))?/) ?? [];
  if (!key) return 'Isian belum bisa disimpan. Periksa lagi.';

  const name = child
    ? `${fieldLabel(key, definition)} ${Number(index) + 1}, ${LABELS[`${key}.${child}`] ?? child}`
    : fieldLabel(key, definition);
  const reason = REASONS.flatMap(([pattern, text]) => {
    const match = message.match(pattern);
    return match ? [text(match)] : [];
  })[0];
  const place = groupOfField(key);
  return `${place === group ? '' : `Bagian ${GROUP_LABELS[place]}: `}${name} ${reason ?? 'belum benar'}.`;
}
