import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BINDING_DATA_LABELS, BINDING_GROUPS, BINDING_OPTION_LABELS, ElementTabBody } from '../components/studio-element-inspector';
import { PanelAdd } from '../components/studio/panel-add';
import { createElementPreset } from './element-presets';
import { WIDGET_LABELS, addElementToBlock, createBlock, validateBlocks } from './studio-blocks';
import { isStyleableWidget } from './widget-style';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';

const THEME = { primaryColor: '#19382C', secondaryColor: '#C5A365', backgroundColor: '#FAF7F0', textColor: '#1C2420' };
const APPS = path.join(__dirname, '../../../../..');
const read = (file: string) => readFileSync(path.join(APPS, file), 'utf8');
/** String literals of `const NAME = [ … ]` or `@IsIn([ … ]) name`. */
const literals = (source: string) => [...source.matchAll(/['"]([A-Za-z]+)['"]/g)].map((m) => m[1]).sort();
const between = (source: string, from: string, to: string) => {
  const start = source.indexOf(from);
  assert.ok(start >= 0, from);
  return source.slice(start + from.length, source.indexOf(to, start + from.length));
};
const isIn = (source: string, field: string) => {
  const end = source.indexOf(`  ${field}?:`);
  assert.ok(end > 0, field);
  return source.slice(source.lastIndexOf('@IsIn([', end), end);
};

const normalizer = read('web-invitation/src/utils/config-normalizer.ts');
const dto = read('api-server/src/templates/dto/template-config.dto.ts');

test('the studio, the guest page and the API know the same data keys', () => {
  const studio = Object.keys(BINDING_OPTION_LABELS).sort();
  assert.deepEqual(literals(between(normalizer, 'BINDING_KEYS', '];').split('=')[1]), studio);
  assert.deepEqual(literals(isIn(dto, 'bindingKey')), studio);
});

test('the studio, the guest page and the API know the same widgets', () => {
  const studio = Object.keys(WIDGET_LABELS).sort();
  assert.deepEqual(literals(between(normalizer, 'WIDGET_KEYS', '];').split('=')[1]), studio);
  assert.deepEqual(literals(isIn(dto, 'widgetKey')), studio);
});

test('every data key is offered once, in a group, with its labels', () => {
  const offered = BINDING_GROUPS.flatMap((g) => g.keys);
  assert.deepEqual([...offered].sort(), Object.keys(BINDING_OPTION_LABELS).filter((k) => k !== 'none').sort());
  assert.equal(new Set(offered).size, offered.length);
  for (const key of offered) {
    assert.ok(BINDING_OPTION_LABELS[key], key);
    assert.ok(BINDING_DATA_LABELS[key], key);
  }
  assert.equal(new Set(Object.values(BINDING_OPTION_LABELS)).size, offered.length + 1);
});

test('the inspector lists the new couple data and says when the text is hidden', () => {
  const element = { ...createElementPreset('text', THEME), bindingKey: 'prayer' } as CanvasElement;
  const html = renderToStaticMarkup(React.createElement(ElementTabBody, { element, tab: 'isi', onPatch: () => {} }));
  for (const text of ['Nama Lengkap Mempelai Wanita', 'Keluarga Mempelai Pria', 'Kutipan', 'Doa', 'Nama Acara Kedua', 'Alamat Acara Kedua']) {
    assert.match(html, new RegExp(`<option[^>]*>${text}</option>`), text);
  }
  assert.match(html, /<optgroup label="Acara kedua">/);
  assert.match(html, /tersambung ke data doa/);
  assert.match(html, /teks ini tidak tampil di undangan/);
});

test('story, schedule, gift and wishes can be added once from Tambah and take the widget style', () => {
  const cover = createBlock('cover');
  const block = createBlock('custom');
  let config = { version: 1, layoutMode: 'blocks', renderRevision: 2, theme: THEME, blocks: [cover, block] } as unknown as TemplateConfigV1;
  for (const kind of ['story', 'schedule', 'gift', 'wishes'] as const) {
    const el = createElementPreset(kind, THEME);
    assert.ok(isStyleableWidget(el), kind);
    config = addElementToBlock(config, block.id, el);
    assert.equal(config.blocks![1].elements.at(-1)?.widgetKey, kind);
    assert.equal(addElementToBlock(config, cover.id, createElementPreset(kind, THEME)), config);
  }
  assert.deepEqual(validateBlocks(config), []);
  const html = renderToStaticMarkup(
    React.createElement(PanelAdd, {
      blocks: config.blocks!, renderRevision: 2, onAdd: () => {}, onDragStateChange: () => {}, invitationOrigin: 'http://localhost:3002',
      ornamentColor: '#C5A365', templateOrnaments: [], onAddLibraryOrnament: () => {}, onAddTemplateOrnament: () => {}, onUploadPhoto: () => {},
    }),
  );
  for (const label of ['Cerita', 'Susunan acara', 'Hadiah', 'Ucapan']) {
    assert.match(html, new RegExp(`<button[^>]*disabled[^>]*title="Sudah dipakai di bagian[^>]*>.*?</svg>${label}</button>`), label);
  }
});
