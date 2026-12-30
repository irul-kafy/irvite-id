import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { STUDIO_FRAMES, fitScale, isStudioRoute } from './studio-layout';

test('mobile fit uses stage height minus reserved room over the 844 px frame', () => {
  const s = fitScale({ w: 900, h: 680 }, 'mobile');
  assert.ok(Math.abs(s - (680 - 130) / 844) < 1e-9, `got ${s}`);
});

test('mobile fit is limited by width on a narrow stage', () => {
  const s = fitScale({ w: 300, h: 2000 }, 'mobile');
  assert.ok(Math.abs(s - (300 - 48) / 390) < 1e-9, `got ${s}`);
});

test('fit scale never exceeds 1', () => {
  assert.strictEqual(fitScale({ w: 4000, h: 3000 }, 'mobile'), 1);
  assert.strictEqual(fitScale({ w: 4000, h: 3000 }, 'desktop'), 1);
});

test('desktop frame is scaled to the stage width', () => {
  const s = fitScale({ w: 688, h: 900 }, 'desktop');
  assert.ok(Math.abs(s - (688 - 48) / 1280) < 1e-9, `got ${s}`);
  assert.deepStrictEqual(STUDIO_FRAMES.desktop, { w: 1280, h: 800 });
  assert.deepStrictEqual(STUDIO_FRAMES.mobile, { w: 390, h: 844 });
});

test('tiny or invalid stages still give a small positive scale', () => {
  for (const stage of [{ w: 0, h: 0 }, { w: -5, h: 100 }, { w: Number.NaN, h: 600 }]) {
    const s = fitScale(stage, 'mobile');
    assert.ok(s > 0 && s <= 1 && Number.isFinite(s), `got ${s}`);
  }
});

test('isStudioRoute matches only the create and edit studio pages', () => {
  assert.strictEqual(isStudioRoute('/templates/create'), true);
  assert.strictEqual(isStudioRoute('/templates/abc/edit'), true);
  assert.strictEqual(isStudioRoute('/templates/abc/edit/'), true);
  assert.strictEqual(isStudioRoute('/templates'), false);
  assert.strictEqual(isStudioRoute('/templates/abc/preview'), false);
  assert.strictEqual(isStudioRoute('/templates/abc'), false);
  assert.strictEqual(isStudioRoute('/templates/a/b/edit'), false);
  assert.strictEqual(isStudioRoute('/events/create'), false);
  assert.strictEqual(isStudioRoute(''), false);
});

test('the design page of an event is a studio page', () => {
  assert.strictEqual(isStudioRoute('/events/abc/design'), true);
  assert.strictEqual(isStudioRoute('/events/abc/design/'), true);
  assert.strictEqual(isStudioRoute('/events/abc'), false);
  assert.strictEqual(isStudioRoute('/events/abc/design/x'), false);
});

test('tryMode fitScale uses full viewport height cleanly for both mobile and desktop', () => {
  const normalMobile = fitScale({ w: 1280, h: 720 }, 'mobile');
  const tryMobile = fitScale({ w: 1280, h: 720 }, 'mobile', { tryMode: true });
  assert.ok(Math.abs(tryMobile - (720 - 92) / 844) < 1e-9, `got ${tryMobile}`);
  assert.ok(tryMobile > normalMobile, `expected tryMobile (${tryMobile}) > normalMobile (${normalMobile})`);

  const tryDesktop = fitScale({ w: 1280, h: 720 }, 'desktop', { tryMode: true });
  const expectedDesktop = Math.min((1280 - 56) / 1280, (720 - 92) / 800);
  assert.ok(Math.abs(tryDesktop - expectedDesktop) < 1e-9, `got ${tryDesktop}`);
});

test('tryMode CSS keeps .sx-try-frame positioned at top level and never overrides top-bar .sx-try-btn', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../components/studio/studio.css'), 'utf8');
  assert.match(css, /\.sx-stage--try\s*\{[^}]*position:\s*fixed/);
  assert.match(css, /\.sx-try-frame\s*\{[^}]*position:\s*absolute[^}]*transform-origin:\s*0 0/);
  assert.doesNotMatch(css, /\.sx-try-btn\s*\{[^}]*width:\s*30px/);
});
