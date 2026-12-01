import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

test('Super Admin Account Settings Page & BFF Contract', async (t) => {
  const shellPath = path.resolve(__dirname, '../../components/admin-shell.tsx');
  const pagePath = path.resolve(__dirname, './page.tsx');
  const bffPath = path.resolve(__dirname, '../api/auth/account/route.ts');

  const shellSrc = fs.readFileSync(shellPath, 'utf8');
  const pageSrc = fs.readFileSync(pagePath, 'utf8');
  const bffSrc = fs.readFileSync(bffPath, 'utf8');

  await t.test('AdminShell registers Pengaturan Akun (/account) strictly for SUPER_ADMIN', () => {
    assert.ok(shellSrc.includes("href: '/account'"));
    assert.ok(shellSrc.includes("label: 'Pengaturan Akun'"));
    assert.ok(shellSrc.includes('export function syncAdminShellAuth'));
    assert.ok(
      /if\s*\(\s*item\.id\s*===\s*'account'\s*\)\s*\{\s*return\s+userRole\s*===\s*'SUPER_ADMIN';/m.test(
        shellSrc,
      ),
      'Account nav item must be restricted strictly to SUPER_ADMIN',
    );
  });

  await t.test('Account Settings page enforces SUPER_ADMIN guard and provides email + password update forms', () => {
    assert.ok(pageSrc.includes("user.role !== 'SUPER_ADMIN'"));
    assert.ok(pageSrc.includes('Ganti Email / Gmail Login'));
    assert.ok(pageSrc.includes('Ganti Kata Sandi'));
    assert.ok(pageSrc.includes('/api/auth/account'));
    assert.ok(pageSrc.includes('syncAdminShellAuth'));
  });

  await t.test('BFF /api/auth/account enforces CSRF origin check, preserves session on wrong password, and rotates httpOnly cookie', () => {
    assert.ok(bffSrc.includes('isValidAdminOrigin(request)'));
    assert.ok(bffSrc.includes("cookieStore.get('auth_token')"));
    assert.ok(bffSrc.includes("msg !== 'Kata sandi saat ini tidak sesuai.'"));
    assert.ok(bffSrc.includes('httpOnly: true'));
    assert.ok(bffSrc.includes("name: 'auth_token'"));
  });
});
