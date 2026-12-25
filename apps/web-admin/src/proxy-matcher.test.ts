/* eslint-disable @typescript-eslint/no-require-imports */
import test from 'node:test';
import assert from 'node:assert/strict';
import nextConfig from '../next.config.mjs';
import { config } from './proxy';

// Next's own matcher compiler (the one the build uses for proxy.ts `config.matcher`).
const { getMiddlewareMatchers } = require('next/dist/build/analysis/get-page-static-info.js') as {
  getMiddlewareMatchers: (matchers: string[], nextConfig: object) => Array<{ regexp: string }>;
};

const matchers = getMiddlewareMatchers(config.matcher, {}).map((m) => new RegExp(m.regexp));
const proxied = (path: string) => matchers.some((re) => re.test(path));
const ID = '0b0e8a52-7c1e-4f55-9b0a-6f5f1d1f2a3b';

test('no global proxy body buffer override: Next keeps its 10 MB default', () => {
  const experimental = (nextConfig.experimental ?? {}) as Record<string, unknown>;
  assert.equal(experimental.proxyClientMaxBodySize, undefined);
  assert.equal(experimental.middlewareClientMaxBodySize, undefined);
});

test('the two template upload routes are outside the proxy matcher', () => {
  for (const path of ['/api/templates/package', '/api/templates/package/', `/api/templates/${ID}/assets`, `/api/templates/${ID}/assets/`]) {
    assert.equal(proxied(path), false, path);
  }
});

test('every other /api route and the protected pages still go through the proxy', () => {
  for (const path of [
    '/api',
    '/api/templates',
    `/api/templates/${ID}`,
    `/api/templates/${ID}/assets/${ID}`,
    `/api/templates/${ID}/versions`,
    '/api/template-assets/x',
    '/api/auth/login',
    '/api/preview-unconfigured',
    '/templates/new',
    '/dashboard',
    '/login',
  ]) {
    assert.equal(proxied(path), true, path);
  }
});

test('the event design upload route is outside the proxy matcher, its neighbours are not', () => {
  const base = '/api/events/0b0e8a52-7c1e-4f55-9b0a-6f5f1d1f2a3b/design';
  assert.equal(proxied(`${base}/assets`), false);
  for (const path of [base, `${base}/draft`, `${base}/uploads/tickets`, `${base}/assets/x/file`]) {
    assert.equal(proxied(path), true, path);
  }
});
