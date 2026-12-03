import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createDefaultPublicStories,
  deriveCoupleInitials,
  extractYouTubeVideoId,
} from '../api/client';
import { computeCropLayout } from './photo-cropper-math';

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
    assert.ok(
      cssSrc.includes('aspect-ratio: 16 / 10'),
      'Story cards must use a compact non-square 16:10 landscape aspect ratio',
    );
  });

  await t.test('computeCropLayout clamps pan offsets and computes exact canvas crop bounds', () => {
    const layout = computeCropLayout({
      containerWidth: 400,
      containerHeight: 250,
      imageWidth: 1000,
      imageHeight: 1000,
      zoom: 1,
      offsetX: 999,
      offsetY: -999,
    });
    assert.equal(layout.displayWidth, 400);
    assert.equal(layout.displayHeight, 400);
    assert.equal(layout.clampedX, 0);
    assert.equal(layout.clampedY, -75);
    assert.equal(layout.sx, 0);
    assert.equal(layout.sy, 375);
    assert.equal(layout.sw, 1000);
    assert.equal(layout.sh, 625);

    const cropperSrc = fs.readFileSync(
      path.resolve(__dirname, './photo-cropper.tsx'),
      'utf8',
    );
    const modalSrc = fs.readFileSync(
      path.resolve(__dirname, '../app/kelola/[token]/portal-review-modal.tsx'),
      'utf8',
    );
    const emojiPattern = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
    assert.equal(emojiPattern.test(cropperSrc), false);
    assert.ok(modalSrc.includes('PhotoCropper'), 'Client Portal review modal must provide manual PhotoCropper');
  });

  await t.test('entire web-invitation src contains zero pictorial color emojis', () => {
    const srcRoot = path.resolve(__dirname, '..');
    const pictorialEmojiRe =
      /[\u{1F300}-\u{1FAFF}\u26A0\u2699\u26D4\u2611\u2614\u2615\u267B\u267F\u2693\u2696\u26A1\u2702-\u2705\u2708-\u270F\u2728\u274C\u274E\u2753-\u2755\u2757\u2795-\u2797\u27B0\u27BF\u231A\u231B\u23F0-\u23FA\uFE0F]/u;
    const walk = (dir: string, out: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
      }
      return out;
    };
    for (const file of walk(srcRoot)) {
      if (file.endsWith('.test.ts')) continue;
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        pictorialEmojiRe.test(content),
        false,
        `${path.relative(srcRoot, file)} must not contain pictorial emojis`,
      );
    }
  });
});
