import type { MetadataRoute } from 'next';
import { getPublicInvitationBaseUrl } from '../utils/url';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getPublicInvitationBaseUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/design',
          '/buku-tamu',
          '/harga',
          '/templates',
          '/templates/*/demo',
          '/templates/custom/',
        ],
        disallow: [
          '/i/',
          '/e/',
          '/kelola/',
          '/akun',
          '/undangan-saya',
          '/atur-ulang-sandi',
          '/api/',
          '/_next/',
          '/preview/',
        ],
      },
      {
        userAgent: 'Googlebot',
        allow: [
          '/',
          '/design',
          '/buku-tamu',
          '/harga',
          '/templates',
          '/templates/*/demo',
          '/templates/custom/',
        ],
        disallow: [
          '/i/',
          '/e/',
          '/kelola/',
          '/akun',
          '/undangan-saya',
          '/atur-ulang-sandi',
          '/api/',
          '/_next/',
          '/preview/',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

