import { BadRequestException } from '@nestjs/common';
import {
  MAX_MEAL_OPTION_LENGTH,
  MAX_MEAL_OPTIONS,
  normalizeMealOptionsInput,
  parseStoredMealOptions,
  validateMealChoice,
} from './meal-options';

describe('meal-options helpers', () => {
  describe('parseStoredMealOptions', () => {
    it('returns empty array for non-array values', () => {
      expect(parseStoredMealOptions(null)).toEqual([]);
      expect(parseStoredMealOptions(undefined)).toEqual([]);
      expect(parseStoredMealOptions('Ayam')).toEqual([]);
      expect(parseStoredMealOptions({})).toEqual([]);
    });

    it('cleans HTML, trims, deduplicates case-insensitively, and caps length', () => {
      const many = Array.from({ length: 25 }, (_, i) => `Menu ${i + 1}`);
      expect(parseStoredMealOptions(many)).toHaveLength(MAX_MEAL_OPTIONS);

      expect(
        parseStoredMealOptions([
          '  Paket   Ayam  ',
          '<b>paket ayam</b>',
          '',
          123,
          'Vegetarian',
          '   ',
        ]),
      ).toEqual(['Paket Ayam', 'Vegetarian']);
    });
  });

  describe('normalizeMealOptionsInput', () => {
    it('rejects non-array or more than MAX_MEAL_OPTIONS', () => {
      expect(() => normalizeMealOptionsInput('Ayam')).toThrow(
        BadRequestException,
      );
      expect(() =>
        normalizeMealOptionsInput(
          Array.from({ length: MAX_MEAL_OPTIONS + 1 }, (_, i) => `M${i}`),
        ),
      ).toThrow(BadRequestException);
    });

    it('rejects non-string, empty, and over-length entries', () => {
      expect(() => normalizeMealOptionsInput([123])).toThrow(
        BadRequestException,
      );
      expect(() => normalizeMealOptionsInput(['   '])).toThrow(
        BadRequestException,
      );
      expect(() => normalizeMealOptionsInput(['<b></b>'])).toThrow(
        BadRequestException,
      );
      expect(() =>
        normalizeMealOptionsInput(['a'.repeat(MAX_MEAL_OPTION_LENGTH + 1)]),
      ).toThrow(BadRequestException);
    });

    it('normalizes whitespace, strips HTML, and deduplicates preserving first casing', () => {
      expect(
        normalizeMealOptionsInput([
          '  Paket   Ayam  ',
          'paket ayam',
          '<i>Ikan Bakar</i>',
          'Vegetarian',
        ]),
      ).toEqual(['Paket Ayam', 'Ikan Bakar', 'Vegetarian']);
    });
  });

  describe('validateMealChoice', () => {
    const options = ['Paket Ayam', 'Paket Ikan', 'Vegetarian'];

    it('returns null for empty, null, or undefined values', () => {
      expect(validateMealChoice(null, options)).toBeNull();
      expect(validateMealChoice(undefined, options)).toBeNull();
      expect(validateMealChoice('   ', options)).toBeNull();
      expect(validateMealChoice('', [])).toBeNull();
    });

    it('returns canonical casing on case-insensitive match', () => {
      expect(validateMealChoice('paket ayam', options)).toBe('Paket Ayam');
      expect(validateMealChoice('  VEGETARIAN  ', options)).toBe('Vegetarian');
    });

    it('rejects choice when event has no options or option is not listed', () => {
      expect(() => validateMealChoice('Paket Ayam', [])).toThrow(
        BadRequestException,
      );
      expect(() => validateMealChoice('Sate Kambing', options)).toThrow(
        BadRequestException,
      );
    });
  });
});
