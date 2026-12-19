import { expect, test, type Page } from '@playwright/test';
import {
  FIXTURE_NAMES,
  coverBlankConfig,
  photoRev1Assets,
  photoRev1Config,
  photoShapesAssets,
  resizeRotatedConfig,
} from '../../apps/web-invitation/src/dev-fixtures/fixtures';
import { upgradeToRevision2 } from '../../apps/web-admin/src/app/templates/utils/render-revision';
import { createBlankStudioConfig } from '../../apps/web-admin/src/app/templates/utils/studio-initial';
import type { TemplateConfigV1 } from '../../apps/web-admin/src/app/templates/utils/template-studio-model';

interface Injected {
  config: Record<string, unknown>;
  assets?: Record<number, string>;
  opened?: boolean;
  interactive?: boolean;
}

async function open(page: Page, url: string, injected?: Injected): Promise<void> {
  if (injected) await page.addInitScript((f) => { (window as unknown as { __IRVITE_FIXTURE__: Injected }).__IRVITE_FIXTURE__ = f; }, injected);
  await page.goto(url);
  await page.waitForSelector('[data-fixture-ready="true"]');
  // Next dev overlay badge would end up in screenshots.
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
}

// 1. Screenshots ---------------------------------------------------------------------------
for (const name of FIXTURE_NAMES) {
  test(`screenshot: ${name}`, async ({ page }) => {
    await open(page, `/dev/render?name=${name}`);
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true, animations: 'disabled' });
  });
}

test('cover-blank fixture matches createBlankStudioConfig (block ids are random)', () => {
  const strip = (c: unknown) => {
    const copy = JSON.parse(JSON.stringify(c)) as { blocks: Array<{ id?: string }> };
    for (const b of copy.blocks) delete b.id;
    return copy;
  };
  expect(strip(coverBlankConfig())).toEqual(strip(createBlankStudioConfig()));
});

// 2. Upgrade geometry ----------------------------------------------------------------------
interface PhotoMetrics {
  rect: { x: number; y: number; width: number; height: number };
  borderWidth: string;
  borderColor: string;
  radius: number[];
  boxShadow: string;
}

/** Rendered height of every block (`#blk-<id>`). */
async function measureBlocks(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const out: Record<string, number> = {};
    document.querySelectorAll<HTMLElement>('[id^="blk-"]').forEach((b) => {
      out[b.id] = b.getBoundingClientRect().height;
    });
    return out;
  });
}

/** Visual frame of every photo: the parent of the <img> inside each element wrapper. */
async function measurePhotos(page: Page): Promise<Record<string, PhotoMetrics>> {
  return page.evaluate(() => {
    const out: Record<string, PhotoMetrics> = {};
    document.querySelectorAll<HTMLElement>('[data-element-id]').forEach((wrapper) => {
      const frame = wrapper.querySelector('img')?.parentElement;
      if (!frame) return;
      const r = frame.getBoundingClientRect();
      const cs = getComputedStyle(frame);
      // Effective corner radii (CSS scales radii down when neighbours overlap), in the same px as the rect.
      const zoom = r.width / (frame as HTMLElement).offsetWidth || 1;
      const px = (v: string, ref: number) => (v.endsWith('%') ? (parseFloat(v) / 100) * ref : parseFloat(v) * zoom);
      const corners = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(
        (v) => px(v.split(' ')[0], r.width),
      );
      const [tl, tr, br, bl] = corners;
      const f = Math.min(1, r.width / (tl + tr || 1), r.width / (bl + br || 1), r.height / (tl + bl || 1), r.height / (tr + br || 1));
      out[wrapper.dataset.elementId as string] = {
        rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        borderWidth: cs.borderTopWidth,
        borderColor: cs.borderTopColor,
        radius: corners.map((c) => Math.round(c * f * 10) / 10),
        boxShadow: cs.boxShadow,
      };
    });
    return out;
  });
}

test('upgrade geometry: revision 1 and upgradeToRevision2 render the same photo boxes', async ({ page, context }) => {
  const rev1 = photoRev1Config();
  const assets = photoRev1Assets();
  await open(page, '/dev/render', { config: rev1, assets, opened: true });
  const before = await measurePhotos(page);
  const blocksBefore = await measureBlocks(page);

  const upgraded = upgradeToRevision2(rev1 as unknown as TemplateConfigV1, 'blocks');
  expect(upgraded.renderRevision).toBe(2);
  const page2 = await context.newPage();
  await page2.setViewportSize(page.viewportSize() ?? { width: 390, height: 844 });
  await open(page2, '/dev/render', { config: upgraded as unknown as Record<string, unknown>, assets, opened: true });
  const after = await measurePhotos(page2);
  const blocksAfter = await measureBlocks(page2);
  expect(Object.keys(blocksBefore)).toContain('blk-blk_last');
  expect(Object.keys(blocksAfter).sort()).toEqual(Object.keys(blocksBefore).sort());
  for (const id of Object.keys(blocksBefore)) {
    expect(Math.abs(blocksAfter[id] - blocksBefore[id]), `block ${id} height`).toBeLessThanOrEqual(1);
  }

  const ids = Object.keys(before);
  expect(ids.length).toBeGreaterThanOrEqual(5);
  expect(Object.keys(after).sort()).toEqual([...ids].sort());
  for (const id of ids) {
    const a = before[id];
    const b = after[id];
    for (const k of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(a.rect[k] - b.rect[k]), `${id} rect.${k}`).toBeLessThanOrEqual(1);
    }
    expect(b.borderWidth, `${id} border width`).toBe(a.borderWidth);
    expect(b.borderColor, `${id} border colour`).toBe(a.borderColor);
    b.radius.forEach((r, i) => expect(Math.abs(r - a.radius[i]), `${id} radius ${i}`).toBeLessThanOrEqual(1));
    expect(b.boxShadow, `${id} shadow`).toBe(a.boxShadow);
  }
});

// 3. Resize on a rotated element -----------------------------------------------------------
test('resize: e handle on a 45 degree photo keeps the west edge fixed', async ({ page }) => {
  await open(page, '/dev/render', {
    config: resizeRotatedConfig(),
    assets: { 0: photoShapesAssets()[3] },
    opened: true,
    interactive: true,
  });
  const wrapper = page.locator('[data-element-id="resize_photo"]');
  await wrapper.click();
  const handleE = wrapper.locator('.gt-blk-handle--e');
  const handleW = wrapper.locator('.gt-blk-handle--w');
  await expect(handleE).toBeVisible();

  const centre = async (loc: typeof handleW) => {
    const b = (await loc.boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const wBefore = await centre(handleW);
  const eStart = await centre(handleE);
  const viewportWidth = page.viewportSize()!.width;
  const scale = Math.min(viewportWidth, 480) / 390;

  // Drag 40 client px along the rotated east axis, so local width grows by 40 / scale design px.
  const dist = 40;
  const dx = dist * Math.cos(Math.PI / 4);
  const dy = dist * Math.sin(Math.PI / 4);
  await page.mouse.move(eStart.x, eStart.y);
  await page.mouse.down();
  await page.mouse.move(eStart.x + dx / 2, eStart.y + dy / 2, { steps: 4 });
  await page.mouse.move(eStart.x + dx, eStart.y + dy, { steps: 4 });
  const wDuring = await centre(handleW);
  await page.mouse.up();

  expect(Math.abs(wDuring.x - wBefore.x), 'west edge x').toBeLessThanOrEqual(1);
  expect(Math.abs(wDuring.y - wBefore.y), 'west edge y').toBeLessThanOrEqual(1);

  const last = await page.evaluate(
    () => (window as unknown as { __IRVITE_LAST_TRANSFORM__?: { elementId: string; width?: number; x?: number; y?: number; heightPx?: number } }).__IRVITE_LAST_TRANSFORM__,
  );
  expect(last?.elementId).toBe('resize_photo');
  expect(last?.width).toBeDefined();
  expect(Math.abs((last!.width as number) - (150 + dist / scale))).toBeLessThanOrEqual(1.5);

  // The committed patch must keep the west-edge midpoint fixed in design px (box starts at 120,150, 150x150, rotated 45deg).
  const rad = Math.PI / 4;
  const westEdge = (x: number, y: number, w: number, h: number) => ({
    x: x + w / 2 - (w / 2) * Math.cos(rad),
    y: y + h / 2 - (w / 2) * Math.sin(rad),
  });
  const h = last!.heightPx ?? 150;
  const before = westEdge(120, 150, 150, 150);
  const after = westEdge(last!.x ?? 120, last!.y ?? 150, last!.width as number, h);
  expect(Math.abs(after.x - before.x), 'patch west edge x').toBeLessThanOrEqual(1);
  expect(Math.abs(after.y - before.y), 'patch west edge y').toBeLessThanOrEqual(1);
});

test('resize: the photo frame follows the live box height during a corner drag', async ({ page }) => {
  await open(page, '/dev/render', {
    config: resizeRotatedConfig(),
    assets: { 0: photoShapesAssets()[3] },
    opened: true,
    interactive: true,
  });
  const wrapper = page.locator('[data-element-id="resize_photo"]');
  await wrapper.click();
  const handle = wrapper.locator('.gt-blk-handle--se');
  await expect(handle).toBeVisible();
  const b = (await handle.boundingBox())!;
  const start = { x: b.x + b.width / 2, y: b.y + b.height / 2 };

  const ratio = () =>
    page.evaluate(() => {
      const box = document.querySelector<HTMLElement>('[data-element-id="resize_photo"]')!;
      const frame = box.querySelector('img')!.parentElement as HTMLElement;
      return { box: box.offsetHeight, frame: frame.offsetHeight };
    });
  const before = await ratio();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 20, start.y + 20, { steps: 4 });
  await page.mouse.move(start.x + 60, start.y + 60, { steps: 4 });
  const during = await ratio();
  await page.mouse.up();

  expect(during.box, 'the box really grew').toBeGreaterThan(before.box + 5);
  const r0 = before.frame / before.box;
  const r1 = during.frame / during.box;
  expect(Math.abs(r1 - r0), 'frame height follows the box').toBeLessThanOrEqual(0.02);
});

// 4. Fase C1: snap guides & marquee multi-select -------------------------------------------
test('Fase C1: snap guide shows on 6px center snap and Alt disables snap', async ({ page }) => {
  const c1Config = {
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    theme: { primaryColor: '#7a1f3d', secondaryColor: '#555555', backgroundColor: '#fff8f0', textColor: '#222222' },
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
    sections: [{ id: 'hero', enabled: true, order: 1, variant: 'default' }],
    blocks: [
      { id: 'blk_cov', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
      {
        id: 'blk_c1',
        kind: 'custom',
        label: 'C1',
        height: { mode: 'fixed', px: 500 },
        elements: [
          { id: 'el_box', kind: 'shape', label: 'Box', scope: 'page', positionMode: 'free', x: 100, y: 120, width: 100, heightPx: 60, zIndex: 2, opacity: 1, fillColor: '#7a1f3d' },
        ],
      },
    ],
  };

  await open(page, '/dev/render', { config: c1Config, opened: true, interactive: true });
  const box = page.locator('[data-element-id="el_box"]');
  const bb = (await box.boundingBox())!;
  const viewportWidth = page.viewportSize()!.width;
  const scale = Math.min(viewportWidth, 480) / 390;

  // Frame center is x=195 -> 100px box centered at x=145 (dx = +45 design px).
  // Drag +42 design px (3px away from center -> within 6px snap threshold!).
  const cx = bb.x + bb.width / 2;
  const cy = bb.y + bb.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 42 * scale, cy, { steps: 6 });
  await expect(page.locator('.gt-snap-guide--x').first()).toBeVisible();
  await page.mouse.up();

  const snapped = await page.evaluate(
    () => (window as unknown as { __IRVITE_LAST_TRANSFORM__?: { x?: number } }).__IRVITE_LAST_TRANSFORM__,
  );
  expect(snapped?.x).toBe(145);

  // Now hold Alt and drag +42 design px from start (reload to reset position): no snap guide, x stays ~142.
  await open(page, '/dev/render', { config: c1Config, opened: true, interactive: true });
  const bb2 = (await page.locator('[data-element-id="el_box"]').boundingBox())!;
  const cx2 = bb2.x + bb2.width / 2;
  const cy2 = bb2.y + bb2.height / 2;
  await page.keyboard.down('Alt');
  await page.mouse.move(cx2, cy2);
  await page.mouse.down();
  await page.mouse.move(cx2 + 42 * scale, cy2, { steps: 6 });
  await expect(page.locator('.gt-snap-guide--x')).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.up('Alt');

  const unsnapped = await page.evaluate(
    () => (window as unknown as { __IRVITE_LAST_TRANSFORM__?: { x?: number } }).__IRVITE_LAST_TRANSFORM__,
  );
  expect(unsnapped?.x).toBe(142);
});

test('Fase C1: marquee drag selects free elements and ignores flow elements', async ({ page }) => {
  const c1Config = {
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    theme: { primaryColor: '#7a1f3d', secondaryColor: '#555555', backgroundColor: '#fff8f0', textColor: '#222222' },
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
    sections: [{ id: 'hero', enabled: true, order: 1, variant: 'default' }],
    blocks: [
      { id: 'blk_cov', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
      {
        id: 'blk_m',
        kind: 'custom',
        label: 'Marquee',
        height: { mode: 'fixed', px: 500 },
        elements: [
          { id: 'el_flow', kind: 'text', label: 'Flow', scope: 'page', positionMode: 'flow', x: 0, y: 0, width: 300, zIndex: 1, opacity: 1, text: 'Ikut alur' },
          { id: 'el_f1', kind: 'shape', label: 'F1', scope: 'page', positionMode: 'free', x: 40, y: 100, width: 80, heightPx: 50, zIndex: 2, opacity: 1, fillColor: '#7a1f3d' },
          { id: 'el_f2', kind: 'shape', label: 'F2', scope: 'page', positionMode: 'free', x: 160, y: 120, width: 80, heightPx: 50, zIndex: 2, opacity: 1, fillColor: '#2563eb' },
        ],
      },
    ],
  };

  await open(page, '/dev/render', { config: c1Config, opened: true, interactive: true });
  const section = page.locator('[data-block-id="blk_m"]');
  const sb = (await section.boundingBox())!;
  const viewportWidth = page.viewportSize()!.width;
  const scale = Math.min(viewportWidth, 480) / 390;

  // Drag marquee from empty area (10, 80) to (260, 200) covering both free elements (and overlapping flow area).
  await page.mouse.move(sb.x + 10 * scale, sb.y + 80 * scale);
  await page.mouse.down();
  await page.mouse.move(sb.x + 260 * scale, sb.y + 200 * scale, { steps: 6 });
  await expect(page.locator('.gt-marquee')).toBeVisible();
  await page.mouse.up();

  const picked = await page.evaluate(
    () => (window as unknown as { __IRVITE_LAST_MULTI_SELECT__?: { blockId: string; elementIds: string[] } }).__IRVITE_LAST_MULTI_SELECT__,
  );
  expect(picked).toEqual({ blockId: 'blk_m', elementIds: ['el_f1', 'el_f2'] });
  await expect(page.locator('[data-element-id="el_f1"]')).toHaveClass(/gt-free-el--selected/);
  await expect(page.locator('[data-element-id="el_f2"]')).toHaveClass(/gt-free-el--selected/);
  await expect(page.locator('[data-element-id="el_flow"]')).not.toHaveClass(/gt-free-el--selected/);
});
