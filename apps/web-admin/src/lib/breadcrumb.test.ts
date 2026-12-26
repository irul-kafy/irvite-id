import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildBreadcrumbs } from './breadcrumb';

const EVENT_ID = 'c6b4f188-9f17-4a25-8f32-e95026702349';
const GUEST_ID = '3b07f766-a69f-4221-a2e3-e1144ac53e23';
const APP_DIR = fileURLToPath(new URL('../app', import.meta.url));

function listRoutes(dir = APP_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return listRoutes(full);
    if (entry.name !== 'page.tsx') return [];
    return ['/' + relative(APP_DIR, dir).split(sep).join('/')];
  });
}

test('id tamu di halaman edit tampil tanpa tautan, induknya tetap bertautan', () => {
  assert.deepEqual(buildBreadcrumbs(`/events/${EVENT_ID}/guests/${GUEST_ID}/edit`), [
    { label: 'Events', href: '/events' },
    { label: 'ID: c6b4f188…', href: `/events/${EVENT_ID}` },
    { label: 'Guests', href: `/events/${EVENT_ID}/guests` },
    { label: 'ID: 3b07f766…', href: null },
    { label: 'Edit', href: `/events/${EVENT_ID}/guests/${GUEST_ID}/edit` },
  ]);
});

test('halaman akun klien memakai nama yang sama dengan menunya', () => {
  assert.deepEqual(buildBreadcrumbs('/client-accounts'), [
    { label: 'Akun Klien', href: '/client-accounts' },
  ]);
});

test('slug template tampil tanpa tautan', () => {
  assert.equal(buildBreadcrumbs('/templates/garden-rose/edit')[1].href, null);
});

test('halaman bernama tetap (create, import) tetap punya alamat', () => {
  assert.equal(buildBreadcrumbs('/templates/create')[1].href, '/templates/create');
  assert.equal(
    buildBreadcrumbs(`/events/${EVENT_ID}/guests/import`)[3].href,
    `/events/${EVENT_ID}/guests/import`,
  );
});

test('setiap tautan breadcrumb di semua halaman menuju halaman yang ada', () => {
  const routes = listRoutes();
  assert.ok(routes.length > 20);
  const matchers = routes.map(
    (route) => new RegExp('^' + route.replace(/\[[^\]]+\]/g, '[^/]+') + '$'),
  );
  const broken = routes.flatMap((route) =>
    buildBreadcrumbs(route.replace(/\[[^\]]+\]/g, EVENT_ID))
      .filter(({ href }) => href !== null && !matchers.some((m) => m.test(href)))
      .map(({ href }) => `${route} -> ${href}`),
  );
  assert.deepEqual(broken, []);
});
