import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

test('Public Landing, Navigation & Customizer Contract (Tahap 2)', async (t) => {
  const rootPagePath = path.resolve(__dirname, 'page.tsx');
  const landingCssPath = path.resolve(__dirname, 'landing.css');
  const navbarPath = path.resolve(__dirname, '../components/landing-navbar.tsx');
  const navbarCssPath = path.resolve(__dirname, '../components/landing-navbar.css');
  const footerPath = path.resolve(__dirname, '../components/site-footer.tsx');
  const studioPath = path.resolve(__dirname, '../components/template-customizer-studio.tsx');

  const rootPage = fs.readFileSync(rootPagePath, 'utf8');
  const landingCss = fs.readFileSync(landingCssPath, 'utf8');
  const navbar = fs.readFileSync(navbarPath, 'utf8');
  const navbarCss = fs.readFileSync(navbarCssPath, 'utf8');
  const studio = fs.readFileSync(studioPath, 'utf8');

  await t.test('1. Navbar is fixed to top with Beranda, Design, Buku Tamu, Harga, Buat Undangan, and AccountNavLink', () => {
    assert.ok(
      /\.site-header\s*\{[\s\S]*?position:\s*fixed;/m.test(landingCss),
      'site-header must have position: fixed in landing.css',
    );
    assert.ok(navbar.includes('Beranda'), 'Navbar must include Beranda');
    assert.ok(navbar.includes('Design'), 'Navbar must include Design');
    assert.ok(navbar.includes('Buku Tamu'), 'Navbar must include Buku Tamu');
    assert.ok(navbar.includes('Harga'), 'Navbar must include Harga');
    assert.ok(navbar.includes('Buat Undangan'), 'Navbar must include Buat Undangan');
    assert.ok(!navbar.includes('Alur Pemesanan'), 'Navbar must not include Alur Pemesanan');
    assert.ok(!navbar.includes('Katalog'), 'Navbar must use Design instead of Katalog');
    assert.ok(!navbar.includes('irv-navbar-layanan-dropdown'), 'Navbar must not include Layanan dropdown');
    assert.ok(navbar.includes('aria-current'), 'Navbar must mark active route with aria-current');
  });

  await t.test('2. Root page renders UndanganLandingPage directly (E-Tiket hidden on /)', () => {
    assert.ok(rootPage.includes('UndanganLandingPage'), 'Root / must render UndanganLandingPage');
    assert.ok(!rootPage.includes('HomeGatewayClient'), 'Root / must not render E-Tiket gateway');
  });

  await t.test('3. Shared footer uses updated public links', () => {
    assert.ok(fs.existsSync(footerPath), 'site-footer.tsx must exist');
    const footer = fs.readFileSync(footerPath, 'utf8');
    assert.ok(footer.includes('href="/design"'), 'Footer must link to /design');
    assert.ok(footer.includes('href="/buku-tamu"'), 'Footer must link to /buku-tamu');
    assert.ok(footer.includes('href="/harga"'), 'Footer must link to /harga');
    assert.ok(footer.includes('WhatsApp'), 'Footer must include WhatsApp link');
  });

  await t.test('4. Customizer filters numeric input on nicknames, shows 255 char counters, and uses "Ketentuan"', () => {
    assert.ok(
      studio.includes("replace(/[0-9]/g, '')"),
      'Studio must filter digits from nickname inputs',
    );
    assert.ok(
      studio.includes('maxLength={255}') && studio.includes('255 karakter'),
      'Studio must enforce 255 character limit with counter on quote/prayer fields',
    );
    assert.ok(
      studio.includes('Ketentuan'),
      'Studio must use Ketentuan instead of Paten',
    );
  });

  await t.test('5. Mobile navigation menu toggle and responsive drawer are present for smartphone viewports', () => {
    assert.ok(navbar.includes('mobile-menu-btn'), 'Navbar must render a mobile hamburger menu button');
    assert.ok(navbar.includes('mobile-nav-drawer'), 'Navbar must render a mobile drawer panel with navigation links');
    assert.ok(navbar.includes('aria-expanded'), 'Mobile menu button must include aria-expanded attribute');
    assert.ok(navbarCss.includes('.mobile-menu-btn'), 'landing-navbar.css must style .mobile-menu-btn');
    assert.ok(
      /@media \(max-width: 1040px\)[\s\S]*?\.mobile-menu-btn\s*\{[\s\S]*?display:\s*inline-flex;/m.test(navbarCss),
      'below 1040px the hamburger button must replace desktop nav links',
    );
  });

  await t.test('6. One AccountNavLink is rendered and WhatsApp consultation stays inside mobile drawer', () => {
    const accountLinks = navbar.match(/<AccountNavLink id="nav-account-cta" className="[^"]*" \/>/g) ?? [];
    assert.strictEqual(accountLinks.length, 1, 'one AccountNavLink button in top bar');
    assert.ok(navbar.includes('<span>Konsultasi via WhatsApp</span>'), 'the menu keeps the WhatsApp button');
  });

  await t.test('7. landing.css scopes bare nav, h1-h3, and footer rules so they cannot leak into portal on SPA navigation', () => {
    assert.ok(
      !/^\s*(?:nav|nav\s+a|h1|h2|h3|h1\s+em|footer|footer\s+\.brand)\s*[,{]/m.test(landingCss),
      'landing.css must not contain bare unscoped nav, h1/h2/h3, or footer selectors',
    );
  });
});
