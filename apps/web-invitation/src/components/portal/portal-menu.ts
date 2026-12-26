import type { ContentGroupKey, PortalEvent } from './portal-api';

export const portalHome = (eventId: string) => `/undangan-saya/${eventId}`;
export const contentHref = (eventId: string, group: ContentGroupKey) =>
  `${portalHome(eventId)}/data?bagian=${group}`;

export interface PortalMenuItem {
  key: 'dasbor' | 'tampilan' | 'isi' | 'tamu' | 'bantuan';
  label: string;
  href: string;
  /** Further pages that belong to this menu. */
  covers: string[];
}

/** Tamu still opens the existing /kelola page until 1.6 lands. */
export function portalMenu(event: Pick<PortalEvent, 'id' | 'managePath'>): PortalMenuItem[] {
  const home = portalHome(event.id);
  return [
    { key: 'dasbor', label: 'Dasbor', href: home, covers: [`${home}/aktifkan`] },
    { key: 'tampilan', label: 'Tampilan', href: `${home}/tampilan`, covers: [] },
    { key: 'isi', label: 'Isi', href: `${home}/data`, covers: [] },
    ...(event.managePath ? [{ key: 'tamu' as const, label: 'Tamu', href: event.managePath, covers: [] }] : []),
    { key: 'bantuan', label: 'Bantuan', href: `${home}/bantuan`, covers: [] },
  ];
}
