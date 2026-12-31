import { BadRequestException } from '@nestjs/common';
import {
  normalizeGuestKind,
  sanitizeGroupMemberName,
  sanitizeGroupMemberNotes,
  summarizeGroupMembers,
} from './group-guests';

describe('group-guests helpers (Tahap 5.5)', () => {
  it('normalizes guest kind and rejects unknown kinds', () => {
    expect(normalizeGuestKind(undefined)).toBe('PERSONAL');
    expect(normalizeGuestKind(null)).toBe('PERSONAL');
    expect(normalizeGuestKind('PERSONAL')).toBe('PERSONAL');
    expect(normalizeGuestKind('GROUP')).toBe('GROUP');
    expect(() => normalizeGuestKind('INVALID')).toThrow(BadRequestException);
  });

  it('sanitizes member name & notes and requires non-empty member name', () => {
    expect(sanitizeGroupMemberName('  <b>Rina   Putri</b>  ')).toBe(
      'Rina Putri',
    );
    expect(() => sanitizeGroupMemberName('<b></b>  ')).toThrow(
      BadRequestException,
    );
    expect(sanitizeGroupMemberNotes('  <i>Datang sore</i>  ')).toBe(
      'Datang sore',
    );
    expect(sanitizeGroupMemberNotes('   ')).toBeNull();
  });

  it('summarizes group member RSVP counts and pax accurately', () => {
    expect(
      summarizeGroupMembers([
        { response: 'YES', pax: 2 },
        { response: 'YES', pax: 3 },
        { response: 'NO', pax: null },
        { response: 'YES', pax: null },
      ]),
    ).toEqual({
      totalResponses: 4,
      yesCount: 3,
      yesPax: 6,
      noCount: 1,
    });
  });
});
