import { BadRequestException } from '@nestjs/common';
import {
  MAX_GUEST_MESSAGE_TEMPLATE_LENGTH,
  normalizeGuestMessageTemplate,
} from './message-template';

describe('message-template helper (Tahap 5.4)', () => {
  it('returns null for null, undefined, or whitespace-only input', () => {
    expect(normalizeGuestMessageTemplate(null)).toBeNull();
    expect(normalizeGuestMessageTemplate(undefined)).toBeNull();
    expect(normalizeGuestMessageTemplate('   \n\t  ')).toBeNull();
    expect(normalizeGuestMessageTemplate('<b></b>')).toBeNull();
  });

  it('normalizes newlines, strips HTML and control chars, and preserves placeholders', () => {
    expect(
      normalizeGuestMessageTemplate(
        '  Halo {nama},\r\n<b>Silakan hadir</b> di {acara}\u0000\r\n{link}  ',
      ),
    ).toBe('Halo {nama},\nSilakan hadir di {acara}\n{link}');
  });

  it('rejects non-strings and templates longer than 1000 chars', () => {
    expect(() => normalizeGuestMessageTemplate(123)).toThrow(
      BadRequestException,
    );
    expect(() =>
      normalizeGuestMessageTemplate(
        'a'.repeat(MAX_GUEST_MESSAGE_TEMPLATE_LENGTH + 1),
      ),
    ).toThrow(BadRequestException);
  });
});
