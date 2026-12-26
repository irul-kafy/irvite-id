import {
  resolveTemplateDefinition,
  validateEventContent,
} from '../templates/definitions';
import { convertContent } from './convert-content';

const convert = (
  content: Record<string, unknown>,
  from: string,
  to: string,
) => {
  const target = resolveTemplateDefinition(to);
  if (!target) throw new Error(to);
  const result = convertContent(
    content,
    resolveTemplateDefinition(from),
    target,
  );
  // Whatever comes out must be accepted by the new template.
  expect(() => validateEventContent(result.content, to)).not.toThrow();
  return result;
};
const names = {
  partnerOneName: 'Rina',
  partnerTwoName: 'Bagas',
  timeZone: 'Asia/Makassar',
};
const ceremony = {
  title: 'Akad',
  startDateTime: '2027-05-01T08:00',
  venue: 'Masjid Raya',
};

describe('moving the content to another design', () => {
  it('keeps what both designs know and the internal keys', () => {
    const content = {
      ...names,
      prayer: 'Semoga berkah',
      clientKey: 'kunci',
      clientKeyVersion: 2,
      integrations: { sheet: 'x' },
      ceremonies: [{ ...ceremony, address: 'Jl. Merdeka 1' }],
    };
    expect(convert(content, 'AETHERIA', 'RANAH_CINTA')).toEqual({
      content,
      lost: [],
    });
  });

  it('knows texts that only have another name', () => {
    const { content, lost } = convert(
      { ...names, intro: 'Halo', quote: 'Ayat', closing: 'Terima kasih' },
      'SEKAR_KEDATON',
      'AETHERIA',
    );
    expect(content).toMatchObject({
      openingText: 'Halo',
      statement: 'Ayat',
      closingMessage: 'Terima kasih',
    });
    expect(lost).toEqual([]);
  });

  it('does not lose a text when the new design has both names', () => {
    const { content, lost } = convert(
      { ...names, statement: 'Janji' },
      'AETHERIA',
      'ROYAL_VELVET',
    );
    expect(content.statement).toBe('Janji');
    expect(content).not.toHaveProperty('quote');
    expect(lost).toEqual([]);
  });

  it('names what the new design cannot show', () => {
    const { content, lost } = convert(
      {
        ...names,
        quote: 'Ayat',
        statement: 'Janji',
        story: [{ year: '2020', title: 'Bertemu', description: 'Di kampus' }],
        giftTitle: '',
      },
      'ROYAL_VELVET',
      'SEKAR_KEDATON',
    );
    expect(content.quote).toBe('Ayat');
    expect(content).not.toHaveProperty('story');
    expect(lost).toEqual(['Kutipan', 'Kisah perjalanan']);
  });

  it('fills an address the new design insists on, and drops links it refuses', () => {
    const { content, lost } = convert(
      {
        ...names,
        ceremonies: [{ ...ceremony, mapsUrl: 'http://contoh.test/peta' }],
      },
      'AETHERIA',
      'SEKAR_KEDATON',
    );
    expect(content.ceremonies).toEqual([
      { ...ceremony, address: 'Masjid Raya' },
    ]);
    expect(lost).toEqual(['Link Google Maps']);
  });

  it('shortens what does not fit and says so', () => {
    const account = (n: number) => ({
      bankName: 'BCA',
      accountNumber: String(n),
      accountHolder: 'Rina',
    });
    const { content, lost } = convert(
      {
        ...names,
        openingText: 'a'.repeat(700),
        giftAccounts: [1, 2, 3, 4].map(account),
      },
      'AETHERIA',
      'SEKAR_KEDATON',
    );
    const limit = resolveTemplateDefinition(
      'SEKAR_KEDATON',
    )?.contentFields.find((f) => f.key === 'intro')?.maxLength;
    const shortened = (limit ?? 0) < 700;
    expect((content.intro as string).length).toBe(Math.min(700, limit ?? 700));
    expect(content.giftAccounts).toHaveLength(3);
    expect(lost).toEqual([
      ...(shortened ? ['Teks pembuka (dipotong)'] : []),
      'Rekening hadiah (hanya 3 yang pertama)',
    ]);
  });

  it('starts an invitation without content from nothing', () => {
    const target = resolveTemplateDefinition('AETHERIA');
    if (!target) throw new Error();
    expect(convertContent({}, undefined, target)).toEqual({
      content: {},
      lost: [],
    });
  });
});
