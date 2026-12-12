# Studio Tahap 1 — Bagian Bebas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** GENERIC invitations become a list of blocks (sections) whose elements can be freely placed, each block with its own background, edited in a new full-screen studio that matches the approved mockup.

**Architecture:** A new optional config shape (`layoutMode: 'blocks'`, `blocks[]`) is added beside the legacy shape and is defined in three mirrored places: API DTO + validator, studio model, renderer normalizer. The renderer gets a `BlocksRenderer` branch that reuses GenericTheme's existing widget JSX through a `renderWidget` callback. The studio is rebuilt as a shell of small components driven by a pure, unit-tested reducer; legacy templates are converted by a pure `legacyConfigToBlocks` function when opened.

**Tech Stack:** Next.js 16 (web-admin :3001, web-invitation :3002), NestJS + class-validator (api-server :3000), Prisma/MySQL, `tsx --test` (web apps), Jest (api).

**Spec:** `docs/superpowers/specs/2026-12-12-studio-tahap-1-bagian-bebas-design.md` · Mockup: `C:\project antigravity\Irvite.id\mockups\studio-mockup.html`

## Global Constraints

- Branch: `feat/studio-p0-fixes` (continue on it; base commit `4674837`). Commit after every task with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Before writing Next.js code read the relevant guide in `node_modules/next/dist/docs/` (apps' `AGENTS.md`).
- No new tables, no Prisma migration: `template_assets.slot` is already `VARCHAR(50)`.
- Limits, identical in API, studio and renderer (`BLOCK_LIMITS`): `maxBlocks 16`, `maxElementsPerBlock 40`, `maxElementsTotal 240`, `maxConfigBytesBlocks 262144` (legacy stays `65536`), `refWidth 390`, `refHeight 844`, `fixedHeightMin 120`, `fixedHeightMax 2400`, `maxImageAssets 24`, `desktopColumnMax 480`.
- Exactly one `cover` block, always index 0. `eventDetails` block required and never hidden. Each widget key at most once per invitation.
- Block kinds: `cover, custom, greeting, eventDetails, countdown, gallery, location, rsvp, guestQr, gift, wishes, closing`.
- Binding keys: `none, coupleTitle, partnerOneName, partnerTwoName, eventDate, eventTime, locationName, locationAddress, guestName, introText, closingText`.
- Widget keys: `eventDetails, countdown, gallery, rsvp, guestQr, gift, wishes, map` (legacy `rsvpQr` still accepted on read, never written).
- Element kinds: `text, photoFrame, button, divider, ornament, widget, shape, gradientOverlay`.
- Background photos use asset slot `image`, referenced by **`imageAssetOrder` (0–23)**, matching how ornaments use `assetOrder` (this replaces the spec's `imageAssetId`, so blobs work before the first save — update spec §7.1/§7.2 wording in Task 3's commit).
- Renderer always renders `layoutMode: 'blocks'`, regardless of `TEMPLATE_STUDIO_V2`. API refuses to *save* blocks when `isTemplateStudioV2Enabled()` is false.
- All UI copy in Indonesian, terms as in the mockup (Bagian, Tambah, Aset, Gaya, Data, Riwayat, Persiapan, Tayangkan, Pratinjau, Bebas / Ikut alur / Nempel, Latar, Pas layar).
- Do not touch the 6 CODED renderers. Legacy GENERIC configs (no `layoutMode` or `'legacy'`) must render byte-for-byte as before.

## Review Focus

1. **Free element near the bottom of a screen-height block on a short phone (360×640)** — it must stay inside the block (anchored to bottom), not be cut off. Test in Task 5.
2. **Malformed or hostile `blocks` JSON reaching the public page** (wrong types, 500 blocks, unknown kinds, `javascript:` in colors) — normalizer drops/clamps, page still renders. Tests in Task 4.
3. **Saving a template whose block refers to a missing `imageAssetOrder`** — renderer falls back to the block's color/none instead of a broken image. Test in Task 6.
4. **Undo after deleting a block that held the selected element** — selection is cleared, no crash, redo restores both. Test in Task 8.
5. **Opening a legacy template, not saving, leaving** — DB config unchanged; existing events keep rendering legacy. Test in Task 11 (conversion only on save) + manual check in Task 12.

---

### Task 1: Studio block model and pure block operations (web-admin)

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/studio-blocks.ts`
- Create: `apps/web-admin/src/app/templates/utils/studio-blocks.test.ts`
- Modify: `apps/web-admin/src/app/templates/utils/template-studio-model.ts` (types only)

**Interfaces:**
- Produces (in `template-studio-model.ts`):
  - `CanvasElementKind` += `'shape' | 'gradientOverlay'`; `CanvasBindingKey` = list in Global Constraints; `CanvasWidgetKey` = list + `'rsvpQr'` (legacy).
  - `CanvasElement` gains optional `anchorY?: AnchorY`, `heightPx?: number`, `marginTopPx?: number`, `marginBottomPx?: number`, `stickyTopPx?: number`, `fallbackText?: string`, `shapeKind?: 'rect' | 'circle' | 'arch'`, `fillColor?: string`, `gradient?: { from: string; to: string; angle: number }`. In blocks mode `x`, `y`, `width` are px in the 390-wide frame and `scope` is ignored.
  - `TemplateConfigV1` gains `layoutMode?: 'legacy' | 'blocks'`, `blocks?: StudioBlock[]`.
- Produces (in `studio-blocks.ts`):
  - `type AnchorY = 'top' | 'center' | 'bottom'`; `type StudioBlockKind` (list); `interface BlockHeight { mode: 'auto' | 'screen' | 'fixed'; px?: number }`; `interface BlockOverlay { direction: 'none'|'bottom'|'top'|'left'|'right'|'edges'|'even'; color: string; opacity: number; reach: number }`; `interface BlockBackground { type: 'none'|'color'|'gradient'|'image'; color?: string; gradient?: {from:string;to:string;angle:number}; imageAssetOrder?: number; fit?: 'cover'|'contain'|'repeat'; overlay?: BlockOverlay }`; `interface StudioBlock { id; kind; label; hidden?; height: BlockHeight; background?: BlockBackground; elements: CanvasElement[] }`.
  - `const BLOCK_LIMITS` (values in Global Constraints); `const BLOCK_KIND_LABELS: Record<StudioBlockKind,string>` (`cover 'Sampul'`, `custom 'Bagian Baru'`, `greeting 'Salam'`, `eventDetails 'Detail Acara'`, `countdown 'Hitung Mundur'`, `gallery 'Galeri'`, `location 'Lokasi'`, `rsvp 'RSVP'`, `guestQr 'QR Tamu'`, `gift 'Hadiah'`, `wishes 'Ucapan'`, `closing 'Penutup'`).
  - `newId(prefix: 'blk' | 'el'): string` → `${prefix}_` + 8 base36 chars.
  - `createBlock(kind: StudioBlockKind): StudioBlock` — empty elements, height `{mode:'screen'}` for `cover`, else `{mode:'auto'}`.
  - `addBlock(config, kind, afterBlockId?: string): { config: TemplateConfigV1; blockId: string }`
  - `removeBlock(config, blockId): TemplateConfigV1` — no-op for `cover`/`eventDetails`.
  - `moveBlock(config, blockId, toIndex: number): TemplateConfigV1` — index clamped to ≥1; cover never moves.
  - `updateBlock(config, blockId, patch: Partial<Omit<StudioBlock,'id'|'kind'|'elements'>>): TemplateConfigV1` — ignores `hidden: true` for `eventDetails`.
  - `addElementToBlock(config, blockId, element: CanvasElement): TemplateConfigV1` — no-op when block is at 40 or total at 240, or when the element is a widget whose key is already used.
  - `updateElementInBlock(config, blockId, elementId, patch: Partial<CanvasElement>)`, `removeElementFromBlock(config, blockId, elementId)`, `duplicateElementInBlock(config, blockId, elementId): { config; elementId }` (offset +12 px x/y; widgets not duplicated).
  - `moveElementBetweenBlocks(config, fromBlockId, toBlockId, elementId, yPx: number)`.
  - `anchorFromDropY(yPx: number, blockHeightPx: number): AnchorY` — top third / middle / bottom third.
  - `setElementPositionMode(el: CanvasElement, mode: 'free'|'flow'|'sticky', blockHeightPx: number): CanvasElement` — to free: keeps x/y or centers (`x = (390-width)/2`), sets `anchorY` via `anchorFromDropY`; to sticky: `stickyTopPx` default 16.
  - `widgetsInUse(config): Set<CanvasWidgetKey>`; `findBlockOfElement(config, elementId): StudioBlock | undefined`.
  - `validateBlocks(config): string[]` — Indonesian error strings, e.g. `'Maksimal 16 bagian'`, `'Bagian Sampul harus ada dan paling atas'`, `'Bagian Detail Acara wajib ada dan tidak boleh disembunyikan'`, `'Bagian "<label>" melebihi 40 elemen'`, `'Widget <key> dipakai lebih dari sekali'`, `'Tinggi tetap harus 120–2400 px'`.

- [ ] **Step 1: Write failing tests** in `studio-blocks.test.ts` (node:test + assert, like `template-studio-model.test.ts`):
  - `createBlock('cover').height.mode === 'screen'`, `createBlock('greeting').height.mode === 'auto'`, ids match `/^blk_[a-z0-9]{8}$/`.
  - `addBlock` inserts after the given id; without id appends; `moveBlock(cfg, coverId, 3)` leaves cover at 0; `moveBlock(cfg, x, 0)` puts x at 1.
  - `removeBlock` on cover and eventDetails returns the same blocks; `updateBlock(eventDetailsId, {hidden:true})` stays visible.
  - `addElementToBlock` refuses the 41st element and a second `rsvp` widget anywhere.
  - `duplicateElementInBlock` returns new id, x/y +12.
  - `anchorFromDropY(100, 844) === 'top'`, `(420, 844) === 'center'`, `(800, 844) === 'bottom'`.
  - `validateBlocks` returns the exact strings above for each broken config and `[]` for a valid one.
- [ ] **Step 2:** `cd apps/web-admin && npx tsx --test src/app/templates/utils/studio-blocks.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement the types and functions above. All functions are pure and return new objects (no mutation).
- [ ] **Step 4:** same command → PASS; `npm run test` in web-admin → all pass; `npx tsc --noEmit -p .` clean except stale `.next/types`.
- [ ] **Step 5:** Commit `feat(studio): block model and pure block operations`.

### Task 2: Legacy config → blocks converter (web-admin)

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/legacy-to-blocks.ts`, `legacy-to-blocks.test.ts`

**Interfaces:**
- Consumes: Task 1 types, `createDefaultCanvasElements` (existing).
- Produces: `legacyConfigToBlocks(config: TemplateConfigV1): TemplateConfigV1` — returns config with `layoutMode:'blocks'` and `blocks`, keeps `sections`, `canvasElements` untouched (renderer ignores them in blocks mode). Idempotent: input already `'blocks'` is returned unchanged. Also `isBlocksConfig(config): boolean`.

Mapping (percent → px: `x*390/100`, `y*844/100`, `width*390/100`; `anchorY` from `anchorFromDropY`):
- cover block ← `canvasElements` with `scope:'cover'` (or the cover set from `createDefaultCanvasElements` when none), height `screen`, background `{type:'none'}`; the renderer then shows the legacy `background` slot asset behind the cover (`fallbackCoverImage`, Task 6), so the cover looks as before.
- One block per **enabled** legacy section in `order`: `hero` → `custom` block named "Pembuka" with page-scope canvas elements (flow); `greeting` → title text (`heading` font) + `introText` binding text + photoFrame; `eventDetails` → widget `eventDetails`; `countdown`/`gallery`/`location` → widget `countdown`/`gallery`/`map`; `rsvp` → widget `rsvp`; `guestQr` → widget `guestQr`; `closing` → `closingText` text + `coupleTitle` text. Add `gift` and `wishes` blocks at the end (before `closing`) only if the legacy renderer would show them — they are data-driven, so always add them as blocks with their widget (widgets render nothing when there is no data).
- Converted section elements are `positionMode:'flow'` (matching the legacy stacked look), colors/fonts from theme.

- [ ] **Step 1: Failing tests:** for `createPresetConfig(<each preset id>)`: result passes `validateBlocks` with `[]`; block kinds order equals enabled section order (+ gift, wishes before closing); cover elements keep their bindings (`coupleTitle`, `eventDate`, `guestName`); the `open-cover` button exists in cover with `anchorY:'bottom'`; a disabled `gallery` section produces no gallery block; calling twice returns deep-equal output; legacy `sections` array is preserved.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS + full web-admin tests.
- [ ] **Step 5:** Commit `feat(studio): convert legacy GENERIC config to blocks`.

### Task 3: API — DTO, validator, flag gate, `image` asset slot

**Files:**
- Modify: `apps/api-server/src/templates/dto/template-config.dto.ts`, `utils/config-validator.ts`, `templates.service.ts`, `template-package.ts`
- Test: `utils/config-validator.spec.ts`, `templates.service.spec.ts` (existing), `template-package.spec.ts` (create if absent)
- Modify: spec doc `imageAssetId` → `imageAssetOrder` wording.

**Interfaces:**
- Produces: `StudioBlockDto`, `BlockHeightDto`, `BlockBackgroundDto`, `BlockOverlayDto` (class-validator, `@ValidateNested` + `@Type`), `TemplateConfigDto.layoutMode?: 'legacy'|'blocks'`, `TemplateConfigDto.blocks?: StudioBlockDto[]` (`@ArrayMaxSize(16)`), `StudioBlockDto.elements` `@ArrayMaxSize(40)`. `CanvasElementDto` extended with the Task 1 fields; in blocks mode `x` range `-200..590`, `y` `-200..2600`, `width` `8..780` (px) — implement as: keep DTO ranges wide (`x,y: -200..2600`, `width: 5..780`) and let `validateTemplateConfig` apply the percent ranges (`-20..120`, `5..100`) only to legacy `canvasElements`. Hex colors validated with `/^#[0-9a-fA-F]{6}$/`; `opacity`/overlay `opacity` `0..1`; `reach` `10..100`; `angle` `0..360`; `imageAssetOrder` int `0..23`; `heightPx`/`fixed px` `120..2400`.
- `validateTemplateConfig(config)`: byte limit `262144` when `layoutMode==='blocks'`, else `65536`; in blocks mode apply the same rules as `validateBlocks` (Task 1) with English messages (API messages are English today): `'Maximum 16 blocks allowed'`, `'Exactly one cover block is required and it must be first'`, `'The eventDetails block must be present and visible'`, `'Maximum 240 elements allowed'`, `'Widget <key> can be used only once'`. Legacy `sections` validation unchanged and still required.
- `templates.service.ts`: on create/update/version-draft, if `config.layoutMode==='blocks' && !isTemplateStudioV2Enabled()` → `BadRequestException('Block layout requires TEMPLATE_STUDIO_V2')`. Slot `'image'` accepted in asset upload (PNG/JPEG/WebP, 5 MB, order `0..23`), same handling as `ornament`.
- `template-package.ts`: `TemplateAssetSlot` += `'image'`; `VALID_SLOTS` += `'image'`; order rule `(slot==='ornament' && order>7) || (slot==='image' && order>23) || (!['ornament','image'].includes(slot) && order!==0)` → reject; manifest `assets.images?: string[]` (max 24).

- [ ] **Step 1: Failing tests:** valid blocks config passes; 17 blocks → 400; cover at index 1 → 400; hidden eventDetails → 400; two `rsvp` widgets → 400; 200 KB blocks config passes, 300 KB fails; 70 KB legacy config still fails; legacy canvas element `x: 300` still fails; color `'red'` fails; service rejects blocks save with flag off and accepts with flag on; asset upload with slot `image` order 23 ok, order 24 rejected; package with `images` array of 25 rejected.
- [ ] **Step 2:** `cd apps/api-server && npx jest src/templates` → new tests FAIL. **Step 3:** implement. **Step 4:** `npx jest src/templates` → all pass (was 178).
- [ ] **Step 5:** Commit `feat(api): validate block layout configs and image asset slot`.

### Task 4: Renderer normalizer for blocks (web-invitation)

**Files:**
- Modify: `apps/web-invitation/src/preview/preview-types.ts` (mirror Task 1 types exactly), `apps/web-invitation/src/utils/config-normalizer.ts`
- Test: `apps/web-invitation/src/utils/config-normalizer.test.ts`

**Interfaces:**
- Produces: `NormalizedCanvasElement` extended with Task 1 element fields (`anchorY` default `'top'`, margins default 0, `kind` union widened); `NormalizedBlock` (= `StudioBlock` with all defaults filled, `hidden` boolean); `NormalizedTemplateConfig.layoutMode: 'legacy' | 'blocks'` (default `'legacy'`), `.blocks?: NormalizedBlock[]`. `BLOCK_LIMITS` duplicated as a constant in `config-normalizer.ts` (same values).
- Rules: only when `rawConfig.layoutMode === 'blocks'` and `blocks` is an array is blocks mode chosen; otherwise `'legacy'` with today's output unchanged. Blocks sliced to 16, elements to 40 per block and 240 total; unknown kinds dropped; colors not matching `/^#[0-9a-fA-F]{6}$/` dropped (fallback theme); numbers clamped to Task 3 ranges; strings truncated (labels 80, text 500); if no cover block → synthesize empty cover at 0; if cover not first → move it first; duplicate widget keys after the first are dropped.

- [ ] **Step 1: Failing tests:** legacy config output deep-equals the pre-change output (snapshot one preset config inline); blocks config normalized; 500 blocks → 16; `color:'javascript:alert(1)'` → undefined; `kind:'script'` element dropped; missing cover synthesized; second `rsvp` widget dropped; `x: 1e9` clamped to 2600.
- [ ] **Step 2:** `cd apps/web-invitation && npx tsx --test src/utils/config-normalizer.test.ts` → FAIL. **Step 3:** implement. **Step 4:** PASS + `npm test` (226+).
- [ ] **Step 5:** Commit `feat(invitation): normalize block layout configs`.

### Task 5: Free-layer layout math (web-invitation)

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/block-layout.ts`, `block-layout.test.ts`

**Interfaces:**
- Produces:
  - `columnWidth(viewportWidth: number): number` → `min(viewportWidth, 480)`.
  - `layoutScale(columnWidthPx: number): number` → `columnWidthPx / 390`.
  - `blockHeightPx(block: NormalizedBlock, opts: { columnWidthPx: number; viewportHeightPx: number; flowHeightPx: number }): number` — `screen` → viewportHeight; `fixed` → `px * scale`; `auto` → `max(flowHeightPx, maxFreeBottom * scale, 120*scale)` where `maxFreeBottom` = max over visible free elements of `y + (heightPx ?? estimated 60)`.
  - `freeElementBox(el: NormalizedCanvasElement, opts: { scale: number; blockHeightPx: number; designHeightPx: number }): { left: number; top: number; width: number }` — `left = x*scale`, `width = width*scale`; `top` by `anchorY`: top → `y*scale`; bottom → `blockHeightPx - (designHeightPx - y)*scale`; center → `blockHeightPx/2 + (y - designHeightPx/2)*scale`. `designHeightPx` = 844 for `screen`, `px` for `fixed`, the auto design height for `auto`.
- [ ] **Step 1: Failing tests** at viewports 360×640, 390×844, 430×932: a bottom-anchored button at `y=780` stays within `[0, blockHeight]` on all three (Review Focus 1); top-anchored at `y=40` → `top = 40*scale`; center-anchored at `y=422` → `top ≈ blockHeight/2`; desktop 1440 → column 480, scale ≈ 1.2308; `auto` block with flow height 300 and a free element at `y=500,heightPx=100` → `600*scale`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** Commit `feat(invitation): free element layout math for blocks`.

### Task 6: BlocksRenderer and GenericTheme branch (web-invitation)

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx`, `BlockBackground.tsx`, `blocks.css`, `BlocksRenderer.test.ts`
- Modify: `apps/web-invitation/src/renderers/themes/generic.tsx`

**Interfaces:**
- Consumes: Task 4 types, Task 5 math, existing `InteractiveCanvasElementBox` (Task 7 adds the px variant).
- Produces: `BlocksRenderer(props: { blocks: NormalizedBlock[]; isOpened: boolean; onOpenCover(): void; renderElement(el: NormalizedCanvasElement): ReactNode; renderWidget(key: CanvasWidgetKey): ReactNode | null; resolveImageAsset(order: number): string | undefined; fallbackCoverImage?: string; themeBackground: string; isPreview: boolean; selectedLayerId: string | null; selectedBlockId: string | null; scrollToBlockId: string | null; onSelectBlock?(id: string): void; onSelectLayer?(id: string): void; onTransformElement?(blockId: string, elementId: string, patch: ElementTransformPatch): void })`.
  `type ElementTransformPatch = { x?: number; y?: number; width?: number; rotation?: number; anchorY?: AnchorY }` (px).
- In `generic.tsx`:
  - Extract the JSX of the existing sections/widgets into `renderWidget(key)` inside `GenericTheme` (eventDetails, countdown, gallery, map ← location section, rsvp ← `RsvpForm` column, guestQr ← `QRDisplay` column gated by existing `shouldRenderGuestQr`, gift ← `GiftSection` gated by its existing condition, wishes ← `WishesSection`). Legacy `renderSection` calls the same pieces, so legacy output is unchanged.
  - Extend `resolveBindingText` with `partnerOneName`, `partnerTwoName` (from `rawContent`), `eventTime` (`datetime-formatter.ts`, zone suffix), `locationName` = `ceremonies[0].venue`, `locationAddress` = `ceremonies[0].address ?? event.locationDetails`; empty value → `el.fallbackText ?? el.text ?? ''`.
  - Extend `renderCanvasNode` with `shape` (div with `fillColor`, radius by `shapeKind`), `gradientOverlay` (div with `linear-gradient(angle, from, to)`), `widget` (→ `renderWidget`), `photoFrame` with `imageAssetOrder` (slot `image` via `mediaBySlot`/template assets).
  - If `config.layoutMode === 'blocks'` return the existing page chrome (music, navbar, fonts) with `<BlocksRenderer …/>` in place of cover + sections; desktop: content in a centered column `max-width: 480px`, outside background `theme.backgroundColor`.
- `BlockBackground`: `color` → bg color; `gradient` → `linear-gradient(${angle}deg, from, to)`; `image` → `<img loading="lazy" style="object-fit: cover|contain">` (`repeat` → CSS background-repeat), first non-cover block eager; overlay → absolutely positioned div with `linear-gradient` per direction (`bottom` = `to top, color@opacity 0%, transparent reach%`; `edges` = radial; `even` = flat rgba). Missing image asset → falls back to `color` if set, else none (Review Focus 3).
- Flow layer: flex column, gaps from margins, `align` by `textAlign`; sticky elements `position: sticky; top: stickyTopPx`. Free layer: absolutely positioned boxes from `freeElementBox`, `rotate()`/flip transforms, `zIndex`, `opacity`. `hidden` blocks/elements not rendered (in preview, hidden blocks render at 40% opacity with label "Disembunyikan").
- Each block root: `<section data-block-id={id} id={`blk-${id}`}>`; `scrollToBlockId` scrolls into view; selected block gets outline class `gt-block--selected` (preview only).

- [ ] **Step 1: Failing tests** (`react-dom/server` `renderToStaticMarkup`, as other `*.test.ts` in this app do): blocks config with cover + greeting renders two `data-block-id` sections in order; a hidden block absent in public mode; `coupleTitle` text shows the event couple; a `partnerOneName` element with empty content shows its `fallbackText`; block with `imageAssetOrder: 5` but no asset renders no `<img>` and uses its color; legacy config markup unchanged vs. pre-change snapshot (capture before editing generic.tsx).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** PASS + `npm test` + `npx eslint src/renderers`.
- [ ] **Step 5:** Commit `feat(invitation): render block layout in GENERIC theme`.

### Task 7: Preview protocol + interactive px editing (web-invitation)

**Files:**
- Modify: `apps/web-invitation/src/preview/preview-protocol.ts`, `preview-protocol.test.ts`, `apps/web-invitation/src/app/preview/template/page.tsx`
- Create: `apps/web-invitation/src/renderers/blocks/InteractiveBlockElementBox.tsx`, `drag-math.ts`, `drag-math.test.ts`

**Interfaces:**
- Payload gains `selectedBlockId?: string | null`, `scrollToBlockId?: string | null`; asset slot union += `'image'` (order 0–23). Parser validates both ids with `parseOptionalId`.
- Preview → studio messages (same envelope/origin check as `PREVIEW_LAYER_SELECTED`): `PREVIEW_BLOCK_SELECTED { blockId }`, `PREVIEW_ELEMENT_TRANSFORM { blockId, elementId, patch: ElementTransformPatch }` (replaces `PREVIEW_LAYER_TRANSFORM` in blocks mode; legacy message still sent in legacy mode).
- `drag-math.ts`: `applyMove(start: {x;y}, deltaClient: {dx;dy}, scale): {x;y}` (divide by scale, round to 1 px); `applyResize(startWidth, dx, scale): number` (min 8, max 780); `applyRotate(center, pointer): number` (degrees, snap to 0/90/180/270 within 4°); `anchorAfterDrop(yPx, designHeightPx): AnchorY` (= `anchorFromDropY`).
- `InteractiveBlockElementBox`: like `InteractiveCanvasElementBox` but px-based with scale; 8 resize handles (corners keep aspect for photo/ornament; sides change width only), rotate handle, emits `onTransform` once on pointer-up; flow/sticky elements are select-only (no drag).
- [ ] **Step 1: Failing tests:** protocol keeps `selectedBlockId`/`scrollToBlockId`, rejects 200-char ids, accepts `image` asset order 23, rejects 24; `applyMove({x:10,y:10},{dx:24,dy:12},1.2) → {x:30,y:20}`; `applyResize(100, -200, 1) → 8`; `applyRotate` snaps 88° → 90.
- [ ] **Step 2:** FAIL. **Step 3:** implement; wire `page.tsx` to pass new props to `GenericTheme`/`BlocksRenderer` and post the two messages. **Step 4:** PASS + `npm test`.
- [ ] **Step 5:** Commit `feat(preview): block selection and px element transforms`.

### Task 8: Studio reducer with undo/redo and shortcuts (web-admin)

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/studio-reducer.ts`, `studio-reducer.test.ts`, `studio-shortcuts.ts`, `studio-shortcuts.test.ts`

**Interfaces:**
- `interface StudioState { snapshot: EditorSnapshot; past: EditorSnapshot[]; future: EditorSnapshot[]; selectedBlockId: string | null; selectedElementId: string | null; focus: 'cover' | 'page'; device: 'mobile' | 'desktop' }` (history cap 100).
- `type StudioAction = { type: 'load'; snapshot } | { type: 'rename'; name } | { type: 'selectBlock'; blockId } | { type: 'selectElement'; blockId; elementId } | { type: 'clearSelection' } | { type: 'addBlock'; kind; afterBlockId? } | { type: 'removeBlock'; blockId } | { type: 'moveBlock'; blockId; toIndex } | { type: 'updateBlock'; blockId; patch } | { type: 'addElement'; element; blockId? /* default selected or first non-cover */ } | { type: 'updateElement'; blockId; elementId; patch; mergeKey?: string } | { type: 'removeElement' } | { type: 'duplicateElement' } | { type: 'nudge'; dx; dy } | { type: 'setPositionMode'; mode } | { type: 'updateConfig'; recipe: (c: TemplateConfigV1) => TemplateConfigV1 } | { type: 'undo' } | { type: 'redo' } | { type: 'setFocus'; focus } | { type: 'setDevice'; device }`.
- `studioReducer(state, action): StudioState`; `createStudioState(snapshot): StudioState`. Every content-changing action pushes `past` and clears `future`; consecutive `updateElement` with the same `mergeKey` within one gesture replace the top entry (slider drags = one undo step). Selecting an element in the cover block sets `focus:'cover'`, else `'page'`. Removing a block that contains the selection clears it; undo restores content (selection stays cleared).
- `studio-shortcuts.ts`: `shortcutToAction(e: { key; ctrlKey; metaKey; shiftKey; targetIsInput: boolean }): StudioAction | null` — Delete/Backspace → `removeElement`; Ctrl/Cmd+D → `duplicateElement`; Ctrl/Cmd+Z → `undo`; Ctrl/Cmd+Shift+Z and Ctrl+Y → `redo`; arrows → `nudge` 1 px (Shift 10 px); Escape → `clearSelection`; returns null when `targetIsInput`.
- [ ] **Step 1: Failing tests:** add/remove/move/undo/redo round trip; Review Focus 4 (delete block with selected element → selection null; undo → block back; redo → gone again); 30 `updateElement` with same `mergeKey` → one undo step; `nudge` on a flow element is a no-op; shortcut table cases incl. `targetIsInput` → null.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** Commit `feat(studio): reducer, history and keyboard shortcuts`.

### Task 9: Full-screen studio shell, top bar, rail and stage (web-admin)

**Files:**
- Create in `apps/web-admin/src/app/templates/components/studio/`: `studio-shell.tsx`, `studio-top-bar.tsx`, `studio-rail.tsx`, `studio-stage.tsx`, `block-list-rail.tsx`, `use-preview-bridge.ts`, `use-fit-scale.ts`, `studio.css`
- Create: `apps/web-admin/src/app/templates/utils/studio-layout.ts`, `studio-layout.test.ts`
- Modify: `apps/web-admin/src/components/admin-root-shell.tsx`, `apps/web-admin/src/app/templates/create/page.tsx`, `apps/web-admin/src/app/templates/[slug]/edit/page.tsx`

**Interfaces:**
- `StudioShell(props: TemplateStudioProps)` — same props as today's `TemplateStudio`, so pages swap the import only. Holds `useReducer(studioReducer)`; save/publish/import/asset logic is moved from `template-studio.tsx` (handleSave incl. `deriveThemeCode`, asset upload loop, package import) into `use-studio-persistence.ts` (create it here) unchanged in behavior.
- `studio-layout.ts`: `fitScale(stage: {w;h}, device: 'mobile'|'desktop'): number` — mobile frame 390×844 + 24 px padding + 130 px reserved height (as in mockup), max 1; desktop frame 1280×800 scaled to width. `isStudioRoute(pathname: string): boolean` → `/templates/create` or `/templates/<slug>/edit`.
- `admin-root-shell.tsx`: render children without `AdminShell` when `isStudioRoute(pathname)`.
- Top bar exactly as mockup: Kembali (to `/templates`), editable name, save status (`'Tersimpan · baru saja'` / `'Ada perubahan'` / `'Menyimpan…'`), Urungkan/Ulangi, segment Sampul | Isi undangan (dispatch `setFocus`, preview `previewFocus`), HP | Desktop, putar ulang (replayNonce), Pratinjau (opens `/templates/<slug>/preview` in new tab; disabled in create mode with tooltip "Simpan dulu"), **Tayangkan** (existing publish flow; in create mode = save then publish), menu ⋯ (Simpan draft, Duplikat, Impor paket ZIP → `onSwitchToImport`, Kode template field moved here from Data tab).
- Rail: Persiapan (existing `studio-persiapan-panel.tsx`), Bagian, Tambah, Aset, Gaya (existing color/typography/preset controls), Data (existing sample-data form), Riwayat (existing `studio-riwayat-panel.tsx`, fed from `past`). Default tab **Tambah**. Bagian/Tambah/Aset panels come in Tasks 10–11; render a placeholder until then.
- Stage: iframe preview scaled with `fitScale` (`use-fit-scale.ts` uses `ResizeObserver`), `block-list-rail.tsx` beside the phone (click → `selectBlock` + `scrollToBlockId`), zoom pill (−, "Pas layar", +), `use-preview-bridge.ts` = handshake from Task 0 fix (wait `PREVIEW_READY`, nonce) + sends snapshot, focus, selection, scroll ids, assets; receives `PREVIEW_BLOCK_SELECTED`, `PREVIEW_ELEMENT_TRANSFORM` (→ `updateElement` with `mergeKey` = `drag-<id>`), `PREVIEW_LAYER_SELECTED`.
- Keyboard: `window` keydown → `shortcutToAction` → dispatch.
- On load: if config `!isBlocksConfig` → dispatch `load` with `legacyConfigToBlocks(config)` but keep `initialSnapshot` = original, so the status shows "Ada perubahan" and a banner "Template ini diubah ke format bagian bebas. Simpan untuk menerapkan." (Task 11 verifies).
- [ ] **Step 1: Failing tests:** `fitScale({w:900,h:680},'mobile') ≈ (680-130)/844`; never > 1; `isStudioRoute('/templates/create')`, `('/templates/abc/edit')` true, `('/templates')`, `('/templates/abc/preview')` false.
- [ ] **Step 2:** FAIL. **Step 3:** implement components; pages import `StudioShell`. Keep `template-studio.tsx` in the repo untouched until Task 12.
- [ ] **Step 4:** tests PASS; `npx eslint src/app/templates src/components`; browser at 1366×680 and 1600×900 (login with the local editor account in `tmp/local-test-accounts.txt`): no dashboard chrome, phone fully visible, Sampul/Isi switch works, undo/redo works.
- [ ] **Step 5:** Commit `feat(studio): full-screen studio shell and stage`.

### Task 10: Bagian & Tambah panels, floating toolbar (web-admin)

**Files:**
- Create in `components/studio/`: `panel-blocks.tsx`, `panel-add.tsx`, `selection-toolbar.tsx`
- Create: `apps/web-admin/src/app/templates/utils/element-presets.ts`, `element-presets.test.ts`
- Modify: `apps/web-invitation/src/preview/preview-protocol.ts`, `preview-protocol.test.ts` (three new messages below)

**Interfaces:**
- `element-presets.ts`: `createElementPreset(kind: 'text'|'title'|'photo'|'frame'|'shape'|'button'|'divider'|'gradient'|'ornament'|'date'|'countdown'|'map'|'guestQr'|'rsvp'|'gallery', theme: ThemeColors, at?: { yPx: number; blockHeightPx: number }): CanvasElement` — data presets: `date` → text bound `eventDate`; `countdown`/`map`/`guestQr`/`rsvp`/`gallery` → `widget` with that key, `positionMode:'flow'`; others `positionMode:'free'`, centered, `anchorY` from `at` (default `'top'`, `y` 120). `title` uses `heading` font 32 px; `text` body 16 px; colors from theme.
- `panel-blocks.tsx`: list of blocks (drag to reorder → `moveBlock`; eye → `updateBlock({hidden})`, disabled for eventDetails with title "Detail Acara tidak bisa disembunyikan"; trash, disabled for cover/eventDetails); "+ Bagian" menu with kinds (widget kinds already in use are disabled) → `addBlock` after selected block.
- `panel-add.tsx`: sections "Dasar" (Teks, Judul, Foto, Bingkai, Bentuk, Tombol, Garis, Gradasi, Hiasan) and "Isi undangan · tersambung ke data" (Tanggal, Hitung mundur, Peta lokasi, QR tamu, RSVP, Galeri); widget tiles disabled when `widgetsInUse` has the key, with title "Sudah dipakai di bagian <label>". Click → `addElement` into selected block (or first non-cover block when on Isi undangan, cover when on Sampul). Drag tile onto the stage → the stage asks the preview which block is under the drop point with a new message `STUDIO_HIT_TEST {clientX, clientY}` → preview replies `PREVIEW_HIT_RESULT {blockId, yPx}` (add both to the protocol + parser tests in this task).
- `selection-toolbar.tsx`: floats over the stage above the selected element (position from `PREVIEW_ELEMENT_RECT {elementId, rect}` that the preview posts on selection and after transforms — add to protocol): Font (text only), Warna, Rata, Ke depan/Ke belakang (`zIndex ±1`, clamp 1..30), Duplikat, Kunci, Hapus.
- [ ] **Step 1: Failing tests:** each preset kind returns a valid element (passes `validateBlocks` when added to an empty custom block); `date` has `bindingKey:'eventDate'`; widget presets are `flow`; `at:{yPx:800,blockHeightPx:844}` → `anchorY:'bottom'`; protocol parses `STUDIO_HIT_TEST`/`PREVIEW_HIT_RESULT`/`PREVIEW_ELEMENT_RECT` and rejects non-finite numbers.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS; browser: add text to Salam by click and by drag; reorder blocks; hide/show; toolbar actions work; widget tile disabled after use.
- [ ] **Step 5:** Commit `feat(studio): block list, add panel and selection toolbar`.

### Task 11: Inspectors (block Latar, element Atur), Aset panel and image upload (web-admin)

**Files:**
- Create in `components/studio/`: `block-inspector.tsx`, `panel-assets.tsx`, `use-image-assets.ts`
- Modify: `components/studio-element-inspector.tsx` (add Atur tab content), `utils/studio-blocks.ts` (+ `nextFreeImageOrder(assets): number | null`), `studio-blocks.test.ts`
- Modify: `apps/web-admin/src/app/api/templates/[templateId]/assets/route.ts` only if it whitelists slots (allow `image`)

**Interfaces:**
- Right panel: `selectedElementId` → element inspector (tabs Isi/Gaya/Gerak/Atur; Atur = posisi Bebas/Ikut alur/Nempel → `setPositionMode`, x/y/lebar px, rotasi, `anchorY` segment "Atas/Tengah/Bawah", margin atas/bawah for flow, jarak dari atas for Nempel, kunci); otherwise `block-inspector` for `selectedBlockId` (default cover): tabs **Isi** (nama bagian, sembunyikan), **Latar** (Polos/Warna/Gradasi/Foto; Foto → pilih dari aset `image` or "Unggah foto"; Posisi foto Penuhi/Pas/Ulang; Gradasi di atas foto: arah 7 options, warna, kepekatan 0–100%, jangkauan 10–100%), **Gerak** (existing section reveal, read-only note "Animasi lengkap di Tahap 3"), **Atur** (tinggi Ikut isi / 1 layar / Atur px 120–2400).
- Text bound elements show a note "Teks ini tersambung ke data …" and a "Teks cadangan" field (`fallbackText`).
- `use-image-assets.ts`: list `image` assets (from `initialData.assets` + local blobs); upload: validate type PNG/JPEG/WebP and ≤ 5 MB client-side (message "Foto maksimal 5 MB (PNG, JPG, WebP)"), order = `nextFreeImageOrder` (null → "Maksimal 24 foto"), create mode keeps blob locally and sends it via preview `assets` (slot `image`) and uploads on save with the existing asset loop; edit mode uploads immediately via `/api/templates/[templateId]/assets` (slot `image`).
- `panel-assets.tsx`: grid of `image` + `ornament` assets with "Unggah foto" button; click → if a block is selected and inspector on Latar, set as background; else add as `photoFrame`(image) / `ornament` element. (Drag & drop from computer is Tahap 2.)
- [ ] **Step 1: Failing tests:** `nextFreeImageOrder([0,1,3]) === 2`, full 0–23 → null; `setPositionMode` round trip free→flow→free keeps width; overlay values clamped by `updateBlock` helper `clampBackground(bg): BlockBackground` (add to studio-blocks; opacity 0..1, reach 10..100, angle 0..360).
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS; browser: give Salam a photo background with bottom overlay, change height to 1 layar, switch an element to Ikut alur and back, set fallback text.
- [ ] **Step 5:** Commit `feat(studio): block and element inspectors with photo backgrounds`.

### Task 12: Legacy conversion on save, cleanup and end-to-end verification

**Files:**
- Modify: `components/studio/studio-shell.tsx`, `utils/template-studio-model.ts` (`buildTemplatePayload` passes `layoutMode`/`blocks`; `validateEditorState` adds `validateBlocks` errors), `template-studio-model.test.ts`
- Delete: `apps/web-admin/src/app/templates/components/template-studio.tsx` and its now-unused imports only after confirming nothing imports it (`grep -rn "template-studio'" apps/web-admin/src`).

**Interfaces:**
- `buildTemplatePayload` includes `layoutMode` and `blocks` unchanged; `validateEditorState` returns `validateBlocks` messages (blocks save disabled while any exist, errors listed under the Tayangkan button).
- [ ] **Step 1: Failing tests:** payload of a converted preset contains `layoutMode:'blocks'` and its blocks; a config with 17 blocks yields `validateEditorState(...).valid === false` with `'Maksimal 16 bagian'`; Review Focus 5: loading a legacy template into `createStudioState` and *not* dispatching save leaves the original config object deep-equal to input.
- [ ] **Step 2:** FAIL. **Step 3:** implement; remove the old studio file.
- [ ] **Step 4: Verify everything:**
  - `apps/web-admin`: `npm run test`, `npx eslint src`; `apps/web-invitation`: `npm test`, `npx eslint src`; `apps/api-server`: `npx jest src/templates`.
  - Browser (servers from `C:\project antigravity\Irvite.id\.claude\launch.json`, flag on), screenshots of each:
    1. Create from empty → add custom block with photo background + overlay, free text and photo frame, one element in Ikut alur; save; reload; identical.
    2. Open the existing GENERIC template `f91d1c39-c862-4e3e-bbc6-331685954ec5` → banner shows → leave without saving → DB `templates.config` unchanged (`mysql` query) → open again, save → `layout_mode` blocks stored.
    3. Publish a version, create a local event with that template, open `/i/<code>` at 360×640, 390×844, 430×932 and desktop 1440×900: no element cut off or overlapping, bound names/date/venue real, RSVP and QR work.
    4. Restart api with `TEMPLATE_STUDIO_V2=false`: saving blocks is refused; the public page still renders the blocks template.
- [ ] **Step 5:** Commit `feat(studio): save block layouts and retire old studio`. Reset any browser viewport emulation.
