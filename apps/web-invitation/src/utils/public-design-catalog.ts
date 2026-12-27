import type { CatalogTemplateItem } from '../catalog/template-catalog.types';

export type DesignStyleFilter = 'semua' | 'adat' | 'fantasi' | 'eropa' | 'studio';

export const DESIGN_STYLE_FILTERS: ReadonlyArray<{ id: DesignStyleFilter; label: string }> = [
  { id: 'semua', label: 'Semua' },
  { id: 'adat', label: 'Adat' },
  { id: 'fantasi', label: 'Fantasi' },
  { id: 'eropa', label: 'Eropa' },
];

export const STUDIO_STYLE_FILTER: { id: DesignStyleFilter; label: string } = {
  id: 'studio',
  label: 'Studio',
};

export function getDesignStyleFilters(
  hasStudioTemplates: boolean,
): ReadonlyArray<{ id: DesignStyleFilter; label: string }> {
  return hasStudioTemplates
    ? [...DESIGN_STYLE_FILTERS, STUDIO_STYLE_FILTER]
    : DESIGN_STYLE_FILTERS;
}

export interface PublicDesignMeta {
  style: Exclude<DesignStyleFilter, 'semua'>;
  styleLabel: string;
  tagline: string;
  pastelBg: string;
  innerImagePath: string;
}

export const PUBLIC_DESIGN_META: Record<string, PublicDesignMeta> = {
  'sekar-kedaton': {
    style: 'adat',
    styleLabel: 'Tradisional Jawa',
    tagline: 'Pendopo, janur, dan gunungan dalam hijau giok dan tembaga.',
    pastelBg: '#e9dcc2',
    innerImagePath: '/templates/sekar-kedaton/catalog-inner.webp',
  },
  'opaline-nocturne': {
    style: 'fantasi',
    styleLabel: 'Hutan malam',
    tagline: 'Hutan malam yang tenang dengan bingkai bunga.',
    pastelBg: '#cbdcd9',
    innerImagePath: '/templates/opaline-nocturne/catalog-inner.webp',
  },
  'swarga-dewata': {
    style: 'adat',
    styleLabel: 'Adat Bali',
    tagline: 'Gapura Bali, ukiran emas, dan alunan gamelan.',
    pastelBg: '#e6d7bd',
    innerImagePath: '/templates/swarga-dewata/catalog-inner.webp',
  },
  aetheria: {
    style: 'fantasi',
    styleLabel: 'Negeri langit',
    tagline: 'Kastel di atas awan dengan gerbang yang terbuka perlahan.',
    pastelBg: '#d9d2e4',
    innerImagePath: '/templates/aetheria/catalog-inner.webp',
  },
  'ranah-cinta': {
    style: 'adat',
    styleLabel: 'Adat Minang',
    tagline: 'Gerbang berukir dan alam Minangkabau.',
    pastelBg: '#cfdccd',
    innerImagePath: '/templates/ranah-cinta/catalog-inner.webp',
  },
  'royal-velvet': {
    style: 'eropa',
    styleLabel: 'Barok Eropa',
    tagline: 'Tirai beludru merah dengan bingkai emas.',
    pastelBg: '#e3cdd0',
    innerImagePath: '/templates/royal-velvet/catalog-inner.webp',
  },
};

export function getPublicDesignMeta(tpl: CatalogTemplateItem): PublicDesignMeta {
  const known = PUBLIC_DESIGN_META[tpl.slug.toLowerCase()];
  if (known) return known;
  return {
    style: 'adat',
    styleLabel: tpl.category,
    tagline: tpl.shortDescription,
    pastelBg: '#e6ebe7',
    innerImagePath: tpl.thumbnailPath,
  };
}

export const PUBLIC_DESIGN_ORDER: readonly string[] = [
  'sekar-kedaton',
  'opaline-nocturne',
  'swarga-dewata',
  'aetheria',
  'ranah-cinta',
  'royal-velvet',
];

export function sortDesignsForPublicCatalog(
  templates: CatalogTemplateItem[],
): CatalogTemplateItem[] {
  const rank = (slug: string) => {
    const idx = PUBLIC_DESIGN_ORDER.indexOf(slug.toLowerCase());
    return idx === -1 ? 999 : idx;
  };
  return [...templates].sort((a, b) => rank(a.slug) - rank(b.slug));
}

export function filterDesignsByStyle(
  templates: CatalogTemplateItem[],
  style: DesignStyleFilter,
): CatalogTemplateItem[] {
  const ordered = sortDesignsForPublicCatalog(templates);
  if (style === 'semua') return ordered;
  return ordered.filter((tpl) => getPublicDesignMeta(tpl).style === style);
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `Rp ${safe.toString().replace(/\B(?=(\d{3})+$)/g, '.')}`;
}
