# Studio Fase B3: Video Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Template authors can upload up to 3 videos per template, place them as a `video` element (autoplay muted loop, or tap to play with sound) and use one as a section background, with lazy loading on the public page.

**Architecture:**
- **Assets:** videos are template assets in a new `video` slot (orders 0–2), each with a `videoPoster` image at the same order. The poster is captured from the first frame in the browser at upload time.
- **Rendering:** a new element kind `video` and a new block background type `video` render through one `LazyVideo` component in web-invitation. It shows the poster first and only attaches the source when near the viewport.
- **API:** the server gains the slots, 30 MB / 3 videos / 150 MB-total limits, and HTTP Range support on the asset file endpoint.

**Tech Stack:**
- NestJS + class-validator, Jest (api-server)
- Next 16 / React with `tsx --test` (web-admin, web-invitation)
- Playwright visual tests
- No new dependencies and no DB migration (`TemplateAsset.slot` is a varchar).

**Spec:** `docs/superpowers/specs/2026-12-13-studio-kelompok-1-design.md`:
- §8 Fase B point 7
- §13 (Fase B split)
- §6 of section 13 rules (media limits)
- §9 (browser targets, sound only after a user gesture)
- §15 (B3 decisions)

## Global Constraints

- **Branch:** `feat/studio-fase-b3`, cut from `feat/studio-p0-fixes` after the B2 merge.
- **Schema sync, three places** (`forbidNonWhitelisted` is on):
  - API DTO: `apps/api-server/src/templates/dto/template-config.dto.ts`
  - Studio model: `apps/web-admin/src/app/templates/utils/template-studio-model.ts` and `studio-blocks.ts`
  - Renderer: `apps/web-invitation/src/utils/config-normalizer.ts` and `src/preview/preview-types.ts`
- **Limits (spec §15, verbatim):**
  - Video MP4/WebM only, max **30 MB** per file, max **3** videos per template.
  - All assets of one template max **150 MB**, checked on the server and counting already-stored assets.
  - No server transcoding.
- **Untouched legacy paths:**
  - The legacy `background` slot (template-level video background) and `TemplateBackgroundMediaDto` stay as they are.
  - The six hand-coded templates are not touched.
- **Published invitations must not change by themselves.** Configs without video fields render exactly as before.
- **Playback rules:**
  - Sound only after a user gesture. `autoplay` mode and background videos are always `muted loop playsInline`.
  - While a `tap` video plays, the invitation's background music pauses. It resumes when the video pauses or ends.
- **Lazy loading:** no video bytes are requested before the element or block is within about one viewport. Videos pause when they leave the screen. The poster shows first. Under `prefers-reduced-motion`, background videos and `autoplay` videos show only the poster.
- **Studio:** `autoplay` and background videos play muted. A `tap` video shows its poster and a play badge, and a click on it selects the element instead of playing it.
- **Copy:** all UI text is Indonesian, exactly as written in this plan.
- **Hygiene:**
  - No `console.log`, no new dependencies, no DB migration.
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Never stage `apps/api-server/src/templates/template-versions.service.spec.ts`.

## Review Focus

1. **Range requests on the asset file endpoint.** A 30 MB MP4 must play and seek on Safari iOS, which requires 206 responses.
   - Expected: `Range: bytes=0-1` → 206 with `Content-Range` and `Accept-Ranges: bytes`.
   - Expected: a malformed or unsatisfiable range → 416.
   - Expected: no Range header → 200 as today.
   - → Task 1 tests.
2. **Size and count limits at every hop.** The chain is studio → web-admin proxy route → API multer → service → package export/import.
   - A 30 MB video must pass every hop.
   - A 4th video, a 31 MB video, or a template that would exceed 150 MB total must be refused with a clear Indonesian message in the studio, not a silent failure.
   - → Task 1 tests for the server limits. Task 4 tests for the studio messages and per-request upload.
3. **No video bytes before the section is near.**
   - On a page with a video far below the fold, the `<video>` has no `src` / `<source>` until it intersects with `rootMargin: '100% 0px'`.
   - The poster `<img>` is lazy.
   - → Task 3 tests on the markup and on the pure `shouldAttachSource` helper.
4. **Music and video sound don't overlap.**
   - Starting a `tap` video pauses background music. Pausing or ending the video resumes music only if music was playing before.
   - → Task 3 test of the pure `musicActionFor` helper.
5. **Old configs and the legacy background are unchanged.**
   - Existing visual snapshots stay byte-identical.
   - The legacy `background` slot still accepts MP4/WebM up to its old limit.
   - → Task 3 visual run. Task 1 regression test for the legacy slot.

---

### Task 1: API: video slots, limits, Range support

**Files:**
- Modify:
  - `apps/api-server/src/templates/template-package.ts` (`TemplateAssetSlot`, `VALID_SLOTS`, `TEMPLATE_PACKAGE_LIMITS`, manifest `assets.videos?` / `assets.videoPosters?`)
  - `apps/api-server/src/templates/templates.service.ts` (`detectTemplateAsset`, `replaceAssets` limits and totals, package import/export)
  - `apps/api-server/src/templates/templates.controller.ts` (`ASSET_UPLOAD_LIMITS` / `PACKAGE_UPLOAD_LIMITS` `fileSize`, `getAssetFile` Range)
- Reuse: `apps/api-server/src/media/media-stream-range.ts` (`parseSingleByteRange`, `RangeNotSatisfiableError`)
- Test: the existing templates service/controller/package specs (find them with `grep -rl replaceAssets apps/api-server/src --include=*.spec.ts`)

**Interfaces:**
- Produces:
  - Slots `'video' | 'videoPoster'` added to `TemplateAssetSlot`.
  - `TEMPLATE_PACKAGE_LIMITS`:
    - `videoBytes: 30 * 1024 * 1024`
    - `maxVideos: 3`
    - `totalAssetBytes: 150 * 1024 * 1024`
    - image and audio limits unchanged
    - `files` stays 36, which already covers 24 images + 3 videos + 3 posters + others
  - Multer `fileSize` for both upload limits: `30 * 1024 * 1024`.
  - `getAssetFile(assetId)` also returns `storageKey` / a range-capable stream factory, so the controller can stream a byte range.
- Rules:
  - `video` accepts only `MP4` / `WEBM` signatures, `order` 0–2.
  - `videoPoster` accepts PNG/JPEG/WebP, `order` 0–2, image limit (5 MB).
  - Count rule: after the upload, the template may hold at most 3 `video` assets.
  - Total rule: the sum of every stored asset of the template after the upload ≤ 150 MB. A replaced (same slot+order) asset's old size does not count.
  - Legacy `background` keeps its current video acceptance and its old 8 MB limit. Rename the old constant to `legacyBackgroundVideoBytes: 8 * 1024 * 1024` and use it for that slot only.

- [ ] **Step 1: Write failing tests.**
  - `replaceAssets` with a 31 MB `video` → 413 "video asset exceeds its size limit".
  - A `video` with `order: 3` → 400. With orders 0–2 occupied, re-uploading order 0 replaces it and is accepted.
  - A PNG in the `video` slot → 400.
  - An MP4 in the `videoPoster` slot → 400.
  - A total over 150 MB (stub stored sizes) → 413 with message `template assets exceed 150 MB in total`.
  - The legacy `background` slot with a 9 MB MP4 → 413 (unchanged behaviour).
  - Controller `getAssetFile`:
    - `Range: bytes=0-1` → status 206, `Content-Range: bytes 0-1/<size>`, `Content-Length: 2`, `Accept-Ranges: bytes`.
    - No Range → 200 with `Accept-Ranges: bytes`.
    - `Range: bytes=999999999-` → 416 with `Content-Range: bytes */<size>`.
  - Package parse accepts `assets.videos` (≤ 3) and `assets.videoPosters`.
- [ ] **Step 2: Run** `cd apps/api-server && npx jest src/templates src/media`. The new tests fail.
- [ ] **Step 3: Implement.**
  - Stream the range with `createReadStream(path, { start, end })` through the existing storage service. Add a `createReadStream(key, range?)` overload if it lacks one.
  - Keep the `Cache-Control` and `nosniff` headers.
  - Keep `Content-Length` correct for both 200 and 206.
- [ ] **Step 4: Run the full `npx jest`; all green.**
- [ ] **Step 5: Commit** `feat(templates): video asset slots, limits and range requests`.

### Task 2: Config schema: video element and video background

**Files:**
- Modify the four schema files from Global Constraints, plus:
  - `apps/web-admin/src/app/templates/utils/preview-assets.ts` (`referencedVideoOrders`, `selectPreviewAssets` accepts `video` / `videoPoster` slots)
  - `apps/web-admin/src/app/templates/utils/package-assets.ts` (declare and remap video orders)
- Test: the existing DTO spec, `config-normalizer.test.ts`, `preview-assets.test.ts`, `package-assets.test.ts`

**Interfaces:**
- Element kind `'video'` is added to the DTO `@IsIn` list and to the `CanvasElementKind` unions. Element fields, all optional:
  - `videoAssetOrder?: number` (int 0–2)
  - `videoMode?: 'autoplay' | 'tap'` (default `'autoplay'`)
  - `videoFit?: 'cover' | 'contain'` (default `'cover'`)
  - The video reuses the existing `heightPx` and `cornerRadiusPx`.
- Block background:
  - `type` adds `'video'`.
  - New `videoAssetOrder?: number` (0–2).
  - The renderer treats `type: 'video'` without a resolvable video as `'none'` plus color fallback, like the missing-image case.
- web-admin `preview-assets.ts`:
  - `referencedVideoOrders(config): Set<number>` covers elements of kind `video` and block backgrounds of type `video`.
  - `selectPreviewAssets` keeps `video` and `videoPoster` assets whose order is referenced.
  - `PREVIEW_ASSET_LIMITS.videoBytes` becomes 30 MB and `totalBytes` 150 MB.
  - Videos are ranked after images, so a cut drops videos first.
- web-admin `package-assets.ts`:
  - Videos and posters are declared in the manifest as `videos` / `videoPosters`, ordered.
  - `remapConfigAssetOrders` gains a `videoMap` and remaps `videoAssetOrder` on elements and block backgrounds. Missing → field cleared.

- [ ] **Step 1: Write failing tests.**
  - DTO:
    - Accepts a video element with `videoAssetOrder: 2, videoMode: 'tap', videoFit: 'contain'`.
    - Rejects `videoAssetOrder: 3`, `videoMode: 'loop'`, `videoFit: 'fill'`.
    - Accepts a block background `{ type: 'video', videoAssetOrder: 0 }`.
  - Normalizer:
    - An unknown mode → undefined.
    - Order 5 → dropped.
    - An element without video fields is unchanged.
  - `referencedVideoOrders` from an element and from a block background.
  - `selectPreviewAssets` keeps a referenced 20 MB MP4 and its poster, and drops an unreferenced video.
  - Package remap: `{2→0}` remaps an element and a background, and a dropped order clears the field.
- [ ] **Step 2: Run them; they fail.**
  - `npm test -w web-admin`
  - `npm test -w web-invitation`
  - `cd apps/api-server && npx jest src/templates`
- [ ] **Step 3: Implement the fields in every listed file.**
- [ ] **Step 4: Run all three suites and both `tsc --noEmit`; all green.**
- [ ] **Step 5: Commit** `feat(templates): video element and video background in the config schema`.

### Task 3: Renderer: LazyVideo, video element, video background

**Files:**
- Create:
  - `apps/web-invitation/src/renderers/blocks/LazyVideo.tsx` (`'use client'`)
  - `video-model.ts` and `video-model.test.ts`
- Modify:
  - `BlockBackground.tsx` (type `'video'`)
  - `themes/generic.tsx`: `renderElement` case `'video'`; resolvers `resolveVideoAsset(order)` / `resolveVideoPoster(order)` from `template.assets` slots `video` / `videoPoster` through `resolveTemplateAssetSrc`; music pause/resume wiring with the existing `audioRef`
  - `blocks.css`
  - `apps/web-invitation/src/app/preview/template/page.tsx`, if its asset mapping filters slots
- Test:
  - `video-model.test.ts`
  - `BlocksRenderer.test.ts` (markup)

**Interfaces:**
- Consumes the Task 2 fields.
- Produces in `video-model.ts`:
  - `shouldAttachSource({ nearViewport, reducedMotion, mode, userStarted }): boolean`
    - `autoplay` and background: true when near and not reduced motion.
    - `tap`: true only after `userStarted`.
  - `musicActionFor(event: 'videoPlay' | 'videoPauseOrEnd', state: { musicWasPlaying: boolean }): 'pause' | 'resume' | 'none'`
  - `videoMimeFor(src: string, mimeType?: string): string | undefined`
- `LazyVideo` props:
  - `src`, `poster`
  - `mode: 'autoplay' | 'tap' | 'background'`
  - `fit`
  - `editing`
  - `onSoundStart?()`, `onSoundStop?()`
- `LazyVideo` behaviour:
  - Renders the poster `<img loading="lazy">` underneath.
  - Attaches `<video preload="none" playsInline muted loop>` (or with controls and sound for `tap` after the user taps).
  - Uses an `IntersectionObserver` with `rootMargin: '100% 0px'` and pauses when off screen.
  - Is SSR-safe: no window access in render.
  - In `tap` mode, before the tap, it shows a play button `aria-label="Putar video"`.
  - When `editing` is true, a `tap` video never plays.

- [ ] **Step 1: Write failing tests.**
  - `shouldAttachSource` for each mode and state.
  - `musicActionFor`:
    - play with music playing → pause.
    - end after pause → resume.
    - play with music not playing → none, then end → none.
  - Markup (`renderToStaticMarkup`):
    - A video element renders the poster img and no `src` on `<video>` / no `<source>`.
    - A `tap` video has the "Putar video" button.
    - A block with `background.type: 'video'` renders the poster as background fallback.
    - A config without video renders byte-identical to before (existing fixtures).
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement.**
  - Background video: `object-fit: cover`, behind the overlay, always muted.
  - Video element box sizing follows the photoFrame element (width + `heightPx`, `cornerRadiusPx`, `overflow: clip`).
- [ ] **Step 4: Verify.**
  - Run `npm test -w web-invitation`, both `tsc`, and `npm run test:visual`. Existing snapshots must be unchanged.
- [ ] **Step 5: Commit** `feat(renderer): lazy video element and video section background`.

### Task 4: Studio: upload videos in Aset, add from Tambah

**Files:**
- Create:
  - `apps/web-admin/src/app/templates/components/studio/use-video-assets.ts` (twin of `use-image-assets.ts`)
  - `apps/web-admin/src/app/templates/utils/video-poster.ts` and its test (pure parts)
- Modify:
  - `panel-assets.tsx` ("Video" section)
  - `panel-add.tsx` ("Video" tile)
  - `use-studio-persistence.ts` (dirty video/poster assets uploaded one video per request)
  - `studio-shell.tsx` (wiring)
  - `element-presets.ts` (video preset)
  - `apps/web-admin/src/app/api/templates/[templateId]/assets/route.ts`: raise `MAX_REQUEST_BYTES` to `36 * 1024 * 1024`, so one 30 MB video + poster + form overhead fits. Check `apps/web-admin/src/proxy.ts` does not cap the body below that for this route, and document what you found.

**Interfaces:**
- `videoSourceError(file: File): string | null`
  - Not `video/mp4` / `video/webm` → "Format video harus MP4 atau WebM."
  - More than 30 MB → "Ukuran video maksimal 30 MB."
- `nextFreeVideoOrder(used: Set<number>): number | null`
  - Null when 0–2 are taken. The message is then "Maksimal 3 video per template."
- `capturePoster(file: File): Promise<{ poster: Blob; width: number; height: number }>`
  - Loads the file into an off-DOM `<video muted playsInline>` via an object URL.
  - Seeks to 0.1 s and draws to a canvas.
  - Exports WebP (fallback JPEG) at most 1280px wide.
  - Revokes the URL.
  - On failure it rejects. The upload then stops with "Sampul video gagal dibuat. Coba file lain."
- `videoElementFromAsset(order, size)`: a free `video` element 240px wide with height from the video's aspect, `videoMode: 'autoplay'`, `videoFit: 'cover'`, centred in the visible section like B1's photo placement (reuse `stageCenterPoint` / `photoSizeForAspect`).
- Aset panel "Video" section:
  - Label "Video" with a count "N/3".
  - Button "Unggah video", disabled at 3.
  - Hint "MP4 atau WebM, maksimal 30 MB".
  - Thumbnails from the posters with a play badge.
  - Clicking a thumbnail with a video element selected replaces its `videoAssetOrder`. Otherwise it adds a video element.
- Tambah panel: tile "Video".
  - With videos, it adds a video element using the lowest order.
  - Without videos, it opens the file picker and then places it.
- Upload progress: while a video uploads, the button shows "Mengunggah video…" and is disabled.
- A server rejection shows the server reason mapped to Indonesian: size, count, total "Total aset template maksimal 150 MB.", type.

- [ ] **Step 1: Write failing tests.**
  - `videoSourceError` cases.
  - `nextFreeVideoOrder`.
  - `videoElementFromAsset` sizing (1920×1080 → 240×135).
  - Persistence splits dirty assets into requests with at most one video each (pure helper `planAssetUploads(dirty): Array<Array<asset>>`).
  - Panel markup:
    - "Video 0/3"
    - "Unggah video" disabled at 3
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement.**
  - `capturePoster` is DOM-bound. Keep it thin and untested, with the pure helpers tested.
- [ ] **Step 4: Run `npm test -w web-admin` and `tsc`; all green.**
- [ ] **Step 5: Commit** `feat(studio): upload videos and add video elements`.

### Task 5: Studio inspector: video element and video background

**Files:**
- Create: `apps/web-admin/src/app/templates/components/studio/video-fields.tsx`
- Modify:
  - `studio-element-inspector.tsx` (kind `video`)
  - `block-inspector.tsx` (Latar tab "Video" option)
  - Their tests

**Interfaces:**
- Video element, Isi tab:
  - "Video": thumbnail picker of the template videos.
  - "Cara putar": segmented "Otomatis (tanpa suara)" / "Ketuk untuk putar".
  - Hint for tap: "Video bersuara diputar saat tamu mengetuknya. Musik latar dijeda selama video diputar."
- Video element, Gaya tab:
  - "Isi bingkai": "Penuh" (`cover`) / "Utuh" (`contain`).
  - "Sudut": the existing radius control.
- Block Latar tab:
  - The jenis latar options gain "Video" next to Polos / Warna / Gradasi / Foto.
  - Choosing it with no videos shows "Unggah video di Aset untuk dipakai sebagai latar.".
  - Otherwise a thumbnail picker.
  - Hint: "Latar video selalu tanpa suara. Sampul video tampil sebelum video dimuat."
  - The existing overlay controls stay available.
- Changing a video element's video keeps its box (like Ganti foto).

- [ ] **Step 1: Write failing tests (inspector markup and patch handlers).**
  - A video element shows "Cara putar" and "Isi bingkai".
  - Picking "Ketuk untuk putar" patches `videoMode: 'tap'`.
  - The block Latar shows "Video", and picking a thumbnail patches `background: { type: 'video', videoAssetOrder }`.
  - With no videos, the empty hint shows.
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test -w web-admin` and `tsc`; all green.**
- [ ] **Step 5: Commit** `feat(studio): video element and video background settings`.

### Task 6: Visual fixtures, then full verification

**Files:**
- Modify: `apps/web-invitation/src/dev-fixtures/fixtures.ts` (with `test-images` for posters)

- [ ] **Step 1: Add the fixtures and their baselines.**
  - Fixtures: `video-element` (one `autoplay` and one `tap` element) and `video-background` (a block with a video background and overlay).
  - Use poster data URLs only, with no video source, so snapshots are deterministic. Readiness must not wait on video.
  - Generate only these baselines. View the w390 PNGs and check them.
- [ ] **Step 2: Run the full verification. All green, existing snapshots unchanged.**
  - `npm test -w web-admin`
  - `npm test -w web-invitation`
  - `cd apps/api-server && npx jest`
  - `tsc` for both web apps
  - `npm run test:visual`
- [ ] **Step 3: Commit** `test(visual): video fixtures`.
- [ ] **Step 4: Hands-on check (controller), with screenshots.**
  1. In the studio, upload a short MP4 (generated locally, e.g. from a canvas `MediaRecorder` WebM or a small committed-free temp file) to Aset. The poster appears and the count reads "1/3".
  2. Add a video from Tambah. It plays muted in the phone preview, and switching to "Ketuk untuk putar" shows the play button.
  3. Set a section background to Video. It plays behind the overlay.
  4. On `/dev/render` or the public page, scroll from far above. The network shows no video request until the section is near. A tap video with music pauses the music.
  5. Range: `curl -r 0-1 -I` on the asset URL returns 206.
