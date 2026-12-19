import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from './escape-html';

test('escapeHtml encodes the five HTML-significant characters', () => {
  assert.equal(
    escapeHtml(`<img src=x onerror="alert('x')">&`),
    '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;',
  );
});

test('escapeHtml leaves plain text unchanged', () => {
  assert.equal(escapeHtml('Raras & Bagas'), 'Raras &amp; Bagas');
  assert.equal(escapeHtml('Bank BCA 1234567890'), 'Bank BCA 1234567890');
});

test('escapeHtml does not double-escape the ampersand order', () => {
  assert.equal(escapeHtml('&lt;'), '&amp;lt;');
});
