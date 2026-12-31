import { BadRequestException } from '@nestjs/common';

export const MAX_GUEST_MESSAGE_TEMPLATE_LENGTH = 1000;

/**
 * Validates and sanitizes an event-level WhatsApp invitation message template.
 * Keeps newlines/tabs for multi-line WhatsApp formatting while stripping HTML
 * tags and unsafe control characters. Empty/null reverts to the default copy.
 */
export function normalizeGuestMessageTemplate(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') {
    throw new BadRequestException('Template pesan WA harus berupa teks.');
  }

  const normalized = raw
    .replace(/\r\n?/g, '\n')
    .replace(/<[^>]*>?/gm, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();

  if (!normalized) return null;

  if (normalized.length > MAX_GUEST_MESSAGE_TEMPLATE_LENGTH) {
    throw new BadRequestException('Template pesan WA maksimal 1.000 karakter.');
  }

  return normalized;
}
