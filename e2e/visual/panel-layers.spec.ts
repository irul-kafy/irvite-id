import { expect, test, type Page } from '@playwright/test';

interface Injected {
  config: Record<string, unknown>;
  opened?: boolean;
  interactive?: boolean;
}

async function open(page: Page, injected: Injected): Promise<void> {
  await page.addInitScript((f) => {
    (window as unknown as { __IRVITE_FIXTURE__: Injected }).__IRVITE_FIXTURE__ = f;
  }, injected);
  await page.goto('/dev/render');
  await page.waitForSelector('[data-fixture-ready="true"]');
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
}

test('Fase C2 layers: hidden element is omitted in guest view and locked element resists drag in preview', async ({ page }) => {
  const config = {
    version: 1,
    layoutMode: 'blocks',
    renderRevision: 2,
    theme: { primaryColor: '#7a1f3d', secondaryColor: '#555555', backgroundColor: '#fff8f0', textColor: '#222222' },
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'LORA' },
    sections: [{ id: 'hero', enabled: true, order: 1, variant: 'default' }],
    blocks: [
      { id: 'blk_cov', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
      {
        id: 'blk_layers',
        kind: 'custom',
        label: 'Uji Lapisan',
        height: { mode: 'fixed', px: 500 },
        elements: [
          {
            id: 'el_hidden',
            kind: 'text',
            label: 'Teks Tersembunyi',
            text: 'RAHASIA_TERSEMBUNYI',
            scope: 'page',
            positionMode: 'free',
            hidden: true,
            x: 40,
            y: 40,
            width: 240,
            zIndex: 3,
            opacity: 1,
          },
          {
            id: 'el_locked',
            kind: 'shape',
            label: 'Kotak Terkunci',
            scope: 'page',
            positionMode: 'free',
            locked: true,
            x: 80,
            y: 120,
            width: 120,
            heightPx: 60,
            zIndex: 2,
            opacity: 1,
            fillColor: '#7a1f3d',
          },
          {
            id: 'el_flow_1',
            kind: 'text',
            label: 'Alur 1',
            text: 'ALUR_PERTAMA',
            scope: 'page',
            positionMode: 'flow',
            x: 0,
            y: 0,
            width: 300,
            zIndex: 1,
            opacity: 1,
          },
          {
            id: 'el_flow_2',
            kind: 'text',
            label: 'Alur 2',
            text: 'ALUR_KEDUA',
            scope: 'page',
            positionMode: 'flow',
            x: 0,
            y: 0,
            width: 300,
            zIndex: 1,
            opacity: 1,
          },
        ],
      },
    ],
  };

  // 1. Guest (public) mode: hidden element is absent; flow elements keep exact array order.
  await open(page, { config, opened: true, interactive: false });
  await expect(page.locator('[data-element-id="el_hidden"]')).toHaveCount(0);
  await expect(page.getByText('RAHASIA_TERSEMBUNYI')).toHaveCount(0);
  const flowOrder = await page.locator('[data-block-id="blk_layers"] .gt-flow-el').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('data-element-id')),
  );
  expect(flowOrder).toEqual(['el_flow_1', 'el_flow_2']);

  // 2. Preview interactive mode: locked element cannot be dragged and renders no handles.
  await open(page, { config, opened: true, interactive: true });
  const lockedEl = page.locator('[data-element-id="el_locked"]');
  await lockedEl.click();
  await expect(lockedEl).toHaveAttribute('data-locked', 'true');
  await expect(lockedEl.locator('.gt-blk-handle')).toHaveCount(0);

  const beforeBox = (await lockedEl.boundingBox())!;
  await page.mouse.move(beforeBox.x + beforeBox.width / 2, beforeBox.y + beforeBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(beforeBox.x + beforeBox.width / 2 + 60, beforeBox.y + beforeBox.height / 2 + 40, { steps: 6 });
  await page.mouse.up();

  const lastTransform = await page.evaluate(
    () => (window as unknown as { __IRVITE_LAST_TRANSFORM__?: unknown }).__IRVITE_LAST_TRANSFORM__,
  );
  expect(lastTransform).toBeUndefined();
});
