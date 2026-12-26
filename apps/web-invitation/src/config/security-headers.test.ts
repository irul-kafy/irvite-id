import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveStudioAdminOrigin,
  buildSecurityHeaders,
  buildOrnamentLibraryHeaders,
} from '../../next.config.mjs';

type Rule = ReturnType<typeof buildSecurityHeaders>[number] & {
  has?: Array<{ key: string; value: string }>;
  missing?: Array<{ key: string; value: string }>;
};

/** Rules Next applies to a request: source pattern plus the `has` / `missing` query conditions. */
function matchingRules(rules: Rule[], request: string): Rule[] {
  const url = new URL(request, 'https://irvite.test');
  const queryMatches = (q: { key: string; value: string }) =>
    new RegExp(`^${q.value}$`).test(url.searchParams.get(q.key) ?? '');
  return rules.filter((rule) => {
    const source = new RegExp(`^${rule.source.replace(/:(slug|id)/g, '[^/]+')}$`);
    if (!source.test(url.pathname)) return false;
    if (rule.has && !rule.has.every(queryMatches)) return false;
    return !(rule.missing && rule.missing.some(queryMatches));
  });
}

describe('P0 web-invitation security headers (CSP frame-ancestors & X-Frame-Options)', () => {
  it('sends CSP frame-ancestors from STUDIO_ADMIN_ORIGIN on /preview/template without X-Frame-Options DENY', () => {
    const rules = buildSecurityHeaders({
      NODE_ENV: 'production',
      VERCEL: '1',
      STUDIO_ADMIN_ORIGIN: 'https://admin.irvite.id/',
    });

    const previewMatched = matchingRules(rules, '/preview/template');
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
      '/templates/royal-velvet/demo?admin=true',
      '/templates/royal-velvet/demo?embed=false',
      '/templates/royal-velvet/demo?embed=truex',
      '/templates/royal-velvet/demo/lain?embed=true',
      '/i/guest-code-123?embed=true',
      '/preview/other',
      '/akun',
      '/undangan-saya',
      '/undangan-saya/ev-1',
      '/undangan-saya/ev-1/data',
      '/undangan-saya/ev-1/pratinjau/lain',
      '/atur-ulang-sandi',
    ]) {
      const matched = matchingRules(rules, publicPath);
      assert.equal(matched.length, 1, `Expected exactly 1 rule for ${publicPath}`);
      const xfo = matched[0].headers.find((h) => h.key === 'X-Frame-Options');
      assert.ok(xfo, `Expected X-Frame-Options on ${publicPath}`);
      assert.equal(xfo.value, 'DENY');
    }
  });

  it('lets the portal of the client itself, and nobody else, frame the preview of an invitation', () => {
    const rules = buildSecurityHeaders({ NODE_ENV: 'production', VERCEL: '1' });
    const matched = matchingRules(rules, '/undangan-saya/ev-1/pratinjau?v=2');
    assert.equal(matched.length, 1);
    const value = (key: string) => matched[0].headers.find((h) => h.key === key)?.value;
    assert.equal(value('X-Frame-Options'), 'SAMEORIGIN');
    assert.equal(value('Referrer-Policy'), 'no-referrer');
  });

  it('lets only the admin frame the embedded demo of the catalog preview', () => {
    const rules = buildSecurityHeaders({
      NODE_ENV: 'production',
      VERCEL: '1',
      STUDIO_ADMIN_ORIGIN: 'https://admin.irvite.id',
    });
    for (const request of ['/templates/royal-velvet/demo?embed=true', '/templates/aetheria/demo?embed=1']) {
      const matched = matchingRules(rules, request);
      assert.equal(matched.length, 1, request);
      const value = (key: string) => matched[0].headers.find((h) => h.key === key)?.value;
      assert.equal(value('Content-Security-Policy'), "frame-ancestors 'self' https://admin.irvite.id");
      assert.equal(value('X-Frame-Options'), undefined);
    }
    // Without a configured admin nobody may frame it.
    const closed = matchingRules(
      buildSecurityHeaders({ NODE_ENV: 'production', VERCEL: '1' }),
      '/templates/aetheria/demo?embed=true',
    );
    assert.equal(closed[0].headers.find((h) => h.key === 'Content-Security-Policy')?.value, "frame-ancestors 'none'");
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
