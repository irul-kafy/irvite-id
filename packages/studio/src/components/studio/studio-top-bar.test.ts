import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudioTopBar } from './studio-top-bar';

const noop = () => undefined;
const render = (forEvent: boolean) =>
  renderToStaticMarkup(
    React.createElement(StudioTopBar, {
      mode: 'edit',
      templateId: forEvent ? undefined : 't1',
      forEvent,
      name: 'Rani & Dimas',
      onRename: noop,
      saveStatus: 'saved',
      canUndo: false,
      canRedo: false,
      onUndo: noop,
      onRedo: noop,
      focus: 'cover',
      onFocusChange: noop,
      device: 'mobile',
      onDeviceChange: noop,
      onReplay: noop,
      onBack: noop,
      isSuperAdmin: !forEvent,
      saving: false,
      onPublish: noop,
      onSaveDraft: noop,
      onDuplicate: noop,
      onSwitchToImport: noop,
      themeCode: '',
      onThemeCodeChange: noop,
      menuOpen: true,
      onMenuOpenChange: noop,
    }),
  );

test('an event shows its title and both save buttons, nothing of the catalog', () => {
  const html = render(true);
  assert.match(html, /Rani &amp; Dimas/);
  assert.match(html, />Simpan draf<\/button>/);
  assert.match(html, />Tayangkan desain<\/button>/);
  assert.match(html, /aria-label="Kembali ke acara"/);
  assert.doesNotMatch(html, /Nama template|Duplikat|Impor paket ZIP|Kode template|Pratinjau</);
});

test('a template keeps its own bar', () => {
  const html = render(false);
  assert.match(html, /aria-label="Nama template"/);
  assert.match(html, />Tayangkan<\/button>/);
  assert.match(html, /Duplikat/);
  assert.match(html, /\/templates\/t1\/preview/);
});
