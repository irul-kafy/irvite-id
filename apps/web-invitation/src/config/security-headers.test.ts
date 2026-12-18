import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveStudioAdminOrigin,
  buildSecurityHeaders,
  buildOrnamentLibraryHeaders,
} from '../../next.config.mjs';

function matchesNextRouteSource(sourcePattern: string, pathname: string): boolean {
  if (sourcePattern === '/preview/template') {
    return pathname === '/preview/template';
  }
  // Convert '/((?!preview/template$).*)' to anchored RegExp matching pathname without leading slash
  const inner = sourcePattern.startsWith('/') ? sourcePattern.slice(1) : sourcePattern;
  const regex = new RegExp(`^${inner}$`);
  const stripped = pathname.startsWith('/') ? pathname.slice(1) : pathname;
  return regex.test(stripped);
}

describe('P0 web-invitation security headers (CSP frame-ancestors & X-Frame-Options)', () => {
  it('sends CSP frame-ancestors from STUDIO_ADMIN_ORIGIN on /preview/template without X-Frame-Options DENY', () => {
    const rules = buildSecurityHeaders({
      NODE_ENV: 'production',
      VERCEL: '1',
      STUDIO_ADMIN_ORIGIN: 'https://admin.irvite.id/',
    });

    const previewMatched = rules.filter((r) =>
      matchesNextRouteSource(r.source, '/preview/template'),
    );
    assert.equal(previewMatched.length, 1);

    const headers = previewMatched[0].headers;
    const csp = headers.find((h) => h.key === 'Content-Security-Policy');
    const xfo = headers.find((h) => h.key === 'X-Frame-Options');

    assert.ok(csp);
    assert.equal(csp.value, "frame-ancestors 'self' https://admin.irvite.id");
    assert.equal(xfo, undefined, '/preview/template must not send X-Frame-Options: DENY');
  });

  it('keeps X-Frame-Options: DENY on all other public routes and does not match /preview/template', () => {
    const rules = buildSecurityHeaders({
      NODE_ENV: 'production',
      VERCEL: '1',
      STUDIO_ADMIN_ORIGIN: 'https://admin.irvite.id',
    });

    for (const publicPath of [
      '/',
      '/i/guest-code-123',
      '/e/reza-amira',
      '/templates',
      '/templates/royal-velvet/demo',
      '/preview/other',
      '/akun',
    ]) {
      const matched = rules.filter((r) => matchesNextRouteSource(r.source, publicPath));
      assert.equal(matched.length, 1, `Expected exactly 1 rule for ${publicPath}`);
      const xfo = matched[0].headers.find((h) => h.key === 'X-Frame-Options');
      assert.ok(xfo, `Expected X-Frame-Options on ${publicPath}`);
      assert.equal(xfo.value, 'DENY');
    }
  });

  it('fails closed to frame-ancestors none in production when STUDIO_ADMIN_ORIGIN is empty or contains wildcard', () => {
    assert.equal(
      resolveStudioAdminOrigin({
        NODE_ENV: 'production',
        VERCEL: '1',
      }),
      null,
    );

    assert.equal(
      resolveStudioAdminOrigin({
        NODE_ENV: 'production',
        VERCEL: '1',
        STUDIO_ADMIN_ORIGIN: 'https://*.vercel.app',
      }),
      null,
    );

    const rules = buildSecurityHeaders({
      NODE_ENV: 'production',
      VERCEL: '1',
      STUDIO_ADMIN_ORIGIN: 'https://*.vercel.app',
    });
    const csp = rules[0].headers.find((h) => h.key === 'Content-Security-Policy');
    assert.equal(csp?.value, "frame-ancestors 'none'");
  });
});

describe('Fase C2 ornament library CORS', () => {
  it('lets the studio (another origin) load /ornaments/library SVGs as CSS masks', () => {
    const rules = buildOrnamentLibraryHeaders();
    assert.equal(rules.length, 1);
    assert.equal(rules[0].source, '/ornaments/library/:path*');
    const acao = rules[0].headers.find((h) => h.key === 'Access-Control-Allow-Origin');
    assert.equal(acao?.value, '*');
  });
});
