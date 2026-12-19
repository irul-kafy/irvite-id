import test from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChipRow } from './inspector-controls';

test('ChipRow uses studio seg classes and marks the pressed option', () => {
  const html = renderToStaticMarkup(
    React.createElement(ChipRow, {
      label: 'Isi foto',
      options: [
        { id: 'cover', label: 'Penuh' },
        { id: 'contain', label: 'Utuh' },
      ],
      value: 'contain',
      onChange: () => {},
    }),
  );
  assert.match(html, /class="sx-seg sx-seg--wrap"/);
  assert.doesNotMatch(html, /irv-chip/);
  assert.match(html, /<button type="button" aria-pressed="false">Penuh<\/button>/);
  assert.match(html, /<button type="button" class="on" aria-pressed="true">Utuh<\/button>/);
});
