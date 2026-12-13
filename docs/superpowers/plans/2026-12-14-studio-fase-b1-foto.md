# Studio Fase B1: Foto Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make photos in the studio work like Canva. Authors can replace a photo from the element itself, drag a photo from Aset onto the phone, pan which part of the photo shows, and upload a photo that lands straight on the page.

**Architecture:**
- **Focal point:** one new pair of fields on `photoFrame`, `focalX`/`focalY` (0–100), kept in sync across the three schemas and rendered as `object-position` by `PhotoFrame`.
- **Crop mode:** a pan mode in the preview's `InteractiveBlockElementBox` sends the new focal point back through the existing `PREVIEW_ELEMENT_TRANSFORM` message.
- **Studio side:** everything else lives in the studio shell, the Aset panel, the Tambah panel and the inspector, reusing the upload hook (`useImageAssets`) and the preview hit-test (`bridge.hitTest`).

**Tech Stack:**
- Next.js 16 / React 19 (`web-admin`, `web-invitation`)
- NestJS + class-validator (`api-server`)
- `tsx --test` with `node:test` (web apps), Jest (API), Playwright (`npm run test:visual`)
- No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-13-studio-kelompok-1-design.md`:
- section 8, "Fase B: Foto & media", points 1–4;
- section 11 (decisions);
- section 13 (B1/B2/B3 split).

## Global Constraints

- **Git rules:**
  - Work on branch `feat/studio-fase-b1` (already created from `feat/studio-p0-fixes`).
  - Never stage `apps/api-server/src/templates/template-versions.service.spec.ts`.
  - No `git stash`, no push.
  - Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Project rules:** all UI copy in Indonesian; no secrets in code; no `console.log` left behind; no new dependencies; no DB migration.
- **Schema sync:** the config schema lives in three places that must stay in sync. Because `forbidNonWhitelisted` is on, every new field needs a DTO entry.
  - API: `apps/api-server/src/templates/dto/template-config.dto.ts`.
  - Studio: `apps/web-admin/src/app/templates/utils/template-studio-model.ts`.
  - Renderer: `apps/web-invitation/src/utils/config-normalizer.ts` and `src/preview/preview-types.ts`.
- **Look of existing pages:**
  - Configs without `focalX`/`focalY` must render exactly as today: the default is 50/50, which equals the browser default `object-position: 50% 50%`.
  - New fields are only written by the studio, which always saves `renderRevision: 2`.
- **Photo upload rules (unchanged pipeline):**
  - Source limit 25 MB; compressed result max 5 MB; max 24 photos (`IMAGE_LIMIT_MESSAGE`).
  - HEIC is converted.
  - All existing error messages are reused verbatim.
- **Photo size from the asset:** width **240** design px; height = `round(240 × naturalHeight / naturalWidth)`, clamped to **8..2400**. If the natural size cannot be read, fall back to the `photo` preset size 240 × 300.
- **Placement:** after any placement, the element keeps at least **24 px** inside the frame horizontally. x/y stay within **−200..2600**, using the existing `clampElementPatch` / `clampIntoFrame`.
- **Hands-on check:** every visible task ends with a browser check, done by the controller in a batch.
  - Studio at http://localhost:3001 with the editor test account from `tmp/local-test-accounts.txt`.
  - Public page at http://localhost:3002.
  - Do not say "done" without it.

## Decisions taken in this plan (Claude's calls, listed for the user)

1. **"Ganti foto" keeps the box.** Replacing a photo keeps the element's position, size, shape and focal reset (`focalX`/`focalY` removed → centred). Changing the photo does not resize the box.
2. **"Ganti foto" in the toolbar opens Aset in replace mode.** While a photo element is selected, the Aset panel shows the hint "Klik foto untuk mengganti foto terpilih". Clicking a photo then replaces instead of adding. The toolbar button and the inspector's "Ganti foto" both switch the rail to Aset.
3. **The inspector Isi tab** replaces the "Foto di bingkai" dropdown with a thumbnail grid of the template's photos plus "Unggah foto baru". An upload is placed straight into the selected element. The first entry, "Foto utama undangan (otomatis)", stays as a tile.
4. **Atur potongan:**
   - Double-click the selected photo in the preview to enter crop mode. The element gets a dashed outline and the cursor `move`.
   - Dragging pans the photo.
   - Escape, a click outside the photo, or another double-click exits.
   - The inspector also gets two sliders, "Geser foto mendatar" / "Geser foto tegak" (0–100), for precise and keyboard use.
5. **Upload and place:** the Tambah panel gets an "Unggah foto" button under the Foto tile. The uploaded photo lands in the block at the centre of the visible phone area, using a hit-test at the stage centre. If the hit-test fails, it falls back to the normal add rule (selected block, else first content block).

## Review Focus

1. **Revision-1 pages:** an existing config without focal fields renders pixel-identical. → Task 1 test `normalizer leaves focal undefined and PhotoFrame emits object-position 50% 50%`, plus the unchanged Playwright snapshots.
2. **Extreme ratios:** a very wide (4000×500) or very tall (500×4000) photo dragged in from Aset gets a sane box: height 30 resp. 1920, never 0 and never above 2400. → Task 3 `photoSizeForAspect` tests.
3. **Panning past the edge:** in crop mode, dragging far past the photo edge, or panning a `contain` photo or a photo with no source, never produces focal values outside 0–100 and never NaN. → Task 2 `focalAfterDrag` tests.
4. **Busy or failing upload:**
   - Uploading in Tambah or Inspector while another upload runs, or when 24 photos already exist, shows the existing message and creates no empty element.
   - A failed upload leaves the selected photo unchanged.
   - → Task 5 and Task 6 tests on `placeUploadedPhoto` / `replacePhotoOrder` with a `null` order.
5. **Locked or flow photo:** crop mode does not start on a locked element. On a flow photo it still pans the focal point, but never moves the element. → Task 2 test `crop mode ignores locked elements`.

---

### Task 1: `focalX` / `focalY` in all three schemas and in `PhotoFrame`

**Files:**
- Modify: `apps/web-invitation/src/preview/preview-types.ts`, `apps/web-invitation/src/utils/config-normalizer.ts`, `apps/web-invitation/src/renderers/blocks/photo-frame-style.ts`
- Modify: `apps/api-server/src/templates/dto/template-config.dto.ts`
- Modify: `apps/web-admin/src/app/templates/utils/template-studio-model.ts`
- Modify: `apps/web-admin/src/app/templates/components/studio/use-preview-bridge.ts` (`sanitizeTransformPatch`), `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx` (`ElementTransformPatch` type)
- Test: `config-normalizer.test.ts`, `photo-frame-style.test.ts`, `apps/api-server/src/templates/template-blocks.spec.ts`, `template-studio-model.test.ts`, `use-preview-bridge.test.ts`

**Interfaces:**
- Produces:
  - `CanvasElement.focalX?: number` and `focalY?: number` in all three schemas, range 0..100.
  - The normalizer keeps them only when finite and clamps them to 0..100 with `optClamp`; otherwise `undefined`.
  - `photoFrameStyle(el).img.objectPosition = \`${el.focalX ?? 50}% ${el.focalY ?? 50}%\``.
  - `ElementTransformPatch.focalX?/focalY?`.
  - `sanitizeTransformPatch` accepts both, clamped to 0..100.

- [ ] **Step 1: Write failing tests.**
  - Normalizer: `focalX: 130 → 100`, `focalY: -5 → 0`, `"x" → undefined`, missing → `undefined`.
  - `photoFrameStyle({ focalX: 20, focalY: 80 }).img.objectPosition === '20% 80%'`; with no focal fields → `'50% 50%'`.
  - API: a photoFrame element with `focalX: 0, focalY: 100` passes `TemplateConfigDto`; `focalX: 101` is rejected.
  - `sanitizeTransformPatch({ focalX: 140, focalY: 'a' })` → `{ focalX: 100 }`.
- [ ] **Step 2: Run and see them fail.**
  - `npm test -w web-invitation`
  - `npm test -w web-admin`
  - `cd apps/api-server && npx jest src/templates`
- [ ] **Step 3: Implement the fields in each place.**
  - DTO: `@IsOptional() @IsNumber() @Min(0) @Max(100)`.
  - Studio model type: add both fields.
  - Normalizer and preview-types: add both fields.
  - Style: as in Interfaces above.
  - Patch type and sanitizer: as in Interfaces above.
- [ ] **Step 4: Run all three suites plus `npm run test:visual`.** Expected: all green, no snapshot changes.
- [ ] **Step 5: Commit** `feat(templates): photo focal point (focalX/focalY)`.

### Task 2: Atur potongan (crop mode) in the preview, and sliders in the inspector

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/photo-focal.ts`, `photo-focal.test.ts`
- Modify: `apps/web-invitation/src/renderers/blocks/InteractiveBlockElementBox.tsx`, `PhotoFrame.tsx` (accept a live focal override), `blocks.css` (crop outline)
- Modify: `apps/web-admin/src/app/templates/components/studio-element-inspector.tsx` (two sliders in the Gaya tab's photo section)
- Test: `photo-focal.test.ts`; inspector test file next to the inspector (follow the existing `*.test.ts` pattern)

**Interfaces:**
- Consumes: Task 1 fields, patch type and sanitizer.
- Produces:
  - `focalAfterDrag(args: { focalX: number; focalY: number; dxPx: number; dyPx: number; boxW: number; boxH: number; naturalW: number; naturalH: number; fit: 'cover' | 'contain' }): { focalX: number; focalY: number }`, in `photo-focal.ts`.
  - Crop mode posts `onTransformElement(element.id, { focalX, focalY })` once, on pointer-up.

- [ ] **Step 1: Write failing tests for `focalAfterDrag`.**
  - **Cover, landscape photo** (natural 2000×1000, box 200×200): the rendered image is 400 px wide, so the horizontal overflow is 200 px.
    - `dxPx: +100` from 50 → `focalX: 0`. Dragging the photo right reveals its left side.
    - `dxPx: -100` → 100.
    - `dyPx` changes nothing, because there is no vertical overflow; `focalY` stays.
  - **Clamping:** `dxPx: +10000` → 0; never below 0 or above 100.
  - **No change:** `fit: 'contain'`, or `naturalW: 0` → returns the input unchanged. No NaN.
  - **Inverted pan:** a drag of +d over overflow O changes focal by `-d / O * 100`.
- [ ] **Step 2: Run** `npm test -w web-invitation`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `focalAfterDrag`.**
  - Rendered size for cover: `scale = max(boxW/naturalW, boxH/naturalH)`.
  - `overflowX = naturalW*scale - boxW`, and the same for y.
  - Return the input unchanged when overflow ≤ 0 on an axis.
- [ ] **Step 4: Add crop mode to `InteractiveBlockElementBox`.**
  - **Entering:** `onDoubleClick` on a selected, unlocked `photoFrame` with a source toggles `cropMode`.
  - **While active:**
    - Pointer-down on the element pans instead of moving. Live focal goes to `PhotoFrame` through a `focalOverride` prop.
    - Natural size comes from the rendered `<img>` (`naturalWidth/naturalHeight`).
    - Box size comes from the element's design width and `heightPx`.
    - Pointer travel divides by `scale` to get design px.
  - **Exiting:** Escape, pointer-down outside the element (document listener), or double-click.
  - **While active:** resize and rotate handles are hidden, and the element has class `gt-free-el--crop` (dashed 1.5px outline in `blocks.css`).
  - Pan works for `free` and `flow` photos, because it changes focal, not position. A locked element never enters crop mode.
- [ ] **Step 5: Add inspector sliders.**
  - In the photo section of the inspector, add two range inputs:
    - "Geser foto mendatar" → `focalX`
    - "Geser foto tegak" → `focalY`
  - Range 0..100, step 1, default display 50.
  - Each change patches the element with `mergeKey` `focal-${element.id}` (the `updateElement` action), so one slider drag is one undo step.
  - Add a hint line: "Dobel-klik foto di HP untuk menggeser langsung."
- [ ] **Step 6: Run** `npm test -w web-invitation` and `npm test -w web-admin`, plus the `tsc --noEmit` of both apps. Expected: green.
- [ ] **Step 7: Commit** `feat(studio): pan the visible part of a photo (Atur potongan)`.

### Task 3: Photo size from the asset's aspect ratio

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/photo-placement.ts`, `photo-placement.test.ts`
- Modify: `apps/web-admin/src/app/templates/components/studio/studio-shell.tsx` (`handlePickAsset` uses it)

**Interfaces:**
- Produces:
  - `PHOTO_PLACE_WIDTH = 240`
  - `photoSizeForAspect(naturalW: number, naturalH: number): { width: number; heightPx: number }`
  - `readImageSize(blob: Blob): Promise<{ w: number; h: number } | null>`: uses `createImageBitmap`, returns null on failure and closes the bitmap.
  - `photoElementFromAsset(order: number, size: { w: number; h: number } | null): Partial<CanvasElement>` returns `{ imageAssetOrder: order, label: \`Foto ${order + 1}\`, width, heightPx }`. With a null size it uses 240 × 300.

- [ ] **Step 1: Write failing tests.**
  - `photoSizeForAspect(1000, 1000)` → `{ width: 240, heightPx: 240 }`.
  - `(4000, 500)` → heightPx 30.
  - `(500, 4000)` → 1920.
  - `(10, 100000)` → 2400.
  - `(0, 0)` or NaN → `{ width: 240, heightPx: 300 }`.
  - `photoElementFromAsset(2, null)` → label `Foto 3`, 240 × 300.
- [ ] **Step 2: Run** `npm test -w web-admin`. Expected: FAIL.
- [ ] **Step 3: Implement the functions,** then change the photo branch of `handlePickAsset`:
  - read the size;
  - `addPreset('photo', photoElementFromAsset(order, size))`.
- [ ] **Step 4: Run** `npm test -w web-admin` and `tsc --noEmit`. Expected: green.
- [ ] **Step 5: Commit** `feat(studio): photos added from Aset keep their aspect ratio`.

### Task 4: Drag a photo from Aset onto the phone

**Files:**
- Modify: `apps/web-admin/src/app/templates/components/studio/panel-assets.tsx` (photo tiles draggable), `studio-shell.tsx` (`handleDropAt`, pending drop, `onHitResult`)
- Create (if logic is extracted): `apps/web-admin/src/app/templates/utils/studio-drop.ts`, with test

**Interfaces:**
- Consumes: Task 3 `readImageSize`, `photoElementFromAsset`; existing `PRESET_DRAG_TYPE`, `bridge.hitTest`, `createElementPreset(kind, theme, { yPx, blockHeightPx })`.
- Produces:
  - `ASSET_DRAG_TYPE = 'application/x-irvite-asset'`, exported from `panel-assets.tsx`. Its data is the photo's order as a string.
  - `parseDropPayload(dt: { getData(t: string): string }): { kind: 'preset'; preset: ElementPresetKind } | { kind: 'photo'; order: number } | null`, in `studio-drop.ts`. It rejects non-integer or out-of-range orders (0..23).

- [ ] **Step 1: Write failing tests for `parseDropPayload`.**
  - Preset data → preset.
  - Asset `'3'` → photo 3.
  - Asset `'x'`, `'-1'`, `'24'` → null.
  - Both present → asset wins.
- [ ] **Step 2: Run, see FAIL; implement; make the photo tiles draggable.**
  - Set both `ASSET_DRAG_TYPE` and `text/plain` to `Foto N`.
  - Ornament tiles and background-pick mode stay click-only.
- [ ] **Step 3: Extend the pending drop** so it carries either a preset kind or a photo order.
  - When the hit result arrives for a photo, the element is `createElementPreset('photo', theme, { yPx, blockHeightPx })` merged with `photoElementFromAsset(order, size)`.
  - Read the size before dispatching.
  - Timeout and no-hit fall back to `handlePickAsset` behaviour.
- [ ] **Step 4: Run** `npm test -w web-admin` and `tsc --noEmit`. Expected: green.
- [ ] **Step 5: Commit** `feat(studio): drag a photo from Aset onto the phone`.

### Task 5: Ganti foto (replace from the element)

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/photo-replace.ts`, `photo-replace.test.ts`
- Modify: `studio-shell.tsx` (replace mode in `handlePickAsset`, rail switch), `panel-assets.tsx` (hint and `pickForReplace` prop), `selection-toolbar.tsx` ("Ganti foto" button for `photoFrame`), `studio-element-inspector.tsx` (Isi tab thumbnail grid and "Unggah foto baru")

**Interfaces:**
- Consumes: `useImageAssets().uploadImage(file): Promise<number | null>`, `BlobImage`, `UploadPhotoButton`.
- Produces:
  - `replacePhotoOrder(element: CanvasElement, order: number | null): Partial<CanvasElement> | null`.
    - Returns `{ imageAssetOrder: order ?? undefined, focalX: undefined, focalY: undefined }` for a `photoFrame`.
    - Returns null for any other kind, or when `order` equals the current one.
  - Panel prop `pickForReplace: boolean`, true when the selected element is a `photoFrame` and the Aset rail tab is open.

- [ ] **Step 1: Write failing tests for `replacePhotoOrder`.**
  - photoFrame order 1 → 4: patch with order 4 and focal cleared.
  - Same order → null.
  - Text element → null.
  - `null` → patch with `imageAssetOrder: undefined`, which means the main invitation photo.
- [ ] **Step 2: Run, see FAIL, implement.**
- [ ] **Step 3: Wire the UI.**
  - **Shell:** `handlePickAsset` checks replace mode before background mode and before adding. It dispatches `updateElement` with the patch and shows the toast "Foto diganti.".
  - **Toolbar:** a "Ganti foto" icon button (title and aria-label "Ganti foto"), shown only for `photoFrame`. It sets the rail tab to `aset`. The toolbar receives an `onReplacePhoto` callback.
  - **Panel:** when `pickForReplace`, show the hint `Klik foto untuk <b>mengganti foto terpilih</b>.` and mark the current photo's tile with `aria-pressed="true"`.
  - **Inspector Isi:** replace the "Foto di bingkai" `<select>`:
    - a grid of tiles: "Otomatis", then each photo, with the current one pressed;
    - below it, `UploadPhotoButton` with label "Unggah foto baru". It awaits `uploadImage`; on a non-null order it applies `replacePhotoOrder`; on null it changes nothing.
- [ ] **Step 4: Run** `npm test -w web-admin` and `tsc --noEmit`. Expected: green.
- [ ] **Step 5: Commit** `feat(studio): Ganti foto from the toolbar, inspector and Aset`.

### Task 6: Unggah foto lalu taruh (Tambah panel)

**Files:**
- Modify: `apps/web-admin/src/app/templates/components/studio/panel-add.tsx` ("Unggah foto" button under the Foto tile), `studio-shell.tsx` (`placeUploadedPhoto`), `use-preview-bridge.ts` (if `hitTest` needs a promise form)
- Modify: `apps/web-admin/src/app/templates/utils/photo-placement.ts` (add `stageCenterPoint`) and `photo-placement.test.ts`

**Interfaces:**
- Consumes: Task 3 helpers; `uploadImage`; `bridge.hitTest(x, y)`; the `onHitResult` pending mechanism from Task 4.
- Produces:
  - `stageCenterPoint(rect: { left: number; top: number; width: number; height: number }): { x: number; y: number }`.
  - Upload-and-place reuses Task 4's pending drop with a photo order at the stage centre point.

- [ ] **Step 1: Write failing tests.**
  - `stageCenterPoint({ left: 100, top: 50, width: 390, height: 844 })` → `{ x: 295, y: 472 }`.
  - The pending-drop helper, given a photo order and no hit result before the timeout, falls back to the normal add, with the same photo order.
- [ ] **Step 2: Run, see FAIL, implement.**
  - The Tambah panel button calls `onUploadPhoto(file)`.
  - The shell awaits `uploadImage`. If the order is null, nothing more happens; the error message is already shown.
  - Otherwise it reads the size and starts a hit-test at the centre of the preview iframe's bounding rect.
  - The hit result places the photo, centred vertically on `yPx` (`y = yPx - heightPx/2`, clamped as in Global Constraints).
- [ ] **Step 3: Run** `npm test -w web-admin` and `tsc --noEmit`. Expected: green.
- [ ] **Step 4: Commit** `feat(studio): upload a photo from Tambah and place it on the page`.

### Task 7: Visual fixture, then full verification

**Files:**
- Modify: `apps/web-invitation/src/dev-fixtures/fixtures.ts` (new fixture `photo-focal`: three photos of the same wide image with focalX 0 / 50 / 100), `e2e/visual/studio-render.spec.ts` (snapshot for `photo-focal` at 390)

- [ ] **Step 1: Add the fixture and snapshot test.**
  - Generate the baseline with `npm run test:visual -- --update-snapshots`, for the new snapshot only.
  - Check by eye that the three photos show the left part, the middle and the right part.
- [ ] **Step 2: Run all suites.**
  - `npm test -w web-admin`
  - `npm test -w web-invitation`
  - `cd apps/api-server && npx jest`
  - `tsc --noEmit` for both web apps
  - `npm run test:visual`
  - Expected: all green; the existing snapshots are unchanged.
- [ ] **Step 3: Commit** `test(visual): photo focal fixture`.
- [ ] **Step 4: Hands-on check (controller), with screenshots for the user.**
  1. Drag a photo from Aset onto the phone. The box has the photo's ratio and lands where it was dropped.
  2. Double-click the photo, pan it, press Escape. The public page shows the same crop.
  3. Use "Ganti foto" from the toolbar, then from the inspector. The box stays and the photo changes.
  4. In Tambah → "Unggah foto", upload a HEIC. It lands in the visible block.
  5. Upload with 24 photos present. The message shows and no element is added.
