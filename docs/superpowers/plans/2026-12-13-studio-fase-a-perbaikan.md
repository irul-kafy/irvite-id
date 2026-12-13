# Studio Fase A: Perbaikan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every existing studio control actually work, in the studio and on the public page: photos fill their box with real shapes/borders/shadows, resize works in every direction, Gerak animations and text effects run, plus HEIC upload, a blank "Buat baru", and screenshot tests — without changing how any already-saved template looks.

**Architecture:** A new `renderRevision` (1 = today, 2 = fixed behaviour) on the template config gates every look-changing fix in the blocks renderer; the studio upgrades revision-1 configs to explicit revision-2 values on open (editor only, DB untouched until save) and always saves revision 2. Resize math moves into pure functions in `drag-math.ts`; photo rendering moves into a new `PhotoFrame` component used by both studio preview and public page. A dev-only fixture route plus Playwright gives visual and geometry checks.

**Tech Stack:** Next.js 16 / React 19 (`web-admin`, `web-invitation`), NestJS + class-validator (`api-server`), `tsx --test` + `node:test` (web apps), Jest (API), new: `@playwright/test` (root dev dependency), `heic2any` (web-admin dependency).

**Spec:** `docs/superpowers/specs/2026-12-13-studio-kelompok-1-design.md` (sections 6, 8 "Fase A", 9, 11, 12).

## Global Constraints

- Work on branch `feat/studio-p0-fixes`. Never stage `apps/api-server/src/templates/template-versions.service.spec.ts`; never touch `stash@{0}`; no `git stash`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- All UI copy in Indonesian. No secrets in code. No production DB; migrations local only (Fase A needs none).
- Config schema lives in three places that must stay in sync: API `apps/api-server/src/templates/dto/template-config.dto.ts` (+ `utils/config-validator.ts`; `forbidNonWhitelisted` is on, so every new field needs a DTO entry), studio `apps/web-admin/src/app/templates/utils/template-studio-model.ts`, renderer `apps/web-invitation/src/utils/config-normalizer.ts` + `src/preview/preview-types.ts`.
- **A saved config without `renderRevision` (revision 1) must render exactly as today.** Every look-changing behaviour in this plan applies only when `renderRevision === 2`.
- Frame reference 390×844; free element width max **600** for new edits (studio + drag); API/normalizer keep accepting up to 780 for old data.
- An element must keep at least **24 px** inside the frame horizontally and inside its block vertically after any move/resize/numeric edit.
- Photo source limit 25 MB; compressed result max 5 MB WebP (existing pipeline); 24 photos per template.
- Every visible task ends with a hands-on browser check (studio at http://localhost:3001 as the editor test account from `tmp/local-test-accounts.txt`, public page at http://localhost:3002/i/JaFjU2x29068mjGudUK7VA) at widths 360, 390, 430, with screenshots. Do not say "done" without it.
- Respect `prefers-reduced-motion: reduce` (no enter/loop animation).

## Review Focus

1. Revision-1 template opened in the studio and saved unchanged renders with the same photo geometry (box, border, radius) at 360/390/430 → Task 11 geometry test.
2. Photos with extreme ratios (4:1, 1:3, transparent PNG, 200 px) in every shape × cover/contain: no distortion, alpha kept → Task 11 fixture `photo-shapes` + Task 3 unit test on style mapping.
3. Resize on a rotated (45°, 90°) or flipped element keeps the opposite edge fixed on screen → Task 4 tests `applyResizeBox keeps the anchor on rotated boxes`.
4. Numeric input typed past limits (e.g. width 162320) clamps to 600 and keeps 24 px visible, never makes the element vanish → Task 4 `clampIntoFrame` tests + Task 9 inspector test.
5. Animations on a config whose elements carry old default values (`enterTrigger` missing → normalizer default `open/fadeIn`) do not suddenly animate revision-1 pages → Task 6 test `revision 1 renders no motion classes`.

---

### Task 1: `renderRevision` in all three schemas

**Files:**
- Modify: `apps/web-invitation/src/preview/preview-types.ts`, `apps/web-invitation/src/utils/config-normalizer.ts`
- Modify: `apps/api-server/src/templates/dto/template-config.dto.ts`
- Modify: `apps/web-admin/src/app/templates/utils/template-studio-model.ts`
- Test: `apps/web-invitation/src/utils/config-normalizer.test.ts` (add), `apps/api-server/src/templates/template-blocks.spec.ts` (add), `apps/web-admin/src/app/templates/utils/template-studio-model.test.ts` (add)

**Interfaces:**
- Produces: `TemplateConfig.renderRevision?: 1 | 2` (preview-types and studio `TemplateConfigV1`), `NormalizedTemplateConfig.renderRevision: 1 | 2` (normalizer, default 1), `CURRENT_RENDER_REVISION = 2` exported from `template-studio-model.ts`.

- [ ] **Step 1: Failing tests**
```ts
test('renderRevision defaults to 1 and keeps 2', () => {
  assert.strictEqual(normalizeConfig({ version: 1 }).renderRevision, 1);
  assert.strictEqual(normalizeConfig({ version: 1, renderRevision: 2 }).renderRevision, 2);
  assert.strictEqual(normalizeConfig({ version: 1, renderRevision: 7 }).renderRevision, 1);
});
```
API spec: a blocks config with `renderRevision: 2` passes validation; `renderRevision: 3` is rejected (400).
Studio: `buildTemplatePayload(...)` for a blocks config returns `config.renderRevision === 2`.
- [ ] **Step 2: Run, expect FAIL** — `npm test -w web-invitation`, `npm test -w web-admin`, `npx jest src/templates/template-blocks.spec.ts` (in `apps/api-server`).
- [ ] **Step 3: Implement.** DTO: `@IsOptional() @IsIn([1, 2]) renderRevision?: 1 | 2` on `TemplateConfigDto`. Normalizer: `oneOf`-style read, default 1 (`normalizeConfig` in `config-normalizer.ts`). Studio: `buildTemplatePayload` sets `renderRevision: CURRENT_RENDER_REVISION` only when `layoutMode === 'blocks'`.
- [ ] **Step 4: Run, expect PASS** (same commands).
- [ ] **Step 5: Commit** `feat(templates): add renderRevision to template config`.

### Task 2: Photo style fields in all three schemas

**Files:** same three schema files as Task 1 (+ tests).

**Interfaces:**
- Produces on `CanvasElement` / `NormalizedCanvasElement`:
  - `frameShape?: 'none' | 'arch' | 'circle' | 'square' | 'rounded'` (`square` stays accepted; renderer treats it as `none` in revision 2)
  - `cornerRadiusPx?: number` (0..200, default 16)
  - `borderWidthPx?: number` (0..40, default 0)
  - `borderColor?: string` (`#RRGGBB` or `#RRGGBBAA`)
  - `fit?: 'cover' | 'contain'` (default `cover`)
  - `shadow` gains `'soft'` (= `0 8px 32px -8px rgba(26,18,8,0.12)`)
  - `bgColor` also accepts `#RRGGBBAA`
- Produces: `isHexColorWithAlpha(v: string): boolean` in the normalizer (and the same regex `/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/` in DTO `@Matches` and studio `isValidHexColor` variant `isValidHexColorAlpha`).

- [ ] **Step 1: Failing tests** — normalizer keeps `{frameShape:'rounded', cornerRadiusPx: 24, borderWidthPx: 3, borderColor:'#C9A84C40', fit:'contain', shadow:'soft', bgColor:'#C9A84C14'}`; clamps `cornerRadiusPx: 999 → 200`, `borderWidthPx: -1 → 0`; drops `borderColor:'red'`. API accepts the same element and rejects `borderColor:'#12345'` and `fit:'fill'`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** in the three schemas.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(templates): photo style fields (shape, radius, border, fit)`.

### Task 3: `PhotoFrame` component, revision 2 rendering

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/PhotoFrame.tsx`, `apps/web-invitation/src/renderers/blocks/photo-frame-style.ts`
- Modify: `apps/web-invitation/src/renderers/themes/generic.tsx` (`renderCanvasNode` case `photoFrame`), `apps/web-invitation/src/renderers/blocks/blocks.css`
- Test: `apps/web-invitation/src/renderers/blocks/photo-frame-style.test.ts`

**Interfaces:**
- Produces: `photoFrameStyle(el: Pick<NormalizedCanvasElement,'frameShape'|'cornerRadiusPx'|'borderWidthPx'|'borderColor'|'shadow'|'bgColor'|'fit'|'width'|'heightPx'>): { box: React.CSSProperties; img: React.CSSProperties }` (pure) and `SHADOW_PRESETS: Record<NormalizedCanvasElement['shadow'], string>`.
- Produces: `<PhotoFrame src?: string; element; primaryColor: string />` — box is `width:100%; height:${heightPx ?? width}px; overflow:hidden; box-sizing:border-box`, no margin; no image → `bgColor` (or transparent) with the existing droplet SVG at opacity 0.18 in `primaryColor`, centred.

- [ ] **Step 1: Failing tests**
```ts
test('arch radius is half the width on the top corners', () => {
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'arch', width: 150, heightPx: 200 }).box.borderRadius, '75px 75px 0 0');
});
test('circle, rounded, none/square', () => {
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'circle' }).box.borderRadius, '50%');
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'rounded', cornerRadiusPx: 24 }).box.borderRadius, '24px');
  assert.strictEqual(photoFrameStyle({ ...base, frameShape: 'square' }).box.borderRadius, undefined);
});
test('no border, shadow or background unless set', () => {
  const s = photoFrameStyle(base).box;
  assert.strictEqual(s.border, undefined); assert.strictEqual(s.boxShadow, undefined); assert.strictEqual(s.background, undefined);
});
test('border, soft shadow, contain', () => {
  const s = photoFrameStyle({ ...base, borderWidthPx: 3, borderColor: '#C9A84C40', shadow: 'soft', fit: 'contain' });
  assert.strictEqual(s.box.border, '3px solid #C9A84C40');
  assert.strictEqual(s.box.boxShadow, SHADOW_PRESETS.soft);
  assert.strictEqual(s.img.objectFit, 'contain');
});
test('height falls back to width', () => {
  assert.strictEqual(photoFrameStyle({ ...base, width: 240, heightPx: undefined }).box.height, '240px');
});
```
- [ ] **Step 2: Run, expect FAIL** — `npm test -w web-invitation`.
- [ ] **Step 3: Implement**; in `generic.tsx` use `<PhotoFrame>` when `config.renderRevision === 2`, keep `HeroArch` otherwise. `img`: `width:100%; height:100%; display:block; object-fit` from style.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Browser check** (revision-2 fixture from Task 11 once it exists, else a studio template saved after Task 8): shapes and sizes follow the element box; no stray border/background.
- [ ] **Step 6: Commit** `feat(invitation): PhotoFrame fills its box in render revision 2`.

### Task 4: Resize and clamp math

**Files:**
- Modify: `apps/web-invitation/src/renderers/blocks/drag-math.ts`
- Test: `apps/web-invitation/src/renderers/blocks/drag-math.test.ts`

**Interfaces:**
- Produces:
  - `MAX_ELEMENT_WIDTH_PX = 600`, `MIN_VISIBLE_PX = 24`
  - `type HandleId = 'nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w'`
  - `type ResizeMode = 'box' | 'text' | 'widthOnly'`; `resizeModeOf(kind: CanvasElementKind): ResizeMode` — `text`,`button` → `text`; `divider`,`widget` → `widthOnly`; `photoFrame`,`shape`,`ornament`,`gradientOverlay` → `box`
  - `handlesFor(mode: ResizeMode): HandleId[]` — box: all 8; text: `nw,ne,e,se,sw,w`; widthOnly: `e,w`
  - `type Rect = { x: number; y: number; width: number; height: number; rotation: number }` (x,y = unrotated top-left, design px)
  - `applyResizeBox(base: Rect, handle: HandleId, deltaClient: {dx:number;dy:number}, scale: number, opts: { keepRatio: boolean; minW?: number; minH?: number; maxW?: number; maxH?: number }): Rect`
  - `textScaleFactor(base: Rect, next: Rect): number` (= next.width / base.width)
  - `clampIntoFrame(r: Pick<Rect,'x'|'y'|'width'|'height'>, frameW: number, blockH: number): { x: number; y: number }`
- Keep `applyMove`, `applyRotate`, `anchorAfterDrop`; `applyResize` may stay for callers but its max becomes 600.

Algorithm for `applyResizeBox` (not determined by the tests alone): rotate the client delta into the element's local axes (angle = −rotation), divide by `scale`; edge handles change one dimension, corner handles change both (with `keepRatio` the larger relative change wins and the other follows `base.width/base.height`); clamp to min 8 / max (`maxW` 600, `maxH` 2400); then keep the opposite edge/corner fixed in **world** space: take that anchor point in local coordinates of `base`, map it to world (rotate around base centre), and place the new centre at `anchorWorld + R(rotation)·(newCentreLocal − newAnchorLocal)`; return `x = cx − w/2`, `y = cy − h/2`, rounded to 1 px.

- [ ] **Step 1: Failing tests**
```ts
test('east handle grows width only, left edge fixed', () => {
  assert.deepStrictEqual(applyResizeBox({ x: 10, y: 20, width: 100, height: 50, rotation: 0 }, 'e', { dx: 30, dy: 99 }, 1, { keepRatio: false }),
    { x: 10, y: 20, width: 130, height: 50, rotation: 0 });
});
test('north handle changes height and keeps the bottom edge', () => {
  assert.deepStrictEqual(applyResizeBox({ x: 0, y: 100, width: 80, height: 60, rotation: 0 }, 'n', { dx: 0, dy: -20 }, 1, { keepRatio: false }),
    { x: 0, y: 80, width: 80, height: 80, rotation: 0 });
});
test('corner keeps ratio unless free', () => {
  const r = applyResizeBox({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, 'se', { dx: 100, dy: 0 }, 1, { keepRatio: true });
  assert.deepStrictEqual([r.width, r.height], [300, 150]);
  const f = applyResizeBox({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, 'se', { dx: 100, dy: 0 }, 1, { keepRatio: false });
  assert.deepStrictEqual([f.width, f.height], [300, 100]);
});
test('scale divides client deltas', () => {
  assert.strictEqual(applyResizeBox({ x: 0, y: 0, width: 100, height: 100, rotation: 0 }, 'e', { dx: 50, dy: 0 }, 0.5, { keepRatio: false }).width, 200);
});
test('clamps width to 600 and min 8', () => {
  assert.strictEqual(applyResizeBox({ x: 0, y: 0, width: 100, height: 10, rotation: 0 }, 'e', { dx: 5000, dy: 0 }, 1, { keepRatio: false }).width, 600);
  assert.strictEqual(applyResizeBox({ x: 0, y: 0, width: 100, height: 10, rotation: 0 }, 'w', { dx: 5000, dy: 0 }, 1, { keepRatio: false }).width, 8);
});
test('applyResizeBox keeps the anchor on rotated boxes', () => {
  // 90° box: dragging 'e' (local +x = world +y) by world dy=40 grows width by 40; the 'w' edge midpoint stays put.
  const base = { x: 0, y: 0, width: 100, height: 40, rotation: 90 };
  const next = applyResizeBox(base, 'e', { dx: 0, dy: 40 }, 1, { keepRatio: false });
  assert.strictEqual(next.width, 140);
  assert.deepStrictEqual(worldPoint(next, 'w'), worldPoint(base, 'w')); // helper in the test: rotate local edge midpoint around centre
});
test('clampIntoFrame keeps 24 px visible', () => {
  assert.deepStrictEqual(clampIntoFrame({ x: 500, y: -900, width: 100, height: 50 }, 390, 844), { x: 366, y: -26 });
  assert.deepStrictEqual(clampIntoFrame({ x: -300, y: 900, width: 100, height: 50 }, 390, 844), { x: -76, y: 820 });
});
test('resizeModeOf and handlesFor', () => {
  assert.strictEqual(resizeModeOf('text'), 'text');
  assert.deepStrictEqual(handlesFor('text'), ['nw', 'ne', 'e', 'se', 'sw', 'w']);
  assert.deepStrictEqual(handlesFor('widthOnly'), ['e', 'w']);
});
```
Update the existing `applyResize clamps to 8..780` test to 600.
- [ ] **Step 2: Run, expect FAIL** — `npm test -w web-invitation`.
- [ ] **Step 3: Implement** the functions above.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(invitation): resize in every direction with fixed anchor and clamp`.

### Task 5: Interactive box uses the new resize; patch carries height and font size

**Files:**
- Modify: `apps/web-invitation/src/renderers/blocks/InteractiveBlockElementBox.tsx`, `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx` (`ElementTransformPatch`), `apps/web-invitation/src/renderers/blocks/blocks.css`
- Modify: `apps/web-admin/src/app/templates/components/studio/use-preview-bridge.ts` (`ElementTransformPatch`, `sanitizeTransformPatch`)
- Test: `apps/web-admin/src/app/templates/components/studio/use-preview-bridge.test.ts`, `apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts`

**Interfaces:**
- Consumes: Task 4 functions.
- Produces: `ElementTransformPatch = { x?; y?; width?; heightPx?; fontSizePx?; rotation?; anchorY? }` on both sides; `sanitizeTransformPatch` keeps finite `heightPx` (clamped 0..2400) and `fontSizePx` (clamped 10..72).

Behaviour: base height = `element.heightPx ?? measured box height / scale`; handles from `handlesFor(resizeModeOf(kind))`; Shift held → `keepRatio` inverted for corners (box mode default keepRatio true; text corners always proportional); text corner drag shows live scaling via CSS `zoom` on the content and commits `fontSizePx = round(base.fontSizePx * textScaleFactor)` clamped 10..72 (if clamped, width follows the clamped factor); every move/resize result passes `clampIntoFrame(…, 390, designHeightOf(block))` (existing helper in `InteractiveBlockElementBox.tsx`); patch includes `heightPx` only for `box` mode and only when changed. Revision 1 keeps the same interactive behaviour (studio always edits revision 2 after Task 8).

- [ ] **Step 1: Failing tests** — `sanitizeTransformPatch({ heightPx: 120, fontSizePx: 200, width: 'x' })` → `{ heightPx: 120, fontSizePx: 72 }`; BlocksRenderer test: in preview a selected `text` element renders 6 handle nodes, a `photoFrame` renders 8, a `widget` 2 (query `.gt-blk-handle--*` in the server-rendered markup the existing tests use).
- [ ] **Step 2: Run, expect FAIL** (`npm test -w web-admin`, `npm test -w web-invitation`).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Browser check:** in the studio, drag each of the 8 handles of a photo (and with Shift), the 6 of a text, rotate a photo 45° and resize; undo once per gesture; drag an element far off-frame → it stops with 24 px visible.
- [ ] **Step 6: Commit** `feat(studio): resize handles change height and text size`.

### Task 6: Enter animations, loop animations and text effects (revision 2)

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/ElementMotion.tsx`, `apps/web-invitation/src/renderers/blocks/motion.ts`
- Modify: `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx` (wrap element content), `apps/web-invitation/src/renderers/blocks/blocks.css`, `apps/web-invitation/src/renderers/themes/generic.tsx` (text node gets `data-text-effect` in revision 2; pass `renderRevision` to `BlocksRenderer` as prop `renderRevision: 1 | 2`)
- Test: `apps/web-invitation/src/renderers/blocks/motion.test.ts`, `BlocksRenderer.test.ts`

**Interfaces:**
- Produces: `motionClasses(el: NormalizedBlockElement, revision: 1 | 2): { enter: string | null; loop: string | null; style: React.CSSProperties }` — revision 1 → `{ enter: null, loop: null, style: {} }`; revision 2: enter class `gt-enter gt-enter--<effect>` when `enterTrigger !== 'off' && enterEffect !== 'none'`, `animationDelay: ${enterDelaySec}s`; loop class `gt-anim-layer--<animation>` with `animationDuration: ${durationSec}s` when `animation !== 'none'`.
- Produces: `<ElementMotion el revision isOpened isCoverBlock>` — structure `box (position, rotation) > div.enter > div.loop > content` so motion transforms never fight rotation. Trigger `open`: plays when the cover element mounts (cover block) or when `isOpened` becomes true (other blocks); `scroll`: `IntersectionObserver` threshold 0.15, plays once. Elements wait in the pre-animation state (`opacity:0`) only while their trigger is pending.

CSS (blocks.css): keyframes for `fadeIn, fadeInUp, fadeInDown, fadeInLeft, fadeInRight, zoomIn, rollIn, backInUp` (0.8 s ease-out, distance 24 px); reuse existing `gtLayer*` keyframes for loops; text effects on `[data-text-effect]` inside blocks: `shadow`, `lift`, `neon` (copy current values from `generic-theme.css`), `hollow` (transparent fill, 1.5 px stroke in the text colour via `-webkit-text-stroke`), `outline` (text colour fill + 1.5 px stroke `rgba(0,0,0,.55)`), `echo` (two offset shadows at 35%/15% of the text colour), `bg` (background `bgColor`, padding .1em .35em, `box-decoration-break: clone`). `@media (prefers-reduced-motion: reduce)` disables `.gt-enter` and `.gt-anim-layer--*` (elements fully visible).

- [ ] **Step 1: Failing tests**
```ts
test('revision 1 renders no motion classes', () => {
  assert.deepStrictEqual(motionClasses({ ...el, enterTrigger: 'open', enterEffect: 'fadeIn', animation: 'float-slow' }, 1), { enter: null, loop: null, style: {} });
});
test('revision 2 maps enter and loop', () => {
  const m = motionClasses({ ...el, enterTrigger: 'scroll', enterEffect: 'zoomIn', enterDelaySec: 0.4, animation: 'pulse-glow', durationSec: 8 }, 2);
  assert.strictEqual(m.enter, 'gt-enter gt-enter--zoomIn');
  assert.strictEqual(m.loop, 'gt-anim-layer--pulse-glow');
  assert.strictEqual(m.style.animationDelay, '0.4s');
});
test('off trigger or none effect → no enter class', () => {
  assert.strictEqual(motionClasses({ ...el, enterTrigger: 'off', enterEffect: 'fadeIn' }, 2).enter, null);
});
```
BlocksRenderer test: revision 2 text element with `textEffect: 'neon'` renders `data-text-effect="neon"`; revision 1 renders none.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Browser check:** every enter effect and loop animation in the studio (Putar ulang animasi) and on the public page (after "Buka Undangan" and on scroll); each text effect; OS reduced-motion on → no motion.
- [ ] **Step 6: Commit** `feat(invitation): run Gerak animations and text effects in blocks`.

### Task 7: Button actions `scroll-rsvp` / `scroll-map`

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/button-actions.ts`
- Modify: `apps/web-invitation/src/renderers/themes/generic.tsx` (button `onClick`)
- Test: `apps/web-invitation/src/renderers/blocks/button-actions.test.ts`

**Interfaces:**
- Produces: `findScrollTargetBlockId(blocks: NormalizedBlock[], action: 'scroll-rsvp' | 'scroll-map'): string | null` — first visible block of kind `rsvp` (resp. `location`), else first visible block containing a widget `rsvp`/`rsvpQr` (resp. `map`).
- On click: `document.getElementById('blk-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })`; no-op when null. Applies to both revisions (behaviour, not look).

- [ ] **Step 1: Failing tests** — kind match wins; widget fallback; hidden blocks skipped; none → `null`.
- [ ] **Step 2: Run, expect FAIL.** - [ ] **Step 3: Implement.** - [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Browser check** on the public page. - [ ] **Step 6: Commit** `fix(invitation): button scroll actions in blocks layout`.

### Task 8: Studio upgrades revision 1 → 2 on open

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/render-revision.ts`
- Modify: `apps/web-admin/src/app/templates/utils/studio-initial.ts`, `apps/web-admin/src/app/templates/utils/element-presets.ts`
- Test: `apps/web-admin/src/app/templates/utils/render-revision.test.ts`, `studio-initial.test.ts`, `element-presets.test.ts`

**Interfaces:**
- Produces: `LEGACY_ARCH = { width: 150, height: 200, borderWidthPx: 3, borderColor: '#C9A84C40', shadow: 'soft', bgColor: '#C9A84C14', flowMarginBottomPx: 32 }` and `upgradeToRevision2(config: TemplateConfigV1, source: 'blocks' | 'legacy'): TemplateConfigV1`. Must import only relative modules (Task 11's Playwright test imports it directly).
- Rules (blocks configs whose `renderRevision !== 2`; others returned unchanged):
  - every `photoFrame`: `frameShape: 'arch'`, `width: 150`, `heightPx: 200`, `borderWidthPx`, `borderColor`, `shadow`, `bgColor` from `LEGACY_ARCH`, `fit: 'cover'`; free elements: `x += (oldWidth − 150) / 2` (rounded); flow elements: `marginBottomPx += 32`. The legacy look on mobile (≤480 px viewport) is 150×200; desktop's larger legacy arch is not preserved (accepted).
  - `source === 'blocks'`: every element gets `enterTrigger: 'off'`, `animation: 'none'`, `textEffect: 'none'` (revision-1 blocks never showed them). `source === 'legacy'`: keep the element's values, fill missing `enterTrigger` with `'off'`.
  - set `renderRevision: 2`.
- `buildStudioInitial` applies `upgradeToRevision2` to the editing snapshot (`source: 'legacy'` when it just converted a legacy config, else `'blocks'`); `original` stays the stored config.
- `createElementPreset` sets `enterTrigger: 'off'`, `animation: 'none'` explicitly; `photo` preset gets `frameShape: 'none'`, `fit: 'cover'`, `heightPx` 300 (existing); `frame` preset keeps `arch`.

- [ ] **Step 1: Failing tests** — free photo 240 wide at x 75 → width 150, x 120, heightPx 200, border/shadow/bg as `LEGACY_ARCH`; flow photo marginBottom 10 → 42; blocks source turns off `enterTrigger: 'open'` + `textEffect: 'neon'`; legacy source keeps `animation: 'float-slow'`; revision-2 config returned by reference (`assert.strictEqual(out, cfg)`); `buildStudioInitial('edit', …, rev1Blocks)` → `editing.config.renderRevision === 2` and `original.config` unchanged (deep equal to stored); new presets carry `enterTrigger: 'off'`.
- [ ] **Step 2: Run, expect FAIL** — `npm test -w web-admin`.
- [ ] **Step 3: Implement.** - [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(studio): upgrade templates to render revision 2 on open`.

### Task 9: Inspector — photo controls, kind icons, number fields, clamping

**Files:**
- Modify: `apps/web-admin/src/app/templates/components/studio-element-inspector.tsx` (`BlocksElementInspector` header icon; photo Gaya section in blocks mode), `apps/web-admin/src/app/templates/components/studio/inspector-controls.tsx`, `apps/web-admin/src/app/templates/components/studio/studio.css`
- Create: `apps/web-admin/src/app/templates/utils/element-geometry.ts` (studio-side clamp, mirrors Task 4 numbers)
- Test: `apps/web-admin/src/app/templates/utils/element-geometry.test.ts`

**Interfaces:**
- Produces: `ELEMENT_KIND_ICON_PATHS: Record<CanvasElementKind, string>` (SVG path data; text keeps the current "T"; photoFrame = picture; shape = circle+square; button = pill; divider = line; ornament = sparkle; widget = grid; gradientOverlay = half-filled square) used in the header.
- Produces: `clampElementPatch(el: CanvasElement, patch: Partial<CanvasElement>, blockDesignHeight: number): Partial<CanvasElement>` — width 8..600, heightPx 0..2400, then x/y via the same 24-px rule as `clampIntoFrame` (390 frame).
- Photo Gaya (blocks mode only, replaces the old 4 chips there): **Bentuk** chips `Asli`/`Sudut membulat`/`Bulat`/`Lengkung` → `none`/`rounded`/`circle`/`arch`; **Sudut** range 0–200 (only for `rounded`); **Isi foto** chips `Penuh`/`Utuh` → `cover`/`contain`; **Garis tepi** number 0–20 + colour; **Bayangan** chips `Tidak ada`/`Lembut`/`Jatuh`/`Melayang`/`Bersinar`/`Garis`/`Tegas` → `none`/`soft`/`drop`/`float`/`glow`/`outline`/`hard`. Legacy-layout inspector unchanged.
- Number fields (`.sx-num`): the input shows 4 digits plus unit at the inspector width (min input width `5ch`, label `flex-shrink:0`).
- X/Y/Lebar/Tinggi edits go through `clampElementPatch`.

- [ ] **Step 1: Failing tests** — `clampElementPatch(el, { width: 162320 }, 844)` → `{ width: 600, x: <24-px rule result> }`; `{ x: -5000 }` → x = 24 − width; `{ heightPx: -3 }` → 0.
- [ ] **Step 2: Run, expect FAIL.** - [ ] **Step 3: Implement.** - [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Browser check:** header icon per kind; every photo control changes the stage and the public page; typing 320 shows "320"; typing 162320 ends at 600 with the element still visible.
- [ ] **Step 6: Commit** `feat(studio): photo style controls, kind icons, clamped geometry`.

### Task 10: Toolbar never covers the element; HEIC upload; blank "Buat baru"

**Files:**
- Modify: `apps/web-admin/src/app/templates/utils/stage-geometry.ts` (`toolbarPlacement`), `apps/web-admin/src/app/templates/components/studio/use-image-assets.ts`, `apps/web-admin/src/app/templates/components/studio/panel-assets.tsx`, `apps/web-admin/src/app/templates/utils/studio-initial.ts`, `apps/web-admin/package.json`
- Create: `apps/web-admin/src/app/templates/utils/heic.ts`
- Test: `stage-geometry.test.ts`, `apps/web-admin/src/app/templates/utils/heic.test.ts`, `studio-initial.test.ts`, `use-image-assets.test.ts`

**Interfaces:**
- `toolbarPlacement`: when neither above nor below fits, return `{ left, top: o.offsetY + o.gap, below: false, pinned: true }` — callers render it at the frame top. Test: for rects near the top, near the bottom and normal, the returned toolbar rectangle (`top..top+toolbarH`) does not intersect the element rectangle unless `pinned`.
- `isHeicFile(file: { name: string; type: string }): boolean` — type `image/heic|image/heif`, or empty/`application/octet-stream` type with `.heic/.heif` extension (case-insensitive).
- `convertHeicToJpeg(file: Blob, convert?: (b: Blob) => Promise<Blob>): Promise<Blob>` — default `convert` lazily `import('heic2any')` with `{ toType: 'image/jpeg', quality: 0.9 }`; result goes through the existing `compressImageForUpload`.
- `uploadImage` messages: unsupported type → `Format foto tidak didukung. Gunakan JPG, PNG, WebP, atau HEIC.`; HEIC conversion failed → `Foto HEIC gagal diproses. Ubah ke JPG lalu unggah lagi.`; over 25 MB → `Foto maksimal 25 MB.` File input `accept` adds `.heic,.heif,image/heic,image/heif`.
- `createBlankStudioConfig(): TemplateConfigV1` in `studio-initial.ts` — theme/typography/sampleData copied from `FIXED_CATALOG_TEMPLATES[0].config`; `layoutMode: 'blocks'`, `renderRevision: 2`, blocks `[createBlock('cover'), createBlock('custom')]` (both with `elements: []`; kind `custom`, default label "Bagian Baru"). Relies on Task 10b. `buildStudioInitial('create')` uses it.
- Dependency: `heic2any` added to `apps/web-admin` dependencies (`npm install heic2any -w web-admin`).

- [ ] **Step 1: Failing tests** for the four interfaces (inject a fake `convert`; HEIC detection table; message selection via the existing upload test harness; blank config has 2 blocks, empty cover, revision 2, passes studio `validateBlocks` with no errors).
- [ ] **Step 2: Run, expect FAIL.** - [ ] **Step 3: Implement + install dependency.** - [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Browser check:** upload a real `.heic` file (from an iPhone sample in `tmp/`, ask the user for one if none exists) → photo appears; upload a `.gif` → the unsupported message; "Buat baru" shows an empty cover + Detail Acara and saves as a draft.
- [ ] **Step 6: Commit** `feat(studio): HEIC upload, blank new template, toolbar placement`.

### Task 10b: Validator — Detail Acara and open button no longer required

Must land before Task 10's blank config (do it first in execution order).

**Files:**
- Modify: `apps/api-server/src/templates/utils/config-validator.ts` (`validateBlocks`), `apps/web-admin/src/app/templates/utils/studio-blocks.ts` (`validateBlocks`), `apps/web-admin/src/app/templates/components/studio-persiapan-panel.tsx`
- Test: `apps/api-server/src/templates/utils/config-validator.spec.ts`, `apps/web-admin/src/app/templates/utils/studio-blocks.test.ts`, new `apps/web-admin/src/app/templates/utils/persiapan-checks.test.ts`

**Interfaces:**
- Both validators keep "exactly one cover, first"; the eventDetails rule is deleted (API message `The eventDetails block must be present and visible`, studio message `Bagian Detail Acara wajib ada…`). The legacy-sections `eventDetails` rule (config-validator lines ~141–153) stays: it only applies to `layoutMode: 'legacy'`.
- The studio still refuses to delete the Detail Acara block (`studio-blocks.ts:161`) until Fase E adds the warning dialog.
- Produces: `hasOpenCoverButton(config: TemplateConfigV1): boolean` in `apps/web-admin/src/app/templates/utils/persiapan-checks.ts` — true when the cover block has a visible `button` element with `buttonAction: 'open-cover'`. The Persiapan panel shows a warning row (not blocking save/publish): title `Tombol Buka Undangan`, subtitle when missing `Belum ada tombol untuk membuka undangan. Tamu tidak bisa masuk dari sampul.`, jumps to tab `tambah`.

- [ ] **Step 1: Failing tests** — API: config `[cover, custom]` passes; `[custom, cover]` still fails; studio `validateBlocks` same two cases; `hasOpenCoverButton` true/false/hidden-button cases.
- [ ] **Step 2: Run, expect FAIL.** - [ ] **Step 3: Implement.** - [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Renderer check:** the public renderer must not assume an eventDetails block — render `[cover, custom]` via the Task 11 fixture `cover-blank` (or, before Task 11 exists, the studio preview) with no console errors.
- [ ] **Step 6: Commit** `feat(templates): Detail Acara and open button no longer required`.

### Task 11: Dev fixture route + Playwright visual and geometry tests

**Files:**
- Create: `apps/web-invitation/src/app/dev/render/page.tsx` (client page), `apps/web-invitation/src/dev-fixtures/fixtures.ts`
- Create: `playwright.config.ts` (repo root), `e2e/visual/studio-render.spec.ts`, `e2e/visual/__snapshots__/` (baselines, committed)
- Modify: root `package.json` (devDependency `@playwright/test`, script `"test:visual": "playwright test"`), `.gitignore` (`test-results/`, `playwright-report/`)

**Interfaces:**
- `/dev/render`: returns `notFound()` when `process.env.NODE_ENV === 'production'`. Reads `window.__IRVITE_FIXTURE__ = { config, assets?: Record<number, string /* data URL */>, opened?: boolean, interactive?: boolean }` (set by Playwright `addInitScript`) or `?name=<fixture>` from `fixtures.ts`; renders `GenericTheme` with a fixed sample event/guest (no API), `isPreview` = `interactive`. Exposes `window.__IRVITE_LAST_TRANSFORM__` (last `onTransformElement` patch) when interactive. Animations disabled via `reducedMotion: 'reduce'` in Playwright.
- Fixtures: `photo-rev1` (free + flow photoFrame, transparent PNG and photo assets), `photo-shapes` (rev 2: 4 shapes × cover/contain, border, soft shadow, ratios 4:1, 1:3, 200 px), `text-effects` (rev 2: all 8 effects), `cover-blank` (Task 10 blank config).
- Playwright: projects at 360×640, 390×844, 430×932 (Chromium only); `webServer: { command: 'npm run dev -w web-invitation', port: 3002, reuseExistingServer: true }`.

Tests:
1. `toHaveScreenshot` for each fixture × viewport (`maxDiffPixelRatio: 0.002`).
2. **Upgrade geometry (Review Focus 1):** render `photo-rev1`, read every `[data-element-id]` photo's `getBoundingClientRect()`, computed `border-width`, `border-radius`, `box-shadow`; render `upgradeToRevision2(photo-rev1.config, 'blocks')` (imported from `apps/web-admin/src/app/templates/utils/render-revision.ts`); assert rects equal within 1 px and border width/colour/radius equal.
3. **Resize (Review Focus 3):** interactive fixture with a 45°-rotated photo; drag its `e` handle by 40 px; assert `__IRVITE_LAST_TRANSFORM__.width` grew ~40/scale and the `w` edge midpoint stayed within 1 px.
4. Production guard: a unit test (`node:test`) that the page module calls `notFound` when `NODE_ENV=production`.

- [ ] **Step 1:** Ask the user to confirm the download before installing: `npm install -D @playwright/test` (root) and `npx playwright install chromium` (~170 MB Chromium from Playwright's official CDN).
- [ ] **Step 2: Write the fixture route + fixtures, then the spec (tests 1–4).**
- [ ] **Step 3: Run** `npm run test:visual -- --update-snapshots` once to create baselines, open each PNG and confirm by eye it shows the intended look (attach to the report), then `npm run test:visual` → all PASS.
- [ ] **Step 4: Commit** `test: Playwright visual and geometry checks for studio rendering`.

### Task 12: Full verification

- [ ] **Step 1:** `npm test -w web-admin`, `npm test -w web-invitation`, `npx jest` (api-server), `npm run test:visual` — all green; record counts.
- [ ] **Step 2:** Hands-on in the browser (servers from `C:\project antigravity\Irvite.id\.claude\launch.json`: `api`, `admin`, `invitation`):
  - open the existing revision-1 template "Template Baru" (5a702251…), save the draft unchanged, compare the public page before/after at 360/390/430;
  - in a new template: upload a photo (JPG, PNG with transparency, HEIC), place it, try every handle, Shift, rotation, every shape/fit/border/shadow, every Gerak option, every text effect, buttons with scroll actions;
  - check studio and public page side by side for each.
- [ ] **Step 3:** Send the user screenshots of: photo shapes (studio + public), resize before/after, an animation mid-play, the blank "Buat baru", and the revision-1 before/after pair.
