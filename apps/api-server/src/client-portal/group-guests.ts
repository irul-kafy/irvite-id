import { BadRequestException } from '@nestjs/common';

export const GUEST_KINDS = ['PERSONAL', 'GROUP'] as const;
export type GuestKind = (typeof GUEST_KINDS)[number];

export const MAX_GROUP_MEMBERS_PER_GROUP = 500;

function sanitizeText(raw: string, maxLen: number): string {
  return raw
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeGuestKind(raw: unknown): GuestKind {
  if (raw === undefined || raw === null || raw === '' || raw === 'PERSONAL') {
    return 'PERSONAL';
  }
  if (raw === 'GROUP') {
    return 'GROUP';
  }
  throw new BadRequestException('Jenis tamu tidak valid.');
}

export function sanitizeGroupMemberName(raw: unknown): string {
  const clean = typeof raw === 'string' ? sanitizeText(raw, 120) : '';
  if (!clean) {
    throw new BadRequestException(
      'Nama lengkap wajib diisi untuk konfirmasi kehadiran grup.',
    );
  }
  return clean;
}

export function sanitizeGroupMemberNotes(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return null;
  return sanitizeText(raw, 300) || null;
}

export function summarizeGroupMembers(
  members: Array<{ response: string; pax: number | null }>,
) {
  let yesCount = 0;
  let yesPax = 0;
  let noCount = 0;

  for (const m of members) {
    if (m.response === 'YES') {
      yesCount += 1;
      yesPax += typeof m.pax === 'number' && m.pax > 0 ? m.pax : 1;
    } else if (m.response === 'NO') {
      noCount += 1;
    }
  }

  return {
    totalResponses: members.length,
    yesCount,
    yesPax,
    noCount,
  };
}
