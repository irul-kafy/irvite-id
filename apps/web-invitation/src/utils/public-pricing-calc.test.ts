import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createDefaultMasterPricingConfig } from 'pricing';
import { calculateCustomBuilderTotal } from './public-pricing-calc';

test('Tahap 2 public pages & dynamic pricing calculator', async (t) => {
  await t.test('calculates custom builder total purely from MasterPricingConfig rates', () => {
    const cfg = createDefaultMasterPricingConfig();
    cfg.serviceRates.capacityPrices[150] = 200_000;
    cfg.serviceRates.petugasUnit = 90_000;
    cfg.serviceRates.petugasExtraHour = 20_000;
    cfg.serviceRates.akrilik = 50_000;
    cfg.serviceRates.gladi = 60_000;
    cfg.serviceRates.supervisor = 130_000;

    const result = calculateCustomBuilderTotal(cfg, {
      capacityTier: 150,
      petugasCount: 2,
      extraHours: 1,
      akrilik: true,
      gladi: true,
      supervisor: true,
    });

    // 200_000 + 2*90_000 + 2*1*20_000 + 50_000 + 60_000 + 130_000 = 660_000
    assert.strictEqual(result.total, 660_000);
    assert.ok(result.lines.length >= 5);

    const zeroPetugas = calculateCustomBuilderTotal(cfg, {
      capacityTier: 50,
      petugasCount: 0,
      extraHours: 3, // ignored when petugasCount === 0
      akrilik: false,
      gladi: false,
      supervisor: false,
    });
    assert.strictEqual(zeroPetugas.total, cfg.serviceRates.capacityPrices[50]);
  });

  await t.test('Buku Tamu page does not expose "dijaga keluarga" before Tahap 5', () => {
    const btPath = path.resolve(__dirname, '../app/buku-tamu/buku-tamu-view.tsx');
    assert.ok(fs.existsSync(btPath), 'buku-tamu-view.tsx must exist');
    const src = fs.readFileSync(btPath, 'utf8');
    assert.ok(!/dijaga keluarga|keluarga sendiri/i.test(src), 'must not mention dijaga keluarga before Tahap 5');
  });

  await t.test('Harga view handles null pricing config with WhatsApp fallback instead of static prices', () => {
    const hargaPath = path.resolve(__dirname, '../app/harga/harga-view.tsx');
    assert.ok(fs.existsSync(hargaPath), 'harga-view.tsx must exist');
    const src = fs.readFileSync(hargaPath, 'utf8');
    assert.ok(src.includes('!pricingConfig'), 'must guard against null pricingConfig');
    assert.ok(!src.includes('createDefaultMasterPricingConfig'), 'must never fall back to static default prices');
  });

  await t.test('ScenicSection lazy-loads joglo and ranah images', () => {
    const scenicPath = path.resolve(__dirname, '../components/scenic-section.tsx');
    assert.ok(fs.existsSync(scenicPath), 'scenic-section.tsx must exist');
    const src = fs.readFileSync(scenicPath, 'utf8');
    assert.ok(src.includes('loading="lazy"'), 'scenic background must use lazy loading');
    assert.ok(src.includes('/templates/sekar-kedaton/joglo-courtyard.webp'));
    assert.ok(src.includes('/templates/ranah-cinta/ranah-landscape.webp'));
  });
});
