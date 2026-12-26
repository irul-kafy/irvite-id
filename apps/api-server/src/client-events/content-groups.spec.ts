import {
  AETHERIA_DEFINITION,
  resolveTemplateDefinition,
  type TemplateDefinition,
} from '../templates/definitions';
import {
  contentGroupsOf,
  explainContentError,
  groupOfField,
  groupOfSlot,
} from './content-groups';

const THEMES = [
  'SEKAR_KEDATON',
  'OPALINE_NOCTURNE',
  'AETHERIA',
  'RANAH_CINTA',
  'SWARGA_DEWATA',
  'ROYAL_VELVET',
];

describe('the groups of Isi data', () => {
  it.each(THEMES)('%s: every field and photo place has one group', (theme) => {
    const definition = resolveTemplateDefinition(theme) as TemplateDefinition;
    const groups = contentGroupsOf(definition);

    expect(groups.flatMap((g) => g.fields.map((f) => f.key)).sort()).toEqual(
      definition.contentFields.map((f) => f.key).sort(),
    );
    expect(groups.flatMap((g) => g.slots.map((s) => s.key)).sort()).toEqual(
      definition.mediaSlots.map((s) => s.key).sort(),
    );
    expect(groups[0].key).toBe('mempelai');
    expect(groups.every((g) => g.fields.length + g.slots.length > 0)).toBe(
      true,
    );
  });

  it('sorts what a client looks for together', () => {
    expect(groupOfField('partnerTwoFamily')).toBe('mempelai');
    expect(groupOfField('timeZone')).toBe('acara');
    expect(groupOfField('story')).toBe('cerita');
    expect(groupOfField('giftMessage')).toBe('hadiah');
    expect(groupOfField('prayerSource')).toBe('teks');
    expect(groupOfSlot('bride')).toBe('mempelai');
    expect(groupOfSlot('story')).toBe('cerita');
    expect(groupOfSlot('hero')).toBe('galeri');
    expect(groupOfSlot('qris')).toBe('hadiah');
    expect(groupOfSlot('bg-music')).toBe('musik');
  });

  it('names fields the same way for every template', () => {
    const [mempelai] = contentGroupsOf(AETHERIA_DEFINITION);
    expect(mempelai.fields[0].label).toBe('Nama panggilan mempelai wanita');
  });

  it.each([
    [
      'Field ceremonies[1].venue cannot be empty',
      'Rangkaian acara 2, Tempat acara wajib diisi.',
    ],
    [
      'Field statement exceeds maximum length of 500',
      'Kutipan maksimal 500 huruf.',
    ],
    [
      'Field giftAccounts exceeds maximum items of 4',
      'Rekening hadiah maksimal 4.',
    ],
    [
      'Field ceremonies[0].mapsUrl must be a valid Google Maps HTTPS URL',
      'Rangkaian acara 1, Link Google Maps harus link Google Maps.',
    ],
    [
      'Field ceremonies[0].startDateTime must be a valid ISO date string',
      'Rangkaian acara 1, Waktu mulai belum benar.',
    ],
    [
      'Content exceeds maximum allowed size of 64 KiB',
      'Isi undangan terlalu panjang.',
    ],
    ['Sesuatu yang lain', 'Isian belum bisa disimpan. Periksa lagi.'],
  ])('explains "%s"', (message, readable) => {
    expect(explainContentError(message, AETHERIA_DEFINITION, 'acara')).toMatch(
      readable,
    );
  });

  it('says where to go when the mistake is in another group', () => {
    expect(
      explainContentError(
        'Field ceremonies[0].address is required',
        AETHERIA_DEFINITION,
        'teks',
      ),
    ).toBe('Bagian Acara: Rangkaian acara 1, Alamat wajib diisi.');
  });
});
