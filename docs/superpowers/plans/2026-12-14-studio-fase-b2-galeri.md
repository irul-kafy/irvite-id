# Studio Fase B2: Galeri + Layar Penuh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the studio's gallery widget into a gallery with chosen layouts (slides, grids, masonry), simple settings, and a fullscreen photo viewer.

**Architecture:** The gallery stays a `widget` element (`widgetKey: 'gallery'`) in the block flow, with new optional `gallery*` fields on the element. A new `Gallery` component in web-invitation renders every layout from pure helpers (`gallery-model.ts`); a `GalleryLightbox` component shows the fullscreen viewer. `renderWidget` receives the element so the gallery can read its settings. The studio gets a `GalleryFields` inspector section.

**Tech Stack:** Next 16 / React (web-invitation renderer, web-admin studio), NestJS class-validator DTO, `tsx --test` unit tests, Playwright visual snapshots. No new dependencies: swipe uses CSS scroll-snap plus a small mouse-drag handler.

**Spec:** `docs/superpowers/specs/2026-12-13-studio-kelompok-1-design.md`, section 8 Fase B points 5–6, section 9 item 4, section 13, and section 14 (B2 decisions).

## Global Constraints

- Branch `feat/studio-fase-b2` (from `feat/studio-p0-fixes` after the B1 merge).
- Config schema is kept in sync in three places, and `forbidNonWhitelisted` is on:
  - API DTO: `apps/api-server/src/templates/dto/template-config.dto.ts`.
  - Studio model: `apps/web-admin/src/app/templates/utils/template-studio-model.ts`.
  - Renderer: `apps/web-invitation/src/utils/config-normalizer.ts` and `src/preview/preview-types.ts`.
- **Published invitations must not change by themselves.** A gallery widget without `galleryLayout` renders exactly as today (`MediaGallery` / `GalleryPlaceholder` in `generic.tsx` `renderGallery`).
- The gallery is flow-only. The Atur tab does not offer the "Posisi" control for a gallery.
- Photo sources:
  - Real invitation (`isPreview` false): event media of type `PHOTO`, the same list `renderGallery` uses today, with videos skipped.
  - Preview (`isPreview` true): `sampleImageOrders` resolved through `resolveImageAsset(order)`. Unresolvable orders are dropped. When none are left, placeholder cells are shown.
- The lightbox never opens while the studio is editing (`isPreview && onSelectLayer` present). Taps there select the element, as today.
- All UI copy is Indonesian, exactly as written in this plan. No `console.log`, no new dependencies, no DB migration.
- Respect `prefers-reduced-motion`: no autoplay and no smooth-scroll animation.
- Commits end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never stage `apps/api-server/src/templates/template-versions.service.spec.ts`.

## Review Focus

1. **A gallery with 0, 1, 2, 5 or 60 photos in every layout** shows no odd gaps, slides don't stick, and photos load lazily (`loading="lazy"`). → Task 2 tests `galleryPages` / `galleryCells` with those counts; Task 6 adds visual fixtures.
2. **An old gallery widget (no `galleryLayout`)** renders byte-identical markup. → Task 2 test on `renderGallery` output for an element without layout.
3. **Swiping a slide with a mouse in the studio preview selects the element and does not open the lightbox.** A tap on the public page opens the lightbox at the tapped photo. → Task 4 test of `shouldOpenLightbox({ editing, dragged })`.
4. **Autoplay** stops while the user is touching or dragging, when the gallery is off screen, and under reduced motion. It loops from the last page back to the first. → Task 3 tests `nextAutoplayPage`.
5. **Lightbox** closes on Escape, on the close button, and on a tap outside the photo. It restores focus and body scroll. Arrow keys move between photos and clamp at the ends. → Task 4 tests `lightboxKeyAction`.

---

### Task 1: Gallery fields in all three schemas

**Files:**
- Modify:
  - `apps/api-server/src/templates/dto/template-config.dto.ts` (element class, next to `cornerRadiusPx`)
  - `apps/web-admin/src/app/templates/utils/template-studio-model.ts` (`CanvasElement`)
  - `apps/web-invitation/src/utils/config-normalizer.ts` (`NormalizedCanvasElement`, `normalizeBlockElement`)
  - `apps/web-invitation/src/preview/preview-types.ts` (`CanvasElement`)
- Test:
  - the existing DTO spec (find it with `grep -rl cornerRadiusPx apps/api-server/src --include=*.spec.ts`)
  - `config-normalizer.test.ts`

**Interfaces:**
- Produces these optional fields on the element. They are only meaningful on `widgetKey: 'gallery'`, but are accepted on any element, like the photo fields:
  - `galleryLayout?: 'slide' | 'slidePreview' | 'slideDown4' | 'slideLeft4' | 'grid2' | 'grid3' | 'masonry'`
  - `galleryAspect?: 'original' | '1:1' | '4:5' | '3:4' | '16:9'`
  - `galleryGapPx?: number` (0..24)
  - `galleryRadiusPx?: number` (0..32)
  - `galleryAutoplay?: boolean`
  - `galleryIntervalSec?: number` (2..10)
  - `galleryDots?: boolean`
  - `galleryArrows?: boolean`
  - `galleryShowTitle?: boolean`
  - `galleryTitle?: string` (max 60 chars)
  - `sampleImageOrders?: number[]` (max 24 items; integers 0..23; unique)
- Exported types `GalleryLayout` and `GalleryAspect` in `preview-types.ts` and in the studio model.

- [ ] **Step 1: Write failing tests.**
  - **DTO:**
    - accepts a full valid gallery element;
    - rejects `galleryLayout: 'carousel'`, `galleryGapPx: 30`, `galleryIntervalSec: 1`, `galleryTitle` of 61 chars, `sampleImageOrders: [24]`, `sampleImageOrders: [1.5]`, and 25 items.
  - **Normalizer:**
    - an unknown `galleryLayout` → `undefined`;
    - `galleryGapPx: 99` → 24; `galleryIntervalSec: 0` → 2;
    - `sampleImageOrders: [3, 3, 'x', 40, 1]` → `[3, 1]` (deduped, invalid dropped, order kept);
    - `galleryTitle` trimmed and cut to 60;
    - an element without gallery fields → all `undefined`.
- [ ] **Step 2: Run them; they fail.**
  - `cd apps/api-server && npx jest src/templates`
  - `npm test -w web-invitation`
- [ ] **Step 3: Implement the fields in the four files.**
  - DTO: use `@IsIn`, `@IsInt`/`@IsNumber`, `@Min`/`@Max`, `@IsBoolean`, `@MaxLength(60)`, `@ArrayMaxSize(24)`, `@ArrayUnique`, and `@IsInt({ each: true })` with `@Min(0, { each: true })` and `@Max(23, { each: true })`.
  - Normalizer: use the existing `optClamp` / `oneOf`-style helpers.
- [ ] **Step 4: Run the tests and both `tsc --noEmit`; all pass.**
- [ ] **Step 5: Commit** `feat(templates): gallery layout fields`.

### Task 2: Gallery model and the grid layouts

**Files:**
- Create:
  - `apps/web-invitation/src/renderers/blocks/gallery-model.ts` and `gallery-model.test.ts`
  - `apps/web-invitation/src/renderers/blocks/Gallery.tsx`
- Modify:
  - `BlocksRenderer.tsx`: `renderWidget(key)` becomes `renderWidget(el: NormalizedBlockElement)`.
  - `generic.tsx`: `renderWidget` and `renderGallery`.
  - `blocks.css`: `.gt-gallery*` rules.

**Interfaces:**
- Consumes the Task 1 fields.
- Produces, in `gallery-model.ts`:
  - `type GalleryPhoto = { src: string; alt: string }`
  - `galleryPhotosFor({ isPreview, mediaPhotos, sampleImageOrders, resolveImageAsset }): GalleryPhoto[]`. The preview uses samples; the real invitation uses media `/api-proxy` srcs. Alt is `Foto galeri N`.
  - `effectiveAspect(layout, aspect): GalleryAspect | '1:2'`, by the spec §14 rules:
    - `masonry` → `'original'`
    - `slideLeft4` → `'1:2'`
    - grids and `slideDown4`: `'original'` → `'1:1'`
    - `slide` / `slidePreview`: unchanged
    - aspect default `'4:5'` for slides, `'1:1'` for grids
  - `aspectOptionsFor(layout): GalleryAspect[]` (empty for `masonry` and `slideLeft4`)
  - `perPage(layout): number`: 4 for `slideDown4` and `slideLeft4`, 1 for the other slides; grids and masonry are not paged
  - `galleryPages<T>(items: T[], size: number): T[][]`
  - `placeholderCount(layout): number`: slide 1, slidePreview 1, slideDown4 4, slideLeft4 4, grid2 4, grid3 6, masonry 6
  - `gallerySettings(el)`, which fills the defaults:
    - gap 8, radius 8, interval 4
    - autoplay `true` only for `slideDown4`
    - dots and arrows `true` for `slide` / `slidePreview`
    - showTitle `true`, title `'Galeri'`
- `Gallery` props: `{ element, photos, isPlaceholder, editing, onOpenPhoto(index) }`.

- [ ] **Step 1: Write failing tests in `gallery-model.test.ts`.**
  - `galleryPages` with 0, 1, 2, 5 and 60 items, size 4: `[]`, `[[a]]`, `[[a,b]]`, `[[4],[1]]`, 15 full pages.
  - `effectiveAspect`, every rule.
  - `aspectOptionsFor('masonry')` → `[]`; `aspectOptionsFor('grid2')` excludes `'original'`; `aspectOptionsFor('slide')` includes it.
  - `galleryPhotosFor`:
    - preview with orders `[2, 9]`, where 9 is unresolvable → one photo;
    - non-preview ignores samples and maps media;
    - non-preview with no media → `[]`.
  - `gallerySettings({})` returns the defaults above.
- [ ] **Step 2: Run** `npm test -w web-invitation`. It fails because the module is missing.
- [ ] **Step 3: Implement `gallery-model.ts`, then wire the renderer.**
  - `BlocksRenderer` passes the element to `renderWidget`. Update every caller and type, including the studio preview page if it implements `renderWidget`.
  - `generic.tsx` `renderWidget(el)`, case gallery:
    - `el.galleryLayout` undefined → return today's `renderGallery()` unchanged.
    - Otherwise render `<Gallery>`:
      - the title `<h2>` uses today's classes when `showTitle`;
      - with no photos and not preview → `null`;
      - with no photos in preview → `placeholderCount` placeholder cells (`isPlaceholder`).
  - `Gallery` in this task implements `grid2`, `grid3` and `masonry`. For the slide layouts, Task 3 replaces a temporary fallback to `grid2`.
    - Cells: `<button type="button" class="gt-gallery__cell">` wrapping `<img loading="lazy" decoding="async">`.
    - CSS `aspect-ratio` comes from `effectiveAspect`; masonry uses CSS columns with `break-inside: avoid`.
    - Gap and radius come from settings.
- [ ] **Step 4: Add the test that pins Review Focus 2.** The `renderGallery` output for a gallery element without `galleryLayout` equals the current `renderToStaticMarkup` output. Run the suites, `tsc`, and `npm run test:visual`; existing snapshots must be unchanged.
- [ ] **Step 5: Commit** `feat(gallery): gallery model and grid layouts`.

### Task 3: Slide layouts (`slide`, `slidePreview`, `slideDown4`, `slideLeft4`)

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/gallery-slider.ts` and `gallery-slider.test.ts`
- Modify: `Gallery.tsx`, `blocks.css`

**Interfaces:**
- Consumes `gallery-model.ts` from Task 2.
- Produces:
  - `nextAutoplayPage({ page, pageCount, paused, visible, reducedMotion }): number | null`. It returns null when it must not advance, and wraps to 0 after the last page.
  - `pageFromScroll(scrollPos, pageSize, pageCount): number` (rounded, clamped)
  - `dragDelta(startX, x): number`, for mouse drag-to-scroll.
  - `Gallery` slide UI:
    - track `.gt-gallery__track` uses scroll-snap: horizontal for `slide`, `slidePreview` and `slideLeft4`, vertical for `slideDown4`, with a fixed page height;
    - dots are `<button aria-label="Ke foto N">`;
    - arrows are buttons `aria-label="Foto sebelumnya"` / `"Foto berikutnya"`;
    - the `slidePreview` thumbnail strip is 56px 1:1 buttons, the active one outlined.

- [ ] **Step 1: Write failing tests for the three helpers.**
  - Autoplay wraps 4 → 0 with `pageCount` 5.
  - It returns null when `paused`, `!visible`, `reducedMotion`, or `pageCount <= 1`.
  - `pageFromScroll` clamps negative and past-end values.
  - With 60 photos, `perPage` 4 gives `pageCount` 15 and the last page is full.
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement the helpers and the slide UI.**
  - Autoplay runs a `setInterval` of `intervalSec`. An `IntersectionObserver` sets `visible`, `matchMedia('(prefers-reduced-motion: reduce)')` sets `reducedMotion`, and pointer/touch down sets `paused` until 3 s after release.
  - Mouse drag (`pointerType === 'mouse'`) scrolls the track by `dragDelta`, then snaps.
  - Count dragged > 5px as a drag, so the release is not treated as a tap. Expose `dragged` for Task 4.
  - Hide arrows and dots when there is one page.
- [ ] **Step 4: Run the suites, `tsc`, and `test:visual`; all pass.**
- [ ] **Step 5: Commit** `feat(gallery): slide layouts with swipe, dots, arrows and autoplay`.

### Task 4: Fullscreen viewer (layar penuh)

**Files:**
- Create:
  - `apps/web-invitation/src/renderers/blocks/GalleryLightbox.tsx`
  - `gallery-lightbox.ts` and `gallery-lightbox.test.ts`
- Modify: `Gallery.tsx`, `generic.tsx` (holds the open state per gallery), `blocks.css`

**Interfaces:**
- Consumes `GalleryPhoto[]` and `Gallery`'s `onOpenPhoto(index)` and `dragged` from Tasks 2–3.
- Produces:
  - `shouldOpenLightbox({ editing, dragged, isPlaceholder }): boolean`
  - `lightboxKeyAction(key, index, count): { type: 'close' } | { type: 'go'; index: number } | null`. Escape → close; ArrowLeft/ArrowRight → go, clamped at the ends; anything else → null.
  - `GalleryLightbox` props `{ photos, startIndex, onClose }`. It renders through a portal to `document.body`.

- [ ] **Step 1: Write failing tests.**
  - `shouldOpenLightbox` is false when editing, false after a drag, false for placeholders, and true otherwise.
  - `lightboxKeyAction('ArrowRight', 2, 3)` → `{type:'go', index:2}`.
  - `lightboxKeyAction('Escape', 0, 3)` → close.
  - `lightboxKeyAction('a', 0, 3)` → null.
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement the viewer.**
  - Overlay `role="dialog" aria-modal="true" aria-label="Foto layar penuh"` on a dark backdrop.
  - Horizontal scroll-snap track of full-size photos with `object-fit: contain`, opening at `startIndex`.
  - Counter `N / total`.
  - Buttons "Tutup", "Foto sebelumnya" and "Foto berikutnya" (arrows hidden for a single photo).
  - Closing:
    - a click on the backdrop outside the photo closes it;
    - a keydown listener uses `lightboxKeyAction`.
  - On open: lock body scroll and focus "Tutup". On close: restore both.
  - Mouse drag uses `dragDelta` from Task 3.
- [ ] **Step 4: Run the suites, `tsc`, and `test:visual`; all pass.**
- [ ] **Step 5: Commit** `feat(gallery): fullscreen photo viewer`.

### Task 5: Studio inspector for the gallery

**Files:**
- Create:
  - `apps/web-admin/src/app/templates/components/studio/gallery-fields.tsx`
  - `apps/web-admin/src/app/templates/utils/gallery-options.ts` and `gallery-options.test.ts`
- Modify:
  - `studio-element-inspector.tsx`: Isi tab, where the widget hint is today; also hide "Posisi" for the gallery in the Atur tab.
  - `element-presets.ts`: the gallery preset gets `galleryLayout: 'grid2'`.

**Interfaces:**
- Consumes the Task 1 fields, and the inspector's existing `images` prop (template image assets with `order` and `blob`, from B1).
- Produces:
  - `GALLERY_LAYOUT_OPTIONS`: `[{ id, label }]` with labels:
    - slide "Slide"
    - slidePreview "Slide + pratinjau"
    - slideDown4 "4 foto, turun"
    - slideLeft4 "4 foto, ke samping"
    - grid2 "Kisi 2 kolom"
    - grid3 "Kisi 3 kolom"
    - masonry "Susun bata"
  - `aspectOptionsForLayout(layout)`: mirrors web-invitation's `aspectOptionsFor`. Copy the rule, and add a comment naming the twin.
  - `toggleSampleOrder(orders: number[] | undefined, order: number): number[]`: adds at the end or removes, max 24.
  - `isSlideLayout(layout): boolean`

- [ ] **Step 1: Write failing tests.**
  - `toggleSampleOrder(undefined, 3)` → `[3]`; `([3, 5], 3)` → `[5]`; adding a 25th item is a no-op.
  - `aspectOptionsForLayout('masonry')` → `[]`.
  - `isSlideLayout('grid3')` → false.
  - Inspector, with `renderToStaticMarkup` as in the existing inspector tests:
    - a gallery widget with no `galleryLayout` shows the layout tiles and the hint "Galeri lama. Pilih tata letak untuk memakai galeri baru.";
    - `grid2` shows no "Putar otomatis";
    - `slide` shows "Putar otomatis", "Titik penanda" and "Panah".
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement `GalleryFields`.**
  - **Isi tab, in order:**
    1. "Tata letak": tile buttons with `aria-pressed`.
    2. "Foto contoh": thumbnail toggles from `images`, selected ones numbered by their order.
       - Hint: "Foto contoh hanya tampil di pratinjau template. Di undangan asli, galeri memakai foto acara klien."
       - With no images: "Unggah foto di Aset untuk dipakai sebagai contoh."
    3. "Judul galeri": a "Tampilkan judul" checkbox plus a text input with max 60 characters.
  - **Gaya tab:**
    - "Rasio foto": hidden when no options; label "Asli" for `original`.
    - "Jarak": slider 0–24 px.
    - "Sudut": slider 0–32 px.
  - **Slide layouts:**
    - "Putar otomatis": checkbox.
    - "Jeda (detik)": 2–10, shown when autoplay is on.
    - "Titik penanda" and "Panah": checkboxes.
  - Sliders use merge keys `gallery-gap-${id}`, `gallery-radius-${id}` and `gallery-interval-${id}`.
- [ ] **Step 4: Run the web-admin suite and `tsc`; all pass.**
- [ ] **Step 5: Commit** `feat(studio): gallery layout and settings in the inspector`.

### Task 6: Visual fixtures, then full verification

**Files:**
- Modify: `apps/web-invitation/src/dev-fixtures/fixtures.ts`. Add these fixtures:
  - `gallery-layouts`: one block per layout, 5 generated sample photos each, in preview mode.
  - `gallery-edge`: `grid3` with 0, 1 and 2 photos, and `slideDown4` with 60 photos.

  Generate the photos with the existing `makePngDataUrl` in distinct colours. Keep the data URLs small.

- [ ] **Step 1: Add the fixtures.**
  - The visual spec picks them up through `FIXTURE_NAMES`.
  - Generate only the new baselines with `npm run test:visual -- --update-snapshots -g "gallery"`.
  - View the w390 PNGs. Check that each layout looks right and has no odd gaps.
- [ ] **Step 2: Run all suites; all must be green, with existing snapshots unchanged.**
  - `npm test -w web-admin`
  - `npm test -w web-invitation`
  - `cd apps/api-server && npx jest`
  - `tsc --noEmit` for both web apps
  - `npm run test:visual`
- [ ] **Step 3: Commit** `test(visual): gallery layout fixtures`.
- [ ] **Step 4: Hands-on check (controller), with screenshots for the user.**
  1. Add a Galeri from Tambah. It appears as `grid2` with placeholders. Pick 5 sample photos from Aset.
  2. Switch through all 7 layouts, and change rasio, jarak and sudut. The preview updates each time.
  3. With `slide`, swipe with the mouse in the studio. It scrolls and selects the element, and no viewer opens.
  4. In the template demo / public preview, tap a photo. The viewer opens at that photo; arrows, Escape and a tap outside work.
  5. An old gallery (no layout) looks unchanged until a layout is picked.
