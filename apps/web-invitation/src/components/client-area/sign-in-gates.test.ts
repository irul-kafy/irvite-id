import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AccountNavLabel, hasClientMarker } from '../account-nav-link';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('the account button of the website', () => {
  const label = (signedIn: boolean) => renderToStaticMarkup(createElement(AccountNavLabel, { signedIn }));

  it('changes with the session', () => {
    assert.ok(label(false).includes('Masuk / Daftar'));
    assert.ok(label(true).includes('Undangan Saya'));
  });

  it('reads only the marker cookie', () => {
    assert.equal(hasClientMarker('a=1; irvite_client=1'), true);
    for (const cookie of ['', 'irvite_client=', 'xirvite_client=1', 'irvite_client_token=1']) {
      assert.equal(hasClientMarker(cookie), false, cookie);
    }
  });
});

describe('the template order form', () => {
  const studio = read('../template-customizer-studio.tsx');

  it('lets everybody try their own data', () => {
    assert.match(studio, /id="btn-toggle-customizer"[\s\S]{0,160}onClick=\{\(\) => setDrawerOpen\(/);
    assert.match(studio, /type PendingAuthAction = 'order' \| 'save-draft';/);
  });

  it('opens the order window only through the sign-in check', () => {
    assert.equal(studio.match(/setShowOrderModal\(true\)/g)?.length, 1);
    assert.equal(studio.match(/onClick=\{askToOrder\}/g)?.length, 2);
    assert.match(studio, /const askToOrder = \(\) => \{[^}]*requireClientAuth\(\s*'order'/);
    assert.match(studio, /const askToSave = \(\) => \{[^}]*requireClientAuth\(\s*'save-draft'/);
  });

  it('asks for the day of the wedding before it is ordered or saved as an invitation', () => {
    assert.match(studio, /const askToOrder = \(\) => \{\s*if \(!hasEventDate\(\)\) return;/);
    assert.match(
      studio,
      /const askToSave = \(\) => \{[^}]*if \(savesAsInvitation\([^)]*\) && !hasEventDate\(\)\) return;\s*requireClientAuth\(\s*'save-draft'/,
    );
  });
});

describe('private pages', () => {
  it('are kept out of search engines', () => {
    const robots = read('../../app/robots.ts');
    for (const path of ['akun', 'undangan-saya', 'atur-ulang-sandi']) {
      assert.equal(robots.match(new RegExp(`'/${path}'`, 'g'))?.length, 2, path);
      assert.match(read(`../../app/${path}/layout.tsx`), /index: false/);
    }
  });
});

describe('the sign-in dialog', () => {
  // The next person on the same phone must not find the password still filled in.
  it('is taken away when it closes, with everything typed into it', () => {
    const modal = read('../client-auth-modal.tsx');
    assert.match(modal, /export function ClientAuthModal\(\{ open, \.\.\.dialog \}: ClientAuthModalProps\) \{\s+return open \? <ClientAuthDialog/);
    assert.ok(!modal.includes('if (!open)'));
  });
});
