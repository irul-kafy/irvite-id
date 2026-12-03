import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createDefaultPublicStories,
  deriveCoupleInitials,
  extractYouTubeVideoId,
} from '../api/client';

test('Stories Carousel & Client Portal Review Contract', async (t) => {
  await t.test('extractYouTubeVideoId parses standard watch, youtu.be, and Shorts URLs', () => {
    assert.equal(
      extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      'dQw4w9WgXcQ',
    );
    assert.equal(
      extractYouTubeVideoId('https://youtu.be/abc123XYZ_0'),
      'abc123XYZ_0',
    );
    assert.equal(
      extractYouTubeVideoId('https://youtube.com/shorts/shortVid99'),
      'shortVid99',
    );
    assert.equal(extractYouTubeVideoId('/showcase/assets/abc/file'), null);
  });

  await t.test('deriveCoupleInitials computes two-letter couple badge cleanly', () => {
    assert.equal(deriveCoupleInitials('Rania & Aditya'), 'RA');
    assert.equal(deriveCoupleInitials('Dinda dan Raka'), 'DR');
  });

  await t.test('default stories preserve Rania & Aditya fallback item', () => {
    const def = createDefaultPublicStories();
    assert.equal(def.items.length, 1);
    assert.equal(def.items[0]?.coupleNames, 'Rania & Aditya');
  });

  await t.test('Client Portal review modal locks couple name & wedding date as readOnly and excludes video input', () => {
    const modalPath = path.resolve(
      __dirname,
      '../app/kelola/[token]/portal-review-modal.tsx',
    );
    const modalSrc = fs.readFileSync(modalPath, 'utf8');
    assert.ok(modalSrc.includes('readOnly'), 'Couple name and date inputs must be readOnly');
    assert.ok(
      modalSrc.includes('accept="image/jpeg,image/png,image/webp"'),
      'Client review upload must only accept images (no video)',
    );
    assert.ok(!modalSrc.includes('video/mp4'), 'Client review modal must not allow video upload');
  });

  await t.test('Client Portal UI contains zero emoji characters and keeps topbar clean', () => {
    const portalFiles = [
      '../app/kelola/[token]/page.tsx',
      '../app/kelola/[token]/client-portal-view.tsx',
      '../app/kelola/[token]/portal-review-modal.tsx',
      '../app/kelola/[token]/whatsapp-auto-sender-modal.tsx',
    ];
    const emojiPattern = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
    for (const relPath of portalFiles) {
      const content = fs.readFileSync(path.resolve(__dirname, relPath), 'utf8');
      assert.equal(
        emojiPattern.test(content),
        false,
        `${relPath} must not contain emoji characters`,
      );
    }

    const viewSrc = fs.readFileSync(
      path.resolve(__dirname, '../app/kelola/[token]/client-portal-view.tsx'),
      'utf8',
    );
    assert.ok(
      viewSrc.includes('className="portal-hero-actions"'),
      'QRIS and Review actions must live cleanly inside portal-hero-actions rather than crowding the topbar',
    );
  });

  await t.test('StoriesCarousel uses full-bleed Gateway-aligned cards with zero emojis', () => {
    const tsxSrc = fs.readFileSync(
      path.resolve(__dirname, './stories-carousel.tsx'),
      'utf8',
    );
    const cssSrc = fs.readFileSync(
      path.resolve(__dirname, './stories-carousel.css'),
      'utf8',
    );
    const emojiPattern = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
    assert.equal(
      emojiPattern.test(tsxSrc),
      false,
      'stories-carousel.tsx must not contain emoji characters',
    );
    assert.ok(
      tsxSrc.includes('story-card__bg') && tsxSrc.includes('story-card__scrim'),
      'Story cards must render full-bleed background media and gradient scrim like the Gateway card',
    );
    assert.ok(
      tsxSrc.includes('story-card--editorial') && cssSrc.includes('.story-card--editorial'),
      'Text-only stories must render an editorial emerald surface instead of a white split box',
    );
  });
});
