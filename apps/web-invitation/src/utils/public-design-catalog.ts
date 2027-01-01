import type { PublicTemplatePackage } from '../api/client';
import type { CatalogTemplateItem } from '../catalog/template-catalog.types';

export type DesignStyleFilter =
  | 'semua'
  | 'adat'
  | 'fantasi'
  | 'eropa'
  | 'minimalis'
  | 'floral'
  | 'islami'
  | 'editorial'
  | 'studio';

export const DESIGN_STYLE_FILTERS: ReadonlyArray<{ id: DesignStyleFilter; label: string }> = [
  { id: 'semua', label: 'Semua' },
  { id: 'adat', label: 'Adat' },
  { id: 'fantasi', label: 'Fantasi' },
  { id: 'eropa', label: 'Eropa' },
];

export const EXTRA_STUDIO_STYLE_FILTERS: ReadonlyArray<{
  id: Exclude<DesignStyleFilter, 'semua' | 'adat' | 'fantasi' | 'eropa' | 'studio'>;
  label: string;
}> = [
  { id: 'minimalis', label: 'Minimalis' },
  { id: 'floral', label: 'Floral' },
  { id: 'islami', label: 'Islami' },
  { id: 'editorial', label: 'Editorial' },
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

/** Maps a Studio template's free-form catalogMeta.category onto canonical public filters. */
export function normalizeStudioCategory(raw?: string | null): {
  id: Exclude<DesignStyleFilter, 'semua'>;
  label: string;
} {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  const low = cleaned.toLowerCase();
  if (!low) return { id: 'studio', label: 'Studio' };
  if (
    low.includes('adat') ||
    low.includes('jawa') ||
    low.includes('bali') ||
    low.includes('minang') ||
    low.includes('sunda') ||
    low.includes('tradisional')
  ) {
    return { id: 'adat', label: cleaned };
  }
  if (low.includes('fantasi') || low.includes('sinematik')) {
    return { id: 'fantasi', label: cleaned };
  }
  if (low.includes('eropa') || low.includes('barok') || low.includes('klasik') || low.includes('royal')) {
    return { id: 'eropa', label: cleaned };
  }
  if (low.includes('minimal') || low.includes('modern')) {
    return { id: 'minimalis', label: cleaned };
  }
  if (low.includes('floral') || low.includes('garden') || low.includes('bunga')) {
    return { id: 'floral', label: cleaned };
  }
  if (low.includes('islam') || low.includes('syar')) {
    return { id: 'islami', label: cleaned };
  }
  if (low.includes('editorial') || low.includes('elegan') || low.includes('mewah')) {
    return { id: 'editorial', label: cleaned };
  }
  return { id: 'studio', label: cleaned };
}

/** Builds filter chips including extra categories that have at least one published Studio template. */
export function getDesignCatalogFilters(
  studioTemplates: readonly PublicTemplatePackage[],
): ReadonlyArray<{ id: DesignStyleFilter; label: string }> {
  if (studioTemplates.length === 0) return DESIGN_STYLE_FILTERS;
  const present = new Set(
    studioTemplates.map((tpl) => normalizeStudioCategory(tpl.category).id),
  );
  const extras = EXTRA_STUDIO_STYLE_FILTERS.filter((item) => present.has(item.id));
  return [...DESIGN_STYLE_FILTERS, ...extras, STUDIO_STYLE_FILTER];
}

export function matchesDesignQuery(parts: ReadonlyArray<string | null | undefined>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return parts.some((part) => (part ?? '').toLowerCase().includes(q));
}

export function filterBuiltInTemplates(
  templates: CatalogTemplateItem[],
  style: DesignStyleFilter,
  query = '',
): CatalogTemplateItem[] {
  if (style === 'studio') return [];
  return filterDesignsByStyle(templates, style).filter((tpl) => {
    const meta = getPublicDesignMeta(tpl);
    return matchesDesignQuery([tpl.displayName, meta.styleLabel, meta.tagline, tpl.category], query);
  });
}

export function filterStudioTemplates(
  studioTemplates: readonly PublicTemplatePackage[],
  style: DesignStyleFilter,
  query = '',
): PublicTemplatePackage[] {
  return studioTemplates.filter((tpl) => {
    const cat = normalizeStudioCategory(tpl.category);
    if (style !== 'semua' && style !== 'studio' && cat.id !== style) {
      return false;
    }
    return matchesDesignQuery([tpl.name, cat.label, tpl.tagline, 'studio'], query);
  });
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
