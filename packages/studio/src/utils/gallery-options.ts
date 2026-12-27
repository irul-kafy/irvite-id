import type { GalleryAspect, GalleryLayout } from './template-studio-model';

export const GALLERY_LAYOUT_OPTIONS: ReadonlyArray<{ id: GalleryLayout; label: string }> = [
  { id: 'slide', label: 'Slide' },
  { id: 'slidePreview', label: 'Slide + pratinjau' },
  { id: 'slideDown4', label: '4 foto, turun' },
  { id: 'slideLeft4', label: '4 foto, ke samping' },
  { id: 'grid2', label: 'Kisi 2 kolom' },
  { id: 'grid3', label: 'Kisi 3 kolom' },
  { id: 'masonry', label: 'Susun bata' },
];

export const MAX_SAMPLE_ORDERS = 24;

const ALL_ASPECTS: readonly GalleryAspect[] = ['original', '1:1', '4:5', '3:4', '16:9'];

export function isSlideLayout(layout: GalleryLayout): boolean {
  return layout === 'slide' || layout === 'slidePreview' || layout === 'slideDown4' || layout === 'slideLeft4';
}

/**
 * Aspect choices a layout offers. Twin of `aspectOptionsFor` in
 * apps/web-invitation/src/renderers/blocks/gallery-model.ts: keep the two in sync.
 */
export function aspectOptionsForLayout(layout: GalleryLayout): GalleryAspect[] {
  if (layout === 'masonry' || layout === 'slideLeft4') return [];
  if (layout === 'slide' || layout === 'slidePreview') return [...ALL_ASPECTS];
  return ALL_ASPECTS.filter((a) => a !== 'original');
}

/** Adds `order` at the end, or removes it when present. Adding beyond 24 is a no-op. */
export function toggleSampleOrder(orders: number[] | undefined, order: number): number[] {
  const current = orders ?? [];
  if (current.includes(order)) return current.filter((o) => o !== order);
  if (current.length >= MAX_SAMPLE_ORDERS) return current;
  return [...current, order];
}
