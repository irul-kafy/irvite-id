/**
 * Pure layout helpers for the full-screen Template Studio.
 */

export type StudioDevice = 'mobile' | 'desktop';

/** Native size of the preview frame per device, in CSS px. */
export const STUDIO_FRAMES: Record<StudioDevice, { w: number; h: number }> = {
  mobile: { w: 390, h: 844 },
  desktop: { w: 1280, h: 800 },
};

/** Horizontal padding kept free on each side of the frame. */
export const STAGE_PADDING_PX = 24;
/** Vertical room kept free for the info chips and the zoom pill (as in the mockup). */
export const STAGE_RESERVED_HEIGHT_PX = 130;
const MIN_SCALE = 0.1;

/**
 * Scale that fits the device frame inside the stage, never above 1.
 * Mobile fits both height (minus reserved room) and width; desktop fits width.
 */
export function fitScale(
  stage: { w: number; h: number },
  device: StudioDevice,
  options: { isMobile?: boolean; tryMode?: boolean } = {},
): number {
  const frame = STUDIO_FRAMES[device];
  const w = Number.isFinite(stage.w) ? stage.w : 0;
  const h = Number.isFinite(stage.h) ? stage.h : 0;
  if (options.tryMode) {
    const padX = options.isMobile ? 10 : 28;
    const reservedH = options.isMobile ? 64 : 92;
    const raw = Math.min((w - padX * 2) / frame.w, (h - reservedH) / frame.h);
    if (!Number.isFinite(raw)) return MIN_SCALE;
    return Math.min(1, Math.max(MIN_SCALE, raw));
  }
  const padX = options.isMobile ? 8 : STAGE_PADDING_PX;
  const reservedH = options.isMobile ? 16 : STAGE_RESERVED_HEIGHT_PX;
  const byWidth = (w - padX * 2) / frame.w;
  const raw =
    device === 'mobile'
      ? options.isMobile
        ? byWidth
        : Math.min(byWidth, (h - reservedH) / frame.h)
      : byWidth;
  if (!Number.isFinite(raw)) return MIN_SCALE;
  return Math.min(1, Math.max(MIN_SCALE, raw));
}

/** True for routes that show the full-screen studio (no admin chrome). */
export function isStudioRoute(pathname: string): boolean {
  if (!pathname) return false;
  const path = pathname.replace(/\/+$/, '');
  if (path === '/templates/create') return true;
  return /^\/templates\/[^/]+\/edit$/.test(path) || /^\/events\/[^/]+\/design$/.test(path);
}
