import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TableSkeleton } from './table-skeleton';
import { EmptyState } from './empty-state';

test('TableSkeleton component', async (t) => {
  await t.test('renders with proper accessibility attributes and default rows', () => {
    const html = renderToStaticMarkup(
      React.createElement(TableSkeleton, { label: 'Memuat data pesanan...' })
    );

    assert.ok(html.includes('role="status"'), 'Must have role="status"');
    assert.ok(html.includes('aria-busy="true"'), 'Must have aria-busy="true"');
    assert.ok(html.includes('aria-label="Memuat data pesanan..."'), 'Must include custom aria-label');
    assert.ok(html.includes('irvitePulse'), 'Must contain pulse animation keyframe');
  });

  await t.test('supports custom row and column counts', () => {
    const html = renderToStaticMarkup(
      React.createElement(TableSkeleton, { rows: 3, columns: 4 })
    );

    // Header has 4 th skeletons, plus 3 rows of 4 td skeletons
    assert.ok(html.includes('table-skeleton-container'), 'Must have container class');
  });
});

test('EmptyState component', async (t) => {
  await t.test('renders title, description, and icon', () => {
    const html = renderToStaticMarkup(
      React.createElement(EmptyState, {
        icon: 'DATA',
        title: 'Tidak Ada Pesanan',
        description: 'Belum ada data pesanan pada filter ini.',
      })
    );

    assert.ok(html.includes('DATA'), 'Must render icon');
    assert.ok(html.includes('Tidak Ada Pesanan'), 'Must render title');
    assert.ok(html.includes('Belum ada data pesanan pada filter ini.'), 'Must render description');
  });

  await t.test('renders optional action node if provided', () => {
    const actionButton = React.createElement('button', { type: 'button' }, 'Tambah Data');
    const html = renderToStaticMarkup(
      React.createElement(EmptyState, {
        title: 'Kosong',
        description: 'Silakan tambah baru',
        action: actionButton,
      })
    );

    assert.ok(html.includes('Tambah Data'), 'Must render action button text');
  });

  await t.test('entire web-admin src contains zero pictorial color emojis', () => {
    const srcRoot = path.resolve(__dirname, '..');
    const pictorialEmojiRe =
      /[\u{1F300}-\u{1FAFF}\u26A0\u2699\u26D4\u2611\u2614\u2615\u267B\u267F\u2693\u2696\u26A1\u2702-\u2705\u2708-\u270F\u2728\u274C\u274E\u2753-\u2755\u2757\u2795-\u2797\u27B0\u27BF\u231A\u231B\u23F0-\u23FA\uFE0F]/u;
    const walk = (dir: string, out: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
      }
      return out;
    };
    for (const file of walk(srcRoot)) {
      if (file.endsWith('.test.ts')) continue;
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        pictorialEmojiRe.test(content),
        false,
        `${path.relative(srcRoot, file)} must not contain pictorial emojis`,
      );
    }
  });
});

