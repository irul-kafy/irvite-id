import test from 'node:test';
import assert from 'node:assert/strict';
import nextConfig from '../../next.config.mjs';
import { ASSET_PROXY_MAX_REQUEST_BYTES, PACKAGE_PROXY_LIMITS } from '../app/api/templates/upload-limits';

test('proxy body buffer fits the largest template upload', () => {
  // proxy.ts matches /api/*: Next buffers the body for it and silently truncates past this size.
  const limit = nextConfig.experimental?.proxyClientMaxBodySize;
  assert.equal(typeof limit, 'number');
  assert.ok((limit as number) >= PACKAGE_PROXY_LIMITS.requestBytes);
  assert.ok((limit as number) >= ASSET_PROXY_MAX_REQUEST_BYTES);
});
