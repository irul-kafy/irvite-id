import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Showcase Studio Testimonials & Reviews Tab Contract', async (t) => {
  const pageSrc = fs.readFileSync(path.resolve(__dirname, './page.tsx'), 'utf8');
  const tabSrc = fs.readFileSync(
    path.resolve(__dirname, './TestimonialsReviewsTab.tsx'),
    'utf8',
  );
  const storiesBffSrc = fs.readFileSync(
    path.resolve(__dirname, '../api/showcase/stories/route.ts'),
    'utf8',
  );
  const mediaBffSrc = fs.readFileSync(
    path.resolve(__dirname, '../api/showcase/stories/media/route.ts'),
    'utf8',
  );
  const reviewBffSrc = fs.readFileSync(
    path.resolve(__dirname, '../api/showcase/reviews/[reviewId]/route.ts'),
    'utf8',
  );

  await t.test('Showcase Studio exposes Testimoni & Ulasan Klien tab', () => {
    assert.ok(pageSrc.includes('tab-showcase-stories'));
    assert.ok(pageSrc.includes('<TestimonialsReviewsTab />'));
    assert.ok(tabSrc.includes('Simpan Testimoni Pilihan'));
    assert.ok(tabSrc.includes('video/mp4'));
    assert.ok(tabSrc.includes('Sembunyikan'));
  });

  await t.test('Stories & Reviews BFF routes enforce CSRF origin checks and auth_token cookie', () => {
    assert.ok(storiesBffSrc.includes('isValidAdminOrigin(request)'));
    assert.ok(mediaBffSrc.includes('isValidAdminOrigin(request)'));
    assert.ok(reviewBffSrc.includes('isValidAdminOrigin(request)'));
    assert.ok(storiesBffSrc.includes("cookieStore.get('auth_token')"));
  });
});
