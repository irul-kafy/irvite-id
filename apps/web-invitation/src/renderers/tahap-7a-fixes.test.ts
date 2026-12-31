import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const SRC = path.resolve(__dirname, '..');

describe('Tahap 7a sisa kecil (themes & /tiket)', () => {
  it('generic theme adds horizontal padding on location and gift wrappers', () => {
    const css = readFileSync(path.join(SRC, 'renderers/themes/generic-theme.css'), 'utf8');
    assert.match(css, /\.gt-location\s*\{[^}]*padding:\s*2rem\s+1rem/);
    assert.match(css, /\.gt-gift-wrapper\s*\{[^}]*padding:\s*2rem\s+1rem/);
  });

  it('Ranah Cinta uses dynamic event titles in the ceremony mark', () => {
    const src = readFileSync(path.join(SRC, 'renderers/ranah-cinta/InvitationTemplate.tsx'), 'utf8');
    assert.match(src, /data\.events[\s\S]{0,160}\.toUpperCase\(\)/);
    assert.doesNotMatch(src, /<Mark>AKAD &amp; BARALEK GADANG<\/Mark>/);
  });

  it('Royal Velvet renders openingText and dynamic ceremony labels', () => {
    const src = readFileSync(path.join(SRC, 'renderers/royal-velvet/royal-velvet.tsx'), 'utf8');
    assert.match(src, /content\.openingText/);
    assert.doesNotMatch(src, /'Sesi Utama'\s*:\s*'Sesi Resepsi'/);
    assert.match(src, /Rangkaian Acara/);
  });

  it('/tiket gates Google sign-in button behind NEXT_PUBLIC_GOOGLE_CLIENT_ID', () => {
    const src = readFileSync(path.join(SRC, 'app/tiket/page.tsx'), 'utf8');
    assert.match(src, /const googleSignInEnabled = Boolean\(process\.env\.NEXT_PUBLIC_GOOGLE_CLIENT_ID\?\.trim\(\)\);/);
    assert.match(src, /\{googleSignInEnabled && \([\s\S]{0,1500}Lanjutkan dengan Google/);
  });
});
