import { resolvePublicShowcaseImageUrl } from '@/api/client';
import { getCatalogTemplateByThemeCode } from '@/catalog';
import { longDate } from '../client-area/my-invitations';
import type { PortalEvent } from './portal-api';

export interface PortalBannerSource {
  src: string;
  blur: boolean;
}

const LONG_TITLE_THRESHOLD = 26;

function isSafeBannerUrl(raw: string): boolean {
  if (!raw || raw.length > 500 || /["'()<>\\\s]/.test(raw)) return false;
  if (raw.startsWith('/')) return !raw.startsWith('//');
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Selects the decorative header banner for the client portal:
 * 1. Catalog `bannerPath` for coded themes (crisp, no blur).
 * 2. Template `previewImageUrl` for Studio templates (via API proxy, light blur).
 * 3. `null` (solid deep green) when empty, missing, or unsafe.
 */
export function resolvePortalBanner(
  template: PortalEvent['template'] | null | undefined,
): PortalBannerSource | null {
  if (!template) return null;

  const catalogMatch = getCatalogTemplateByThemeCode(template.themeCode);
  if (catalogMatch?.bannerPath) {
    return { src: catalogMatch.bannerPath, blur: false };
  }

  const rawCover = typeof template.previewImageUrl === 'string' ? template.previewImageUrl.trim() : '';
  if (!rawCover) return null;
  const resolved = resolvePublicShowcaseImageUrl(rawCover);
  if (!isSafeBannerUrl(resolved)) return null;
  return { src: resolved, blur: true };
}

/** Falls back to solid green when the chosen banner image failed to load. */
export function effectivePortalBanner(
  banner: PortalBannerSource | null,
  failedSrc: string | null,
): PortalBannerSource | null {
  if (!banner) return null;
  return failedSrc === banner.src ? null : banner;
}

export function isLongPortalTitle(title: string): boolean {
  return title.trim().length > LONG_TITLE_THRESHOLD;
}

export function countdownLabel(eventDateIso: string, now: Date = new Date()): string | null {
  const target = new Date(eventDateIso);
  if (Number.isNaN(target.getTime())) return null;
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / 86_400_000);
  if (diffDays > 0) return `${diffDays} hari lagi`;
  if (diffDays === 0) return 'hari ini';
  return 'acara selesai';
}

export function formatPortalDateLine(eventDateIso: string, now: Date = new Date()): string {
  const datePart = longDate(eventDateIso);
  const countdown = countdownLabel(eventDateIso, now);
  return countdown ? `${datePart}, ${countdown}` : datePart;
}
