import {
  AETHERIA_DEFINITION,
  GENERIC_TEMPLATE_DEFINITION,
  resolveTemplateDefinition,
  validateEventContent,
} from './index';

const studio = { themeCode: 'SENJA_DANAU', renderer: 'GENERIC' };
const couple = { partnerOneName: 'Amira', partnerTwoName: 'Reza' };

describe('content of studio (GENERIC) templates', () => {
  it('keeps the couple data', () => {
    const content = { ...couple, openingText: 'Halo' };
    expect(validateEventContent(content, studio)).toMatchObject(content);
  });

  it('does not require a time zone', () => {
    expect(() => validateEventContent(couple, studio)).not.toThrow();
  });

  it('still rejects unknown fields', () => {
    expect(() => validateEventContent({ ...couple, hack: 1 }, studio)).toThrow(
      'Undeclared content field: hack',
    );
  });

  it('uses the renderer, even when the theme code is the name of a coded template', () => {
    expect(
      resolveTemplateDefinition({ themeCode: 'AETHERIA', renderer: 'GENERIC' }),
    ).toBe(GENERIC_TEMPLATE_DEFINITION);
  });

  it('leaves coded templates on their own definition', () => {
    expect(
      resolveTemplateDefinition({ themeCode: 'AETHERIA', renderer: 'CODED' }),
    ).toBe(AETHERIA_DEFINITION);
    expect(resolveTemplateDefinition('AETHERIA')).toBe(AETHERIA_DEFINITION);
    expect(resolveTemplateDefinition(null)).toBeUndefined();
  });

  it('declares the photo and music slots', () => {
    expect(
      GENERIC_TEMPLATE_DEFINITION.mediaSlots.map((slot) => [
        slot.key,
        slot.mediaType,
        slot.maxItems,
      ]),
    ).toEqual([
      ['hero', 'PHOTO', 1],
      ['gallery', 'PHOTO', 24],
      ['qris', 'PHOTO', 1],
      ['bg-music', 'AUDIO', 1],
    ]);
  });

  it('has the same fields and limits as Aetheria, except the optional time zone', () => {
    expect(GENERIC_TEMPLATE_DEFINITION.contentFields).toEqual(
      AETHERIA_DEFINITION.contentFields.map((field) =>
        field.key === 'timeZone' ? { ...field, required: false } : field,
      ),
    );
  });

  it.each(['AETHERIA', { themeCode: 'SENJA_DANAU', renderer: 'GENERIC' }])(
    'keeps the content of an event that also stores its portal key (%p)',
    (template) => {
      const content = {
        partnerOneName: 'Kirana',
        partnerTwoName: 'Bayu',
        timeZone: 'Asia/Jakarta',
        openingText: 'Halo',
        closingMessage: 'Terima kasih',
        ceremonies: [],
      };
      const result = validateEventContent(
        { ...content, clientKey: 'kunci', clientKeyVersion: 2 },
        template,
      );
      expect(result).toMatchObject({ partnerOneName: 'Kirana' });
      expect(result).not.toHaveProperty('clientKey');
      expect(result).not.toHaveProperty('clientKeyVersion');
    },
  );
});
