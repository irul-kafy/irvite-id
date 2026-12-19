import test from 'node:test';
import assert from 'node:assert/strict';
import nextConfig, { buildAdminSecurityHeaders } from '../next.config.mjs';

const headerMap = () => {
  const rules = buildAdminSecurityHeaders();
  assert.equal(rules.length, 1);
  assert.equal(rules[0].source, '/:path*');
  return new Map(rules[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]));
};

test('web-admin sends baseline security headers on every route (M4)', () => {
  const h = headerMap();
  assert.equal(h.get('X-Frame-Options'), 'DENY');
  assert.equal(h.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(h.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.match(h.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
});

test('CSP stays report-safe: no frame-src/child-src/default-src/script-src that could block the studio preview iframe or Next scripts', () => {
  const csp = headerMap().get('Content-Security-Policy') ?? '';
  for (const directive of ['frame-src', 'child-src', 'default-src', 'script-src', 'connect-src', 'img-src']) {
    assert.ok(!csp.includes(directive), `unexpected ${directive}`);
  }
});

test('Permissions-Policy keeps the scanner camera for this origin and disables unused features', () => {
  const pp = headerMap().get('Permissions-Policy') ?? '';
  assert.match(pp, /camera=\(self\)/);
  assert.match(pp, /microphone=\(\)/);
  assert.match(pp, /geolocation=\(\)/);
  assert.ok(!pp.includes('clipboard-write'), 'studio iframe delegates clipboard-write');
});

test('next.config exposes the headers', async () => {
  assert.equal(typeof nextConfig.headers, 'function');
  const rules = await nextConfig.headers!();
  assert.deepEqual(rules, buildAdminSecurityHeaders());
});
