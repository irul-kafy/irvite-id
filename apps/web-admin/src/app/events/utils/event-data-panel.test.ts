import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudioPanel } from '../../templates/components/studio/studio-rail';
import { ContentSaveBar } from '../[eventId]/components/template-content-editor';
import { contentKey, EventDataPanel } from '../[eventId]/design/event-data-panel';
import { formatDateTime } from './event-design';

const noop = () => undefined;
const detail = {
  title: 'Rani & Dimas',
  eventDate: '2027-02-14T02:00:00.000Z',
  locationDetails: 'Gedung Serbaguna, Bandung',
  templateId: 't1',
  content: { partnerOneName: 'Rani', timeZone: 'Asia/Makassar' },
};

test('the data panel says when guests see the data and where the date is changed', () => {
  const html = renderToStaticMarkup(
    React.createElement(EventDataPanel, { eventId: 'e 1', detail, onSaved: noop, onDirtyChange: noop }),
  );
  assert.match(html, /Data acara langsung terlihat tamu setelah disimpan\./);
  assert.match(html, /Rani &amp; Dimas/);
  assert.match(html, /14 Feb 2027, 10\.00/);
  assert.match(html, /Gedung Serbaguna, Bandung/);
  assert.match(html, /<a href="\/events\/e%201\/edit" target="_blank"[^>]*>Ubah tanggal dan lokasi/);
});

test('what the form saved and what the server then sends back count as the same content', () => {
  assert.equal(
    contentKey({ _schemaVersion: 1, partnerTwoName: 'Dimas', partnerOneName: 'Rani', quote: '' }),
    contentKey({ partnerOneName: 'Rani', partnerTwoName: 'Dimas' }),
  );
  assert.notEqual(contentKey({ partnerOneName: 'Rani' }), contentKey({ partnerOneName: 'Rina' }));
});

test('the save button reads "Simpan data" in the studio and keeps its label in the Konten tab', () => {
  const bar = (saveLabel?: string) =>
    renderToStaticMarkup(React.createElement(ContentSaveBar, { dirty: true, saving: false, onSave: noop, saveLabel }));
  assert.match(bar('Simpan data'), />Simpan data<\/button>/);
  assert.match(bar(), />Simpan Konten<\/button>/);
});

test('the event data stays mounted while another panel is open', () => {
  const render = (tab: 'aset' | 'data') =>
    renderToStaticMarkup(
      React.createElement(StudioPanel, { tab, dataPanel: React.createElement('input', { name: 'isian' }) }, 'isi panel'),
    );
  assert.match(render('aset'), /<div hidden=""><input name="isian"\/><\/div>/);
  assert.match(render('data'), /<div><input name="isian"\/><\/div>/);
});

test('dates are written in the time zone of the event', () => {
  assert.equal(formatDateTime('2026-12-25T07:10:00.000Z'), '25 Des 2026, 14.10');
  assert.equal(formatDateTime('2026-12-25T07:10:00.000Z', 'Asia/Jayapura'), '25 Des 2026, 16.10');
  assert.equal(formatDateTime('2026-12-25T07:10:00.000Z', 'bukan zona'), '25 Des 2026, 14.10');
  assert.equal(formatDateTime('kosong'), '-');
});
