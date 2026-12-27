/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {string | null}
 */
export function resolveAdminApiBaseUrl(env = process.env) {
  if (env.VERCEL_ENV === 'preview') {
    const previewUrl = env.PREVIEW_API_URL?.trim()
      .replace(/\/+$/, '')
      .replace(/\/api\/v1\/?$/, '');
    if (!previewUrl || previewUrl === 'https://irvite-api.vercel.app') {
      return null;
    }
    return previewUrl;
  }
  const internalUrl = env.INTERNAL_API_URL?.trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/v1\/?$/, '');
  if (internalUrl) {
    return internalUrl;
  }
  const nextPublicUrl = env.NEXT_PUBLIC_API_URL?.trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/v1\/?$/, '');
  if (nextPublicUrl) {
    return nextPublicUrl;
  }
  if (env.NODE_ENV === 'production' || env.VERCEL) {
    return 'https://irvite-api.vercel.app';
  }
  return 'http://localhost:3000';
}

/**
 * @param {Record<string, string | undefined>} [env]
 */
export function buildAdminPreviewRewrites(env = process.env) {
  if (env.VERCEL_ENV === 'preview' && !resolveAdminApiBaseUrl(env)) {
    return {
      beforeFiles: [
        {
          source: '/api/:path((?!preview-unconfigured$).*)',
          destination: '/api/preview-unconfigured',
        },
      ],
    };
  }
  return {
    beforeFiles: [],
  };
}

/**
 * Baseline browser security headers for every web-admin route.
 * - Clickjacking: frame-ancestors 'none' + X-Frame-Options DENY (web-admin is
 *   never framed; it only frames web-invitation, which this does not affect).
 * - The CSP is deliberately minimal: no default-src/script-src/frame-src, so
 *   Next.js scripts and the studio preview iframe keep working.
 * - Permissions-Policy keeps the camera for the QR scanner on this origin.
 */
export function buildAdminSecurityHeaders() {
  return [
    {
      source: '/:path*',
      headers: [
        {
          key: 'Content-Security-Policy',
          value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
        },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        {
          key: 'Permissions-Policy',
          value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
        },
      ],
    },
  ];
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['studio'],
  experimental: {
    agentUpgrade: 'security',
  },
  async rewrites() {
    return buildAdminPreviewRewrites(process.env);
  },
  async headers() {
    return buildAdminSecurityHeaders();
  },
  async redirects() {
    return [
      {
        source: '/templates/:slug/demo',
        destination: 'https://irvite-id.vercel.app/templates/:slug/demo',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
