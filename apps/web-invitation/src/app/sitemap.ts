import type { MetadataRoute } from 'next';
import {
  fetchPublicTemplatePackages,
  type PublicTemplatePackage,
} from '../api/client';
import { getPublicInvitationBaseUrl } from '../utils/url';
import { APPROVED_CATALOG_TEMPLATES } from '../catalog/template-catalog.registry';

export function buildSitemapEntries(
  baseUrl: string,
  studioPackages: readonly PublicTemplatePackage[] = [],
  now: Date = new Date(),
): MetadataRoute.Sitemap {
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/design`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/buku-tamu`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${baseUrl}/harga`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
  ];

  const demoRoutes: MetadataRoute.Sitemap = APPROVED_CATALOG_TEMPLATES.map((t) => ({
    url: `${baseUrl}/templates/${t.slug}/demo`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  const studioRoutes: MetadataRoute.Sitemap = studioPackages.map((pkg) => ({
    url: `${baseUrl}/templates/custom/${encodeURIComponent(pkg.id)}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.75,
  }));

  return [...staticRoutes, ...demoRoutes, ...studioRoutes];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getPublicInvitationBaseUrl();
  const studioPackages = await fetchPublicTemplatePackages().catch(() => []);
  return buildSitemapEntries(baseUrl, studioPackages);
}
