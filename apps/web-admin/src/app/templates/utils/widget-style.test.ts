import test from 'node:test';
import assert from 'node:assert';
import type { CanvasElement } from './template-studio-model';
import { WIDGET_STYLE_LIMITS, isStyleableWidget, patchWidgetStyle, widgetStyleErrors } from './widget-style';

const w = (over: Partial<CanvasElement> = {}): CanvasElement =>
  ({ id: 'w1', kind: 'widget', widgetKey: 'rsvp', label: 'RSVP', x: 0, y: 0, width: 100, ...over }) as CanvasElement;

test('WIDGET_STYLE_LIMITS', () => {
  assert.deepStrictEqual(WIDGET_STYLE_LIMITS, {
    borderWidth: { min: 0, max: 20, step: 1 },
    cornerRadius: { min: 0, max: 80, step: 1 },
  });
});

test('isStyleableWidget is true for the seven data widgets and legacy rsvpQr', () => {
  for (const widgetKey of ['eventDetails', 'countdown', 'map', 'rsvp', 'rsvpQr', 'guestQr', 'gift', 'wishes'] as const) {
    assert.strictEqual(isStyleableWidget(w({ widgetKey })), true, widgetKey);
  }
  assert.strictEqual(isStyleableWidget(w({ widgetKey: 'gallery' })), false);
  assert.strictEqual(isStyleableWidget(w({ kind: 'text', widgetKey: undefined })), false);
  assert.strictEqual(isStyleableWidget(w({ widgetKey: undefined })), false);
});

test('widgetStyleErrors accepts bounds and absent', () => {
  assert.deepStrictEqual(widgetStyleErrors(w(), 2), []);
  const colors = { textColor: '#112233', accentColor: '#AABBCC', backgroundColor: '#11223380', borderColor: '#FFFFFF', fontFamily: 'LORA' as const };
  assert.deepStrictEqual(widgetStyleErrors(w({ widgetStyle: { ...colors, borderWidthPx: 0, cornerRadiusPx: 0 } }), 2), []);
  assert.deepStrictEqual(widgetStyleErrors(w({ widgetStyle: { ...colors, borderWidthPx: 20, cornerRadiusPx: 80 } }), 2), []);
  assert.deepStrictEqual(widgetStyleErrors(w({ widgetStyle: {} }), 2), []);
});

test('widgetStyleErrors messages', () => {
  const ws = { textColor: '#112233' };
  assert.deepStrictEqual(widgetStyleErrors(w({ widgetStyle: ws }), 1), ['Gaya widget pada "RSVP" hanya untuk template revisi 2']);
  assert.deepStrictEqual(widgetStyleErrors(w({ kind: 'text', widgetKey: undefined, widgetStyle: ws }), 2), [
    'Elemen "RSVP" tidak bisa memakai gaya widget',
  ]);
  assert.deepStrictEqual(widgetStyleErrors(w({ widgetKey: 'gallery', widgetStyle: ws }), 2), [
    'Elemen "RSVP" tidak bisa memakai gaya widget',
  ]);
  for (const bad of [null, []]) {
    assert.deepStrictEqual(widgetStyleErrors(w({ widgetStyle: bad as never }), 2), ['Gaya widget pada "RSVP" tidak valid']);
  }
  const one = (widgetStyle: object) => widgetStyleErrors(w({ widgetStyle: widgetStyle as never }), 2);
  assert.deepStrictEqual(one({ textColor: '#11223380' }), ['Warna teks widget pada "RSVP" tidak valid']);
  assert.deepStrictEqual(one({ textColor: 'red' }), ['Warna teks widget pada "RSVP" tidak valid']);
  assert.deepStrictEqual(one({ accentColor: '#11223380' }), ['Warna aksen widget pada "RSVP" tidak valid']);
  assert.deepStrictEqual(one({ backgroundColor: '#abc' }), ['Warna latar widget pada "RSVP" tidak valid']);
  assert.deepStrictEqual(one({ borderColor: '#1234567' }), ['Warna garis widget pada "RSVP" tidak valid']);
  assert.deepStrictEqual(one({ borderWidthPx: 21 }), ['Tebal garis widget pada "RSVP" harus 0–20 px']);
  assert.deepStrictEqual(one({ borderWidthPx: Number.NaN }), ['Tebal garis widget pada "RSVP" harus 0–20 px']);
  assert.deepStrictEqual(one({ borderWidthPx: -1 }), ['Tebal garis widget pada "RSVP" harus 0–20 px']);
  assert.deepStrictEqual(one({ cornerRadiusPx: 81 }), ['Sudut widget pada "RSVP" harus 0–80 px']);
  assert.deepStrictEqual(one({ fontFamily: 'COMIC' }), ['Font widget pada "RSVP" tidak valid']);
});

test('patchWidgetStyle merges without mutating current', () => {
  const current = { textColor: '#112233' };
  const next = patchWidgetStyle(current, { borderWidthPx: 2 });
  assert.deepStrictEqual(next, { textColor: '#112233', borderWidthPx: 2 });
  assert.deepStrictEqual(current, { textColor: '#112233' });
  assert.notStrictEqual(next, current);
});

test('patchWidgetStyle returns undefined when nothing is left', () => {
  assert.strictEqual(patchWidgetStyle({ textColor: '#112233' }, { textColor: undefined }), undefined);
  assert.strictEqual(patchWidgetStyle(undefined, {}), undefined);
  assert.deepStrictEqual(patchWidgetStyle({ textColor: '#112233', borderWidthPx: 2 }, { textColor: undefined }), { borderWidthPx: 2 });
});

test('patchWidgetStyle keeps a zero value', () => {
  assert.deepStrictEqual(patchWidgetStyle(undefined, { borderWidthPx: 0 }), { borderWidthPx: 0 });
  assert.deepStrictEqual(patchWidgetStyle({ cornerRadiusPx: 5 }, { cornerRadiusPx: 0 }), { cornerRadiusPx: 0 });
});
