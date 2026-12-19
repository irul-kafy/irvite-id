import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  STANDEE_SIZES,
  STANDEE_THEMES,
  inferStandeeThemeFromTemplateName,
  extractStandeeCoupleLabel,
  extractStandeeGiftAccounts,
  buildStandeePrintHtml,
} from './[eventId]/components/qris-standee-display';

const XSS = '<img src=x onerror=alert(1)>';

const basePrintOptions = () => ({
  sizeKey: 'A5' as const,
  themeKey: 'royal-gold' as const,
  headline: 'AMPLOP DIGITAL',
  subheadline: 'Scan kode QRIS',
  coupleLabel: 'Raras & Bagas',
  formattedDate: 'Sabtu, 1 Januari 2027',
  qrisImageUrl: '/api/events/e1/media/m1/file',
  accounts: [] as { bankName: string; accountNumber: string; accountHolder: string }[],
});

test('buildStandeePrintHtml escapes user-controlled values (stored XSS guard)', async (t) => {
  await t.test('couple label is escaped in title, heading and img alt', () => {
    const html = buildStandeePrintHtml({ ...basePrintOptions(), coupleLabel: XSS });
    assert.ok(!html.includes(XSS));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  });

  await t.test('bank name, number and holder are escaped', () => {
    const html = buildStandeePrintHtml({
      ...basePrintOptions(),
      accounts: [{ bankName: XSS, accountNumber: `1"><script>x</script>`, accountHolder: XSS }],
    });
    assert.ok(!html.includes(XSS));
    assert.ok(!html.includes('<script>x</script>'));
    assert.ok(html.includes('Atau Transfer Bank'));
  });

  await t.test('headline, subheadline and date are escaped', () => {
    const html = buildStandeePrintHtml({
      ...basePrintOptions(),
      headline: XSS,
      subheadline: XSS,
      formattedDate: XSS,
    });
    assert.ok(!html.includes(XSS));
  });

  await t.test('plain names still render', () => {
    const html = buildStandeePrintHtml(basePrintOptions());
    assert.ok(html.includes('Raras &amp; Bagas'));
    assert.ok(html.includes('src="/api/events/e1/media/m1/file"'));
    assert.ok(!html.includes('Atau Transfer Bank'));
  });
});

test('Admin Dashboard QRIS Standee Display Specifications', async (t) => {
  await t.test('inferStandeeThemeFromTemplateName maps all 6 template families accurately', () => {
    assert.equal(inferStandeeThemeFromTemplateName('Royal Velvet Nocturne'), 'royal-gold');
    assert.equal(inferStandeeThemeFromTemplateName('Sekar Kedaton'), 'kraton-emerald');
    assert.equal(inferStandeeThemeFromTemplateName('Swarga Dewata'), 'bali-prada');
    assert.equal(inferStandeeThemeFromTemplateName('Ranah Cinta'), 'minang-songket');
    assert.equal(inferStandeeThemeFromTemplateName('Opaline Nocturne'), 'nocturne-botanical');
    assert.equal(inferStandeeThemeFromTemplateName('Aetheria'), 'aetheria-celestial');
  });

  await t.test('extractStandeeCoupleLabel prefers partnerOneName & partnerTwoName over title', () => {
    assert.equal(
      extractStandeeCoupleLabel('Pernikahan Citra & Galih', {
        partnerOneName: 'Raras',
        partnerTwoName: 'Bagas',
      }),
      'Raras & Bagas',
    );
    assert.equal(
      extractStandeeCoupleLabel('Pernikahan Citra & Galih', {}),
      'Citra & Galih',
    );
  });

  await t.test('extractStandeeGiftAccounts normalizes accountHolderName and accountHolder', () => {
    const accounts = extractStandeeGiftAccounts({
      giftAccounts: [
        {
          bankName: 'BCA',
          accountNumber: '1234567890',
          accountHolderName: 'Raras Ayuningtyas',
        },
        {
          bankName: 'Mandiri',
          accountNumber: '9876543210',
          accountHolder: 'Bagas Pradipta',
        },
      ],
    });
    assert.equal(accounts.length, 2);
    assert.equal(accounts[0].bankName, 'BCA');
    assert.equal(accounts[0].accountHolder, 'Raras Ayuningtyas');
    assert.equal(accounts[1].bankName, 'Mandiri');
    assert.equal(accounts[1].accountHolder, 'Bagas Pradipta');
  });

  await t.test('STANDEE_SIZES and STANDEE_THEMES provide complete acrylic standee specs', () => {
    assert.equal(STANDEE_SIZES.A5.widthMm, 148);
    assert.equal(STANDEE_SIZES.A5.heightMm, 210);
    assert.equal(STANDEE_SIZES.A6.widthMm, 105);
    assert.equal(STANDEE_SIZES.A6.heightMm, 148);
    assert.equal(Object.keys(STANDEE_THEMES).length, 6);
  });

  await t.test('Event detail page integrates Pajangan QRIS Meja tab and action card', () => {
    const pageSource = readFileSync(path.join(__dirname, './[eventId]/page.tsx'), 'utf8');
    assert.match(pageSource, /id="tab-qris-btn"/);
    assert.match(pageSource, /id="hub-qris-standee-card"/);
    assert.match(pageSource, /<QrisStandeeDisplay/);
  });

  await t.test('QrisStandeeDisplay implements anti-overflow sizing and safe border clearances for 2 bank accounts', () => {
    const componentSource = readFileSync(
      path.join(__dirname, './[eventId]/components/qris-standee-display.tsx'),
      'utf8',
    );
    assert.match(componentSource, /isTwoAccounts/);
    assert.match(componentSource, /previewQrSize/);
    assert.match(componentSource, /printQrSizeMm/);
    assert.match(componentSource, /WebkitLineClamp:\s*2/);
  });
});

