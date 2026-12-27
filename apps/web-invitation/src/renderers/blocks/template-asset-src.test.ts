import { test } from 'node:test';
import assert from 'node:assert';
import { resolveTemplateAssetSrc } from './template-asset-src';

const UUID = '123e4567-e89b-12d3-a456-426614174000';

test('resolveTemplateAssetSrc', async (t) => {
  await t.test('prefixes uploaded asset paths with /api-proxy', () => {
    assert.strictEqual(
      resolveTemplateAssetSrc(`/templates/assets/${UUID}/file`),
      `/api-proxy/templates/assets/${UUID}/file`,
    );
  });

  await t.test('prefixes the files of an event design, and nothing else under /events', () => {
    assert.strictEqual(
      resolveTemplateAssetSrc(`/events/public/design-assets/${UUID}/file`),
      `/api-proxy/events/public/design-assets/${UUID}/file`,
    );
    assert.strictEqual(
      resolveTemplateAssetSrc(`/client/events/${UUID}/design/assets/${UUID}/file`),
      `/api-proxy/client/events/${UUID}/design/assets/${UUID}/file`,
    );
    assert.strictEqual(resolveTemplateAssetSrc('/events/public/design-assets/bukan-uuid/file'), undefined);
    assert.strictEqual(resolveTemplateAssetSrc(`/events/public/lain/${UUID}/file`), undefined);
    assert.strictEqual(resolveTemplateAssetSrc(`/client/events/bukan-uuid/design/assets/${UUID}/file`), undefined);
  });

  await t.test('leaves already proxied srcs unchanged', () => {
    const src = `/api-proxy/templates/assets/${UUID}/file`;
    assert.strictEqual(resolveTemplateAssetSrc(src), src);
  });

  await t.test('leaves blob: and data: unchanged', () => {
    assert.strictEqual(resolveTemplateAssetSrc('blob:http://localhost/abc'), 'blob:http://localhost/abc');
    assert.strictEqual(resolveTemplateAssetSrc('data:image/png;base64,AAA'), 'data:image/png;base64,AAA');
  });

  await t.test('leaves bundled static template paths unchanged', () => {
    assert.strictEqual(resolveTemplateAssetSrc('/templates/aetheria/x.png'), '/templates/aetheria/x.png');
  });

  await t.test('rejects external or empty srcs', () => {
    assert.strictEqual(resolveTemplateAssetSrc('//evil.com/x'), undefined);
    assert.strictEqual(resolveTemplateAssetSrc('https://x'), undefined);
    assert.strictEqual(resolveTemplateAssetSrc(''), undefined);
    assert.strictEqual(resolveTemplateAssetSrc(undefined), undefined);
  });
});
