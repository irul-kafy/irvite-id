import { TemplateDefinition } from './template-definition.types';
import { CLASSIC_LETTER_DEFINITION } from './classic-letter.definition';
import { VELVET_LETTER_DEFINITION } from './velvet-letter.definition';
import { SEKAR_KEDATON_DEFINITION } from './sekar-kedaton.definition';
import { OPALINE_NOCTURNE_DEFINITION } from './opaline-nocturne.definition';
import { AETHERIA_DEFINITION } from './aetheria.definition';
import { RANAH_CINTA_DEFINITION } from './ranah-cinta.definition';
import { SWARGA_DEWATA_DEFINITION } from './swarga-dewata.definition';
import { ROYAL_VELVET_DEFINITION } from './royal-velvet.definition';

export const IVORY_GARDEN_DEFINITION: TemplateDefinition = {
  themeCode: 'IVORY_GARDEN',
  schemaVersion: 1,
  contentFields: [
    {
      key: 'partnerOneName',
      label: 'Nama Pasangan 1',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'partnerTwoName',
      label: 'Nama Pasangan 2',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'partnerOneParents',
      label: 'Orang Tua Pasangan 1',
      type: 'text',
      maxLength: 250,
    },
    {
      key: 'partnerTwoParents',
      label: 'Orang Tua Pasangan 2',
      type: 'text',
      maxLength: 250,
    },
    {
      key: 'openingText',
      label: 'Teks Pembuka',
      type: 'textarea',
      maxLength: 2000,
    },
    {
      key: 'prayerText',
      label: 'Teks Doa / Ayat',
      type: 'textarea',
      maxLength: 2000,
    },
    {
      key: 'prayerSource',
      label: 'Sumber Doa / Surat',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'closingText',
      label: 'Teks Penutup',
      type: 'textarea',
      maxLength: 2000,
    },
    {
      key: 'timeZone',
      label: 'Zona Waktu',
      type: 'select',
      options: [
        { label: 'WIB', value: 'Asia/Jakarta' },
        { label: 'WITA', value: 'Asia/Makassar' },
        { label: 'WIT', value: 'Asia/Jayapura' },
      ],
    },
    {
      key: 'ceremonies',
      label: 'Rangkaian Acara',
      type: 'repeater',
      maxItems: 2,
      fields: [
        {
          key: 'title',
          label: 'Nama Acara',
          type: 'text',
          required: true,
          maxLength: 80,
        },
        {
          key: 'dateTime',
          label: 'Waktu Pelaksanaan',
          type: 'datetime',
          required: true,
        },
        {
          key: 'venue',
          label: 'Tempat Acara',
          type: 'text',
          required: true,
          maxLength: 255,
        },
        {
          key: 'address',
          label: 'Alamat Acara',
          type: 'textarea',
          required: true,
          maxLength: 1000,
        },
        {
          key: 'mapsUrl',
          label: 'Tautan Google Maps',
          type: 'url',
          urlPolicy: 'google-maps',
          maxLength: 2048,
        },
      ],
    },
    {
      key: 'giftAccounts',
      label: 'Rekening Hadiah',
      type: 'repeater',
      maxItems: 3,
      fields: [
        {
          key: 'bankName',
          label: 'Nama Bank',
          type: 'text',
          required: true,
          maxLength: 100,
        },
        {
          key: 'accountNumber',
          label: 'Nomor Rekening',
          type: 'text',
          required: true,
          maxLength: 50,
        },
        {
          key: 'accountHolderName',
          label: 'Nama Pemilik Rekening',
          type: 'text',
          required: true,
          maxLength: 120,
        },
      ],
    },
    { key: 'giftTitle', label: 'Judul Hadiah', type: 'text', maxLength: 80 },
    {
      key: 'giftMessage',
      label: 'Pesan Hadiah',
      type: 'textarea',
      maxLength: 1000,
    },
    {
      key: 'mapsUrl',
      label: 'Tautan Google Maps Utama',
      type: 'url',
      urlPolicy: 'google-maps',
      maxLength: 2048,
    },
  ],
  mediaSlots: [
    {
      key: 'hero',
      label: 'Foto Utama',
      mediaType: 'PHOTO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 5 * 1024 * 1024,
    },
    {
      key: 'gallery',
      label: 'Galeri Foto',
      mediaType: 'PHOTO',
      multiple: true,
      maxItems: 6,
      maxSizeBytes: 5 * 1024 * 1024,
    },
    {
      key: 'bg-music',
      label: 'Musik Latar',
      mediaType: 'AUDIO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 10 * 1024 * 1024,
    },
  ],
};

export const SERENE_GARDEN_DEFINITION: TemplateDefinition = {
  themeCode: 'SERENE_GARDEN',
  schemaVersion: 1,
  contentFields: [
    {
      key: 'partnerOneName',
      label: 'Nama Pasangan 1',
      type: 'text',
      required: true,
      maxLength: 50,
    },
    {
      key: 'partnerTwoName',
      label: 'Nama Pasangan 2',
      type: 'text',
      required: true,
      maxLength: 50,
    },
    {
      key: 'partnerOneFullName',
      label: 'Nama Lengkap Pasangan 1',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'partnerTwoFullName',
      label: 'Nama Lengkap Pasangan 2',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'partnerOneParents',
      label: 'Orang Tua / Keluarga Pasangan 1',
      type: 'textarea',
      maxLength: 300,
    },
    {
      key: 'partnerTwoParents',
      label: 'Orang Tua / Keluarga Pasangan 2',
      type: 'textarea',
      maxLength: 300,
    },
    {
      key: 'openingText',
      label: 'Teks Pembuka / Pengantar',
      type: 'textarea',
      maxLength: 1500,
    },
    {
      key: 'prayerText',
      label: 'Teks Doa',
      type: 'textarea',
      maxLength: 2000,
    },
    {
      key: 'closingText',
      label: 'Teks Penutup',
      type: 'textarea',
      maxLength: 1200,
    },
    {
      key: 'timeZone',
      label: 'Zona Waktu',
      type: 'select',
      required: true,
      options: [
        { label: 'WIB', value: 'Asia/Jakarta' },
        { label: 'WITA', value: 'Asia/Makassar' },
        { label: 'WIT', value: 'Asia/Jayapura' },
      ],
    },
    {
      key: 'ceremonies',
      label: 'Rangkaian Acara',
      type: 'repeater',
      maxItems: 2,
      fields: [
        {
          key: 'title',
          label: 'Nama Acara',
          type: 'text',
          required: true,
          maxLength: 60,
        },
        {
          key: 'startDateTime',
          label: 'Waktu Mulai',
          type: 'datetime',
          required: true,
        },
        {
          key: 'endDateTime',
          label: 'Waktu Selesai',
          type: 'datetime',
        },
        {
          key: 'venue',
          label: 'Tempat Acara',
          type: 'text',
          required: true,
          maxLength: 150,
        },
        {
          key: 'address',
          label: 'Alamat Acara',
          type: 'textarea',
          maxLength: 500,
        },
        {
          key: 'mapsUrl',
          label: 'Tautan Google Maps',
          type: 'url',
          urlPolicy: 'google-maps',
          maxLength: 2048,
        },
      ],
    },
    {
      key: 'giftTitle',
      label: 'Judul Hadiah',
      type: 'text',
      maxLength: 60,
    },
    {
      key: 'giftMessage',
      label: 'Pesan Hadiah',
      type: 'textarea',
      maxLength: 1000,
    },
    {
      key: 'giftAccounts',
      label: 'Rekening Hadiah',
      type: 'repeater',
      maxItems: 3,
      fields: [
        {
          key: 'bankName',
          label: 'Nama Bank',
          type: 'text',
          required: true,
          maxLength: 100,
        },
        {
          key: 'accountNumber',
          label: 'Nomor Rekening',
          type: 'text',
          required: true,
          maxLength: 50,
        },
        {
          key: 'accountHolderName',
          label: 'Nama Pemilik Rekening',
          type: 'text',
          required: true,
          maxLength: 120,
        },
      ],
    },
  ],
  mediaSlots: [
    {
      key: 'partner-one-photo',
      label: 'Foto Mempelai 1',
      mediaType: 'PHOTO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 5 * 1024 * 1024,
    },
    {
      key: 'partner-two-photo',
      label: 'Foto Mempelai 2',
      mediaType: 'PHOTO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 5 * 1024 * 1024,
    },
  ],
};

export const SUNDA_PUSPA_DEFINITION: TemplateDefinition = {
  themeCode: 'SUNDA_PUSPA',
  schemaVersion: 1,
  contentFields: [
    {
      key: 'partnerOneName',
      label: 'Nama Pasangan 1',
      type: 'text',
      required: true,
      maxLength: 50,
    },
    {
      key: 'partnerTwoName',
      label: 'Nama Pasangan 2',
      type: 'text',
      required: true,
      maxLength: 50,
    },
    {
      key: 'partnerOneFullName',
      label: 'Nama Lengkap Pasangan 1',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'partnerTwoFullName',
      label: 'Nama Lengkap Pasangan 2',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'partnerOneParents',
      label: 'Orang Tua / Keluarga Pasangan 1',
      type: 'textarea',
      maxLength: 300,
    },
    {
      key: 'partnerTwoParents',
      label: 'Orang Tua / Keluarga Pasangan 2',
      type: 'textarea',
      maxLength: 300,
    },
    {
      key: 'coupleGreeting',
      label: 'Salam / Pesan Pasangan',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'openingText',
      label: 'Teks Pembuka / Pengantar',
      type: 'textarea',
      maxLength: 1500,
    },
    {
      key: 'prayerText',
      label: 'Teks Doa / Ayat',
      type: 'textarea',
      maxLength: 1500,
    },
    {
      key: 'prayerSource',
      label: 'Sumber Doa / Surat',
      type: 'text',
      maxLength: 120,
    },
    {
      key: 'closingText',
      label: 'Teks Penutup',
      type: 'textarea',
      maxLength: 1500,
    },
    {
      key: 'timeZone',
      label: 'Zona Waktu',
      type: 'select',
      required: true,
      options: [
        { label: 'WIB', value: 'Asia/Jakarta' },
        { label: 'WITA', value: 'Asia/Makassar' },
        { label: 'WIT', value: 'Asia/Jayapura' },
      ],
    },
    {
      key: 'ceremonies',
      label: 'Rangkaian Acara',
      type: 'repeater',
      maxItems: 2,
      fields: [
        {
          key: 'title',
          label: 'Nama Acara',
          type: 'text',
          required: true,
          maxLength: 80,
        },
        {
          key: 'startDateTime',
          label: 'Waktu Mulai',
          type: 'datetime',
          required: true,
        },
        {
          key: 'endDateTime',
          label: 'Waktu Selesai',
          type: 'datetime',
        },
        {
          key: 'venue',
          label: 'Tempat Acara',
          type: 'text',
          required: true,
          maxLength: 255,
        },
        {
          key: 'address',
          label: 'Alamat Acara',
          type: 'textarea',
          maxLength: 500,
        },
        {
          key: 'mapsUrl',
          label: 'Tautan Google Maps',
          type: 'url',
          urlPolicy: 'google-maps',
          maxLength: 2048,
        },
      ],
    },
    {
      key: 'story',
      label: 'Cerita Kisah Cinta',
      type: 'repeater',
      maxItems: 5,
      fields: [
        {
          key: 'year',
          label: 'Tahun / Waktu',
          type: 'text',
          required: true,
          maxLength: 20,
        },
        {
          key: 'title',
          label: 'Judul Cerita',
          type: 'text',
          required: true,
          maxLength: 100,
        },
        {
          key: 'text',
          label: 'Isi Cerita',
          type: 'textarea',
          required: true,
          maxLength: 500,
        },
      ],
    },
  ],
  mediaSlots: [
    {
      key: 'couple-photo',
      label: 'Foto Bersama Pasangan',
      mediaType: 'PHOTO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 5 * 1024 * 1024,
    },
    {
      key: 'gallery',
      label: 'Galeri Foto',
      mediaType: 'PHOTO',
      multiple: true,
      maxItems: 2,
      maxSizeBytes: 5 * 1024 * 1024,
    },
    {
      key: 'bg-music',
      label: 'Musik Latar',
      mediaType: 'AUDIO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 10 * 1024 * 1024,
    },
  ],
};

const builtInDefinitions: Record<string, TemplateDefinition> = {
  IVORY_GARDEN: IVORY_GARDEN_DEFINITION,
  SERENE_GARDEN: SERENE_GARDEN_DEFINITION,
  SUNDA_PUSPA: SUNDA_PUSPA_DEFINITION,
  CLASSIC_LETTER: CLASSIC_LETTER_DEFINITION,
  VELVET_LETTER: VELVET_LETTER_DEFINITION,
  SEKAR_KEDATON: SEKAR_KEDATON_DEFINITION,
  OPALINE_NOCTURNE: OPALINE_NOCTURNE_DEFINITION,
  AETHERIA: AETHERIA_DEFINITION,
  RANAH_CINTA: RANAH_CINTA_DEFINITION,
  SWARGA_DEWATA: SWARGA_DEWATA_DEFINITION,
  ROYAL_VELVET: ROYAL_VELVET_DEFINITION,
};

const customDefinitions: Record<string, TemplateDefinition> = {};

/** Every studio template (renderer GENERIC) takes the same content: Aetheria's fields and limits. */
export const GENERIC_TEMPLATE_DEFINITION: TemplateDefinition = {
  themeCode: 'GENERIC',
  schemaVersion: 1,
  contentFields: AETHERIA_DEFINITION.contentFields.map((field) =>
    // Empty means Asia/Jakarta
    field.key === 'timeZone' ? { ...field, required: false } : field,
  ),
  mediaSlots: [
    {
      key: 'hero',
      label: 'Foto Utama',
      mediaType: 'PHOTO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 5 * 1024 * 1024,
    },
    {
      key: 'gallery',
      label: 'Galeri Foto',
      mediaType: 'PHOTO',
      multiple: true,
      maxItems: 24,
      maxSizeBytes: 5 * 1024 * 1024,
    },
    {
      key: 'qris',
      label: 'Barcode QRIS Amplop Digital (Opsional)',
      mediaType: 'PHOTO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 5 * 1024 * 1024,
    },
    {
      key: 'bg-music',
      label: 'Musik Latar',
      mediaType: 'AUDIO',
      multiple: false,
      maxItems: 1,
      maxSizeBytes: 10 * 1024 * 1024,
    },
  ],
};

export function getTemplateDefinition(
  themeCode: string | null | undefined,
): TemplateDefinition | undefined {
  if (!themeCode) return undefined;
  const upper = themeCode.trim().toUpperCase();
  return customDefinitions[upper] || builtInDefinitions[upper];
}

export type TemplateRef = { themeCode: string; renderer?: string | null };

/**
 * The definition an event's content and media follow. Studio templates carry any
 * theme code, so the renderer decides for them; coded templates go by theme code.
 */
export function resolveTemplateDefinition(
  template: TemplateRef | string | null | undefined,
): TemplateDefinition | undefined {
  if (!template) return undefined;
  if (typeof template === 'string') return getTemplateDefinition(template);
  return template.renderer === 'GENERIC'
    ? GENERIC_TEMPLATE_DEFINITION
    : getTemplateDefinition(template.themeCode);
}

export function hasTemplateDefinition(
  themeCode: string | null | undefined,
): boolean {
  return getTemplateDefinition(themeCode) !== undefined;
}

export function registerTemplateDefinition(
  definition: TemplateDefinition,
): void {
  const upper = definition.themeCode.trim().toUpperCase();
  customDefinitions[upper] = definition;
}

export function clearCustomTemplateDefinitions(): void {
  for (const key of Object.keys(customDefinitions)) {
    delete customDefinitions[key];
  }
}

export function getAllTemplateDefinitions(): TemplateDefinition[] {
  return [
    ...Object.values(builtInDefinitions),
    ...Object.values(customDefinitions),
  ];
}

export { CLASSIC_LETTER_DEFINITION } from './classic-letter.definition';
export { VELVET_LETTER_DEFINITION } from './velvet-letter.definition';
export { SEKAR_KEDATON_DEFINITION } from './sekar-kedaton.definition';
export { OPALINE_NOCTURNE_DEFINITION } from './opaline-nocturne.definition';
export { AETHERIA_DEFINITION } from './aetheria.definition';
export { RANAH_CINTA_DEFINITION } from './ranah-cinta.definition';
export { SWARGA_DEWATA_DEFINITION } from './swarga-dewata.definition';
export { ROYAL_VELVET_DEFINITION } from './royal-velvet.definition';
