/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {string | null}
 */
export function resolveApiProxyBaseUrl(env = process.env) {
  if (env.VERCEL_ENV === 'preview') {
    const previewUrl = env.PREVIEW_API_URL?.trim().replace(/\/+$/, '');
    return previewUrl || null;
  }

  const internalUrl = env.INTERNAL_API_URL?.trim().replace(/\/+$/, '');
  if (internalUrl) {
    return internalUrl;
  }

  if (env.NODE_ENV === 'production' || env.VERCEL) {
    return 'https://irvite-api.vercel.app';
  }

  return 'http://127.0.0.1:3000';
}

/**
 * @param {Record<string, string | undefined>} [env]
 */
export function buildApiProxyRewrites(env = process.env) {
  const apiBase = resolveApiProxyBaseUrl(env);
  if (!apiBase) {
    return [
      {
        source: '/api-proxy/:path*',
        destination: '/api/preview-unconfigured',
      },
    ];
  }
  return [
    {
      source: '/api-proxy/:path*',
      destination: `${apiBase}/:path*`, // Proxy to Backend
    },
  ];
}

/**
 * Resolve explicit admin origin(s) allowed to frame /preview/template.
 * Fails closed (returns null) if unset in production or if any token contains wildcards.
 * @param {Record<string, string | undefined>} [env]
 * @returns {string | null}
 */
export function resolveStudioAdminOrigin(env = process.env) {
  const raw =
    env.STUDIO_ADMIN_ORIGIN?.trim() ||
    env.NEXT_PUBLIC_TRUSTED_ADMIN_ORIGIN?.trim() ||
    (env.NODE_ENV !== 'production' && !env.VERCEL
      ? 'http://localhost:3001'
      : '');

  if (!raw) return null;

  const tokens = raw
    .split(/\s+/)
    .map((t) => t.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (tokens.length === 0) return null;

  const validOrigins = [];
  for (const token of tokens) {
    if (token.includes('*')) {
      return null;
    }
    try {
      const parsed = new URL(token);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.origin === token
      ) {
        validOrigins.push(parsed.origin);
      } else {
        return null;
      }
    } catch {
      return null;
    }
  }

  return validOrigins.length > 0 ? validOrigins.join(' ') : null;
}

/**
 * Build Next.js security headers:
 * - /preview/template (studio canvas) and /templates/<slug>/demo?embed=true (preview in the admin catalog):
 *   CSP frame-ancestors from STUDIO_ADMIN_ORIGIN (never X-Frame-Options: DENY)
 * - /undangan-saya/<id>/pratinjau (preview inside the client portal): X-Frame-Options: SAMEORIGIN
 * - All other routes, the demo with its order form included: X-Frame-Options: DENY
 * @param {Record<string, string | undefined>} [env]
 */
export function buildSecurityHeaders(env = process.env) {
  const adminOrigin = resolveStudioAdminOrigin(env);
  const frameAncestorsValue = adminOrigin
    ? `frame-ancestors 'self' ${adminOrigin}`
    : "frame-ancestors 'none'";

  // Same values the demo page reads as embed; `has` and `missing` split every request into exactly one rule.
  const embedQuery = [{ type: 'query', key: 'embed', value: '(true|1)' }];
  const denyFraming = [
    { key: 'Referrer-Policy', value: 'no-referrer' },
    { key: 'X-Frame-Options', value: 'DENY' },
  ];

  return [
    {
      source: '/preview/template',
      headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Content-Security-Policy', value: frameAncestorsValue },
        { key: 'Cache-Control', value: 'no-store' },
      ],
    },
    {
      source: '/templates/:slug/demo',
      has: embedQuery,
      headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Content-Security-Policy', value: frameAncestorsValue },
      ],
    },
    { source: '/templates/:slug/demo', missing: embedQuery, headers: denyFraming },
    {
      source: '/undangan-saya/:id/pratinjau',
      headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      ],
    },
    {
      source: '/((?!preview/template$|templates/[^/]+/demo$|undangan-saya/[^/]+/pratinjau$).*)',
      headers: denyFraming,
    },
  ];
}

/**
 * The built-in ornament library (Fase C2) is drawn with CSS mask-image, which browsers fetch
 * with CORS. The studio (web-admin, another origin) shows picker thumbnails straight from
 * this origin, so these public, credential-free SVGs allow any origin.
 */
export function buildOrnamentLibraryHeaders() {
  return [
    {
      source: '/ornaments/library/:path*',
      headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }],
    },
  ];
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['studio'],
  experimental: {
    agentUpgrade: 'security',
  },
  async redirects() {
    return [
      {
        source: '/templates',
        destination: '/design',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return buildApiProxyRewrites(process.env);
  },
  async headers() {
    return [...buildSecurityHeaders(process.env), ...buildOrnamentLibraryHeaders()];
  },
};

export default nextConfig;
