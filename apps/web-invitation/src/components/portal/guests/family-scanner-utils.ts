const RAW_CODE_REGEX = /^[A-Za-z0-9_-]{22}$/;

/**
 * Extracts a 22-character invitation code from raw text or a trusted `/i/<code>` URL.
 * Rejects foreign origins, credentials, query strings, hashes, and malformed paths.
 */
export function parseFamilyQrCode(input: string, trustedOrigin = ''): string | null {
  const trimmed = (input ?? '').trim();
  if (!trimmed) return null;
  if (RAW_CODE_REGEX.test(trimmed)) return trimmed;

  try {
    const url = new URL(trimmed);
    const allowed =
      (trustedOrigin && url.origin === trustedOrigin) ||
      url.origin === 'https://irvite.id' ||
      url.origin === 'https://irvite-id.vercel.app' ||
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '::1' ||
      url.hostname === '[::1]' ||
      url.hostname === 'irvite.id' ||
      url.hostname.endsWith('.irvite.id') ||
      (url.hostname.startsWith('irvite-') && url.hostname.endsWith('.vercel.app'));

    if (!allowed) return null;
    if (url.username || url.password || url.search || url.hash) return null;

    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length !== 2 || parts[0] !== 'i') return null;

    const code = parts[1];
    return RAW_CODE_REGEX.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function formatScannerSourceLabel(source?: string | null): string | null {
  if (source === 'FAMILY') return 'Keluarga';
  if (source === 'STAFF') return 'Petugas';
  return null;
}

export function makeOfflineOpId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fam_${crypto.randomUUID()}`;
  }
  return `fam_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
