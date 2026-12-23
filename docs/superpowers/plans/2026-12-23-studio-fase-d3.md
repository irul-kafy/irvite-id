# Studio Fase D3 (Menu navigasi dan musik) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Authors of revision 2 templates can place their own music button and a fixed section menu, bind music to any click action, and opt in to music starting on "Buka Undangan".

**Architecture:** `MusicFab`'s audio logic moves into one hook, `useBackgroundMusic`, shared by the built-in button, the `musicToggle` element and the `music` action. `navMenu` and docked `musicToggle` elements stay in `block.elements` as data but are drawn in one fixed layer beside `<main>`, because block boxes use `zoom`, `transform` and `overflow: clip`. Each new field is validated in four places: API DTO, API validator, web-admin model/rules, web-invitation normalizer.

**Tech Stack:** NestJS + class-validator + Jest (api-server); Next 16 + React + TypeScript strict + `tsx --test` (web-admin, web-invitation). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-studio-fase-d3-design.md`

## Global Constraints

- Revision 2 with `layoutMode: 'blocks'` only. Revision 1 and legacy: the API rejects the new kinds, action and `music` key; the normalizer ignores them.
- Templates without `musicToggle`, `navMenu`, a `music` action or `autoplayOnOpen` produce byte-identical HTML. Never refresh an existing fixture; `UPDATE_FIXTURES=1` may only add `blocks-d3-nav-music-rev2-public.html`.
- `musicToggle`: `musicDock` `inline|topLeft|topRight|bottomLeft|bottomRight` (default `inline`); `musicShape` `circle|square|none`; `musicIconColor` `#RRGGBB`; `musicBgColor` `#RRGGBB` or `#RRGGBBAA`; element `width` 24 to 96; at most 3 per template.
- `navMenu`: `navItems` at most 8 of `{ blockId: ^[a-zA-Z0-9_-]{1,64}$, label: 1 to 24 chars, icon?: home|heart|calendar|pin|photo|message|gift|music|users|info }`; `navDock` `top|bottom`; `navLayout` `row|column`; `navTextColor`, `navActiveColor` `#RRGGBB`; `navBgColor` `#RRGGBB` or `#RRGGBBAA`; `navFontFamily` from the existing list; `navFontSize` 10 to 18; at most 1 per template.
- Neither kind accepts `interaction` or may sit in a `popup` block; `navMenu` may not sit in the cover.
- `music` action: `musicMode` `play|pause|toggle`. Template: `music?: { autoplayOnOpen?: boolean }`, default off.
- Font list unchanged. UI copy is Indonesian, exactly as quoted here. No `console.log`. No architecture or stack change, no DB migration.
- `apps/api-server/src/templates/utils/config-validator.ts` is **not valid UTF-8 and uses CRLF**. Never open it with an editor tool. Edit with a script: `readFileSync(f, 'latin1')`, replace an anchor asserted to occur exactly once, insert ASCII with `\r\n`, `writeFileSync(f, s, 'latin1')`. Then `git diff --stat` must show only the inserted/changed lines.
- Never stage `apps/api-server/src/templates/template-versions.service.spec.ts` (someone else's local change). Stage files by explicit path; never `git add -A` or `git add .`.
- Release order: API, then web-invitation, then web-admin. Do not save the new elements in production before the API is live.

## Review Focus

1. **Unreadable menu colours** (author sets only a background, or a translucent one): text and active item still reach 4.5:1; a fully chosen weak pair is kept and the inspector warns. Tests: Task 4 `navColors`, Task 5 contrast hint.
2. **Bar covers content** (last block's RSVP button, a jumped-to heading, toast, docked music button): all stay visible and clickable. Tests: Task 4 clearance; measured on screen in Task 6.
3. **Menu item points at a deleted, hidden, popup or cover block:** no crash, item absent for guests, warning in Persiapan, reference kept in the saved config. Tests: Tasks 2 and 4.
4. **Music state gets out of step** (double tap, autoplay rejected, autoplay pending when a video with sound starts, leaving Coba): the icon matches the audio, one sound source, no error toast from autoplay. Tests: Task 3.
5. **Guest left with playing music and no control** (the only `musicToggle` is hidden, or inline on the cover that has gone): the built-in button still appears. Test: Task 4 `hasReachableMusicToggle`.

## Rulings on spec ambiguities

1. `navLayout` describes one item: `column` = icon above label (default), `row` = icon beside label. The bar is always horizontal; a vertical list cannot fit in 64 px.
2. `navItems` may be empty or absent when **saved** (unfinished work, otherwise the "Menu kosong" warning could never appear). A present item must be complete.
3. Items pointing at **hidden** blocks are also dropped at render, since guests cannot reach them. Dropping happens in the renderer model, not in `normalizeConfig`, so the studio canvas can show an empty-menu placeholder.
4. The bar has a fixed height (56 px, plus safe area, within the 64 px maximum). Many items scroll horizontally; labels ellipsize and the accessible name keeps the full label. Touch targets are at least 44 px, also for a 24 px `musicToggle`.
5. The nav is server-rendered with `hidden` until the invitation is opened, so the public fixture covers it.
6. The built-in button is suppressed only by a toggle guests can still reach after opening: not hidden, not in a hidden block, and not `inline` on the cover. This narrows the spec's "at least one `musicToggle`" to avoid Review Focus 5. A toggle docked from the cover stays after opening.
7. `musicToggle` and the `music` action count as a user choice, as the built-in button does (`handleMusicUserToggle`), and reuse its toasts. Autoplay is silent in both outcomes. `play` while playing and `pause` while paused do nothing and show nothing.
8. `onOpenCover` fires 680 ms after the click, so autoplay uses a new synchronous callback, `onOpenCoverStart`. A template with no cover has no click, so it never autoplays.
9. Safe area uses `env(safe-area-inset-*, 0px)`. Do not add `viewport-fit=cover`: no page sets it today and it would change every live template.
10. The active item is the block with the most visible **pixels** (ratio would favour short blocks); ties go to the earlier one. If that block is not in the menu, nothing is lit.
11. Paste: revision 1 targets skip both kinds; a second nav or fourth toggle is skipped; a cross-template nav is pasted with no items, counted in `skippedLinks`. Duplicating a block skips its nav, and its toggles beyond 3.
12. The Aset panel has no music row today. Add one with a status and the checkbox; uploading music from the studio stays out of scope.

## Who does what

| Task | Owner | Depends on |
|---|---|---|
| 1 API contract | Claude (byte-preserving validator edit) | none |
| 2 Studio model and rules | Claude | none (fields fixed above) |
| 3 Shared music control, action, autoplay | **Claude only** (risk to live templates) | none |
| 4 `musicToggle` and `navMenu` renderer | Claude | 3 |
| 5 Studio UI | **Antigravity-suitable** (UI only, own worktree); Claude reviews | 2; Coba needs 4 |
| 6 Regression and on-screen check | Claude (coordinator) | all |

## Before Task 1: branch and baselines

- [ ] `git fetch origin`, then create `feat/studio-fase-d3` from `origin/main`. It must contain E2: `git merge-base --is-ancestor a1907b1 origin/main` exits 0 (true on 2026-12-23 at `8a53ce1`, PR #39). Bring in the spec and this plan from `docs/studio-fase-d3-rest`.
- [ ] Record pass counts before changing code; every later run must be at least this, with 0 failures. (Without E2, on 2026-12-23: api templates 402, web-admin 1105, web-invitation 639. With E2 they will be higher, so measure.)

```bash
cd apps/api-server && npx jest src/templates
cd apps/web-admin && npm test
cd apps/web-invitation && npm test
```

---

### Task 1: API accepts and validates the new fields

**Files:**
- Modify: `apps/api-server/src/templates/dto/template-config.dto.ts`
- Modify (latin1 script only): `apps/api-server/src/templates/utils/config-validator.ts`
- Test: `apps/api-server/src/templates/template-blocks.spec.ts`

**Interfaces:**
- Produces: the JSON contract in Global Constraints. DTO classes `NavItemDto` and `TemplateMusicDto`; `BLOCK_LIMITS.maxMusicToggles = 3`, `maxNavMenus = 1`, `maxNavItems = 8`.

- [ ] **Step 1: Write failing tests** with the file's helpers (`blocksConfig`, `el`, `toDto`, `dtoErrors`), all on `renderRevision: 2` unless stated:
  - accepts a full `musicToggle` (each dock and shape, width 24 and 96, `musicBgColor: '#11223380'`) and a full `navMenu` with 8 items and every icon
  - accepts `navMenu` with `navItems: []`, with `navItems` absent, and with a `blockId` no block has
  - DTO rejects: 9 items; label `''` and 25 chars; `blockId: 'a b'` and 65 chars; `icon: 'star'`; `navFontSize` 9 and 19; `musicIconColor: '#11223380'`; `navBgColor: 'red'`; an unknown font; `musicMode: 'stop'`; `music: { autoplayOnOpen: 'yes' }`
  - validator rejects: `musicToggle` width 23 and 97; a fourth toggle; a second nav (in another block); either kind in a popup; nav in the cover; `interaction` on either kind; action `music` without `musicMode`
  - validator rejects both kinds, action `music`, and top-level `music` on revision 1 and in legacy `canvasElements`
- [ ] **Step 2:** `npx jest src/templates/template-blocks.spec.ts`. Expected: new tests FAIL.
- [ ] **Step 3: DTO.** Extend the `kind` and `INTERACTION_ACTIONS` lists; add the optional fields with `@IsIn`, `@Matches`, `@Length`, `@ArrayMaxSize(8)`, `@ValidateNested`; reuse the existing font list constant. Add `musicMode` to `ElementInteractionDto` and `music?: TemplateMusicDto` to `TemplateConfigDto`.
- [ ] **Step 4: Validator** (latin1 script). `validateInteraction` gate covers the two kinds; count both kinds across blocks in `validateBlocks`; `validateLegacyCanvasElements` rejects them explicitly because the DTO kind list is shared. A missing nav target is **not** an error.
- [ ] **Step 5:** `npx jest src/templates` and `npx tsc --noEmit -p tsconfig.build.json`. Expected: PASS, no type errors. `git diff --stat` shows a small validator diff.
- [ ] **Step 6: Commit** the three files: `feat(api): musicToggle, navMenu, aksi music, dan autoplayOnOpen (Fase D3)`.

---

### Task 2: Studio model, rules, clipboard, Persiapan

**Files** (under `apps/web-admin/src/app/templates/`):
- Modify: `utils/template-studio-model.ts`, `utils/interaction-rules.ts`, `utils/studio-blocks.ts`, `utils/studio-clipboard.ts`, `utils/element-presets.ts`, `utils/element-geometry.ts`, `utils/layer-order.ts`, `utils/persiapan-checks.ts`, `components/studio-persiapan-panel.tsx`
- Create: `utils/nav-music.ts`
- Test: `utils/nav-music.test.ts` and the existing test beside each modified file

**Interfaces:**
- Produces, in the model: `CanvasElementKind` + `'musicToggle' | 'navMenu'`; `InteractionAction` + `'music'`; `MusicMode`, `MusicDock`, `MusicShape`, `NavIcon`, `NavItem { blockId: string; label: string; icon?: NavIcon }`; the new optional `CanvasElement` fields; `TemplateConfigV1.music?: { autoplayOnOpen?: boolean }`.
- Produces, in `utils/nav-music.ts`:
  - `NAV_LIMITS = { maxItems: 8, maxLabel: 24, fontMin: 10, fontMax: 18 }`, `MUSIC_LIMITS = { maxToggles: 3, sizeMin: 24, sizeMax: 96 }`, `NAV_ICONS: readonly NavIcon[]`
  - `isFixedLayerElement(el: CanvasElement): boolean` (nav, or toggle with a non-inline dock)
  - `canAddKind(config: TemplateConfigV1, kind: CanvasElementKind): boolean`
  - `targetBlockFor(config: TemplateConfigV1, kind: CanvasElementKind, selectedBlockId: string | null): string | null` (selected block if allowed, else the first flow block)
  - `navTargets(config: TemplateConfigV1): StudioBlock[]` (visible, not cover, not popup, in order)
  - `seedNavItems(config: TemplateConfigV1): NavItem[]` (first 5 targets, label = block label cut to 24, no icon)
  - `setAutoplayOnOpen(config: TemplateConfigV1, on: boolean): TemplateConfigV1` (off removes the `music` key)
  - `musicWarnings(config: TemplateConfigV1, hasMusic: boolean): string[]`, `navWarnings(config: TemplateConfigV1): string[]`

- [ ] **Step 1: Write failing tests:**
  - `canAddKind`: false for a second nav, a fourth toggle, and either kind on revision 1
  - `targetBlockFor`: popup selected gives the first flow block for both kinds; cover selected gives the first flow block for nav but the cover for a toggle; no flow block gives `null` for nav
  - `seedNavItems`: skips cover, popup and hidden blocks; at most 5; a 40-char block label becomes 24 chars
  - `addElementToBlock`, `duplicateElementInBlock`, `duplicateBlock`, `moveElementBetweenBlocks` keep every limit and placement rule (ruling 11)
  - `designHeightOfBlock` and `estimateFlowHeightPx`: adding a nav or docked toggle does not change the result
  - `validateBlocks` reports each Task 1 validator rule in Indonesian, and gives no error for a missing nav target
  - `clampElementPatch`: toggle width 10 becomes 24 and 200 becomes 96
  - `preparePaste`: the four cases of ruling 11
  - warnings, exact text: `Tombol musik tidak punya lagu`, `Aksi musik tidak punya lagu` (only when `hasMusic` is false), `Menu kosong` (no items), `Item menu menunjuk bagian yang tidak ada` (missing, popup, cover or hidden target; once, not per item); all are non-blocking
  - removing a block used by a nav item leaves `navItems` unchanged and produces the warning
  - `setAutoplayOnOpen` on then off returns a config deep-equal to the original
- [ ] **Step 2:** `npm test`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Presets: `musicToggle` = inline, `circle`, width 48; `navMenu` = `navDock: 'bottom'`, `navLayout: 'column'`, `navFontSize: 12`, items seeded by the caller. Presets set no colours, so the renderer derives readable ones. Preset labels: `Musik`, `Menu`. Join both warning lists where `studio-persiapan-panel.tsx` joins the others.
- [ ] **Step 4:** `npm test` and `npx tsc --noEmit`. Expected: PASS. Fill any `Record<CanvasElementKind, …>` or `Record<ElementPresetKind, …>` the compiler flags with a label or icon only; the inspectors are Task 5.
- [ ] **Step 5: Commit** the listed files: `feat(studio): model menu dan musik (Fase D3)`.

---

### Task 3: Shared music control, `music` action, autoplay (Claude only)

**Files** (under `apps/web-invitation/src/`):
- Create: `renderers/blocks/use-background-music.ts`, `renderers/blocks/use-background-music.test.ts`
- Modify: `renderers/themes/generic.tsx`, `renderers/blocks/BlocksRenderer.tsx`, `renderers/blocks/interaction-handlers.ts`, `utils/config-normalizer.ts`, `preview/preview-types.ts`
- Test: `renderers/blocks/interaction-handlers.test.ts`, `renderers/blocks/BlocksRenderer.test.ts`, `utils/config-normalizer.test.ts`; `renderers/blocks/video-model.test.ts` must pass **unedited**

**Interfaces:**
- Produces:

```ts
export type MusicPlayResult = 'playing' | 'failed' | 'stale' | 'none'; // 'none': no audio element

/** Framework-free core, so the race rules are testable without a DOM. */
export function createMusicController(
  getAudio: () => Pick<HTMLAudioElement, 'play' | 'pause' | 'paused'> | null,
  onPlayingChange: (playing: boolean) => void,
): {
  play(): Promise<MusicPlayResult>;
  pause(): void;
  toggle(): Promise<MusicPlayResult | 'paused'>;
  isPlaying(): boolean; // audio exists and is not paused
  reset(): void;        // audio unmounted: playing=false, pending requests become stale
};

export function useBackgroundMusic(src: string): {
  playing: boolean;
  audioRef: React.RefCallback<HTMLAudioElement>; // calls reset() on null
  play(): Promise<MusicPlayResult>;
  pause(): void;
  toggle(): Promise<MusicPlayResult | 'paused'>;
  isPlaying(): boolean;
};
```

- Produces: `NormalizedConfig.music?: { autoplayOnOpen: true }`; `NormalizedInteraction.musicMode`; `InteractionRuntime.music(mode: 'play' | 'pause' | 'toggle'): void`; `BlocksRendererProps.onOpenCoverStart?: () => void`; `needsEarlyAudio(config: NormalizedConfig): boolean` (Task 4 extends it).

- [ ] **Step 1: Pin current behaviour before refactoring.** Export `MusicFab` and snapshot its static markup in `BlocksRenderer.test.ts` as an inline string: `<audio … loop preload="none" aria-hidden="true">`, then the `gt-music-fab` button, with `aria-label="Putar musik"`; empty source renders nothing. Run: PASS on the untouched code. Commit this test alone.
- [ ] **Step 2: Write failing controller tests** with a fake audio whose `play()` promise the test resolves or rejects:
  - play, then pause before it resolves: result `stale`, playing stays false
  - two quick `play()` calls: only the latest reports `playing`
  - rejection of the current request: `failed`; rejection of an older one, or an `AbortError`: `stale` (via the existing `shouldReportMusicPlayFailure`)
  - `isPlaying()` is true while a play is pending (audio not paused), so a video starting then still pauses it
  - no audio: `play()` gives `none` and nothing throws
  - `reset()` during a pending play: `stale`, playing false
- [ ] **Step 3: Implement the hook and move `MusicFab` onto it.** Call the hook once in `GenericTheme`; pass the result as `music`. `musicControlRef` keeps its shape (`isPlaying`, `pause`, `resume`), with `resume` = `play()` ignoring the result. The legacy branch keeps no video wiring. `MusicFab` keeps its toast texts, element order, `onUserToggle` call before the request, and mount condition. `toggle` decides from the `playing` state, as today.
- [ ] **Step 4:** `npm test`. Expected: Step 1's pin, all fixtures and `video-model.test.ts` PASS unchanged; `git status --short` shows no fixture modified. Commit: `refactor(invitation): satu pengendali musik bersama (Fase D3)`.
- [ ] **Step 5: Write failing tests for the action and autoplay:**
  - normalizer: revision 2 keeps `music.autoplayOnOpen: true`; `false`, `'yes'`, revision 1 and legacy drop the key; an unknown `musicMode` drops the interaction; `normalizeConfig(normalizeConfig(x))` deep-equals `normalizeConfig(x)`
  - `runInteraction` with `music`/`pause` calls `rt.music('pause')` and does not call `openCover`, even with the cover closed; `ACTION_LABELS.music` is `Putar atau jeda musik`
  - `openCover` calls `onOpenCoverStart` synchronously, before any timer runs (extract the sequence into a small pure helper if the component cannot be driven in a server-render test)
  - public render with autoplay on, a song, and a closed cover: exactly one `<audio>` and no `gt-music-fab`; autoplay off: no `<audio>`
- [ ] **Step 6: Implement.**
  - When `needsEarlyAudio` (autoplay on, or any `music` action) and a source exists, `GenericTheme` renders the `<audio>` at one stable position and `MusicFab` gets `renderAudio={false}`. Otherwise `MusicFab` renders it as today. The choice depends on config only, so opening never remounts the audio.
  - `onOpenCoverStart`: if `autoplayOnOpen` and not `editing`, call `play()` and ignore the result (no toast, no `onUserToggle`).
  - `rt.music`: no source is a silent no-op; otherwise follow ruling 7. Toasts use `GenericTheme`'s existing interaction toast.
  - Leaving Coba, or the source changing, pauses music.
- [ ] **Step 7:** `npm test` and `npx tsc --noEmit`. Expected: PASS, existing fixtures unmodified. Commit: `feat(invitation): aksi musik dan putar otomatis saat dibuka (Fase D3)`.

---

### Task 4: `musicToggle` and `navMenu` renderer

**Files** (under `apps/web-invitation/src/`):
- Create: `renderers/blocks/nav-model.ts`, `renderers/blocks/nav-model.test.ts`, `renderers/blocks/nav-icons.tsx`, `renderers/blocks/NavMenu.tsx`, `renderers/blocks/MusicToggle.tsx`, `renderers/blocks/FixedLayer.tsx`, `renderers/blocks/nav-music.css`
- Create (by the test run): `renderers/blocks/__fixtures__/blocks-d3-nav-music-rev2-public.html`
- Modify: `utils/config-normalizer.ts`, `preview/preview-types.ts`, `renderers/blocks/BlocksRenderer.tsx`, `renderers/blocks/block-layout.ts`, `renderers/blocks/interaction-handlers.ts`, `renderers/themes/generic.tsx`
- Test: `utils/config-normalizer.test.ts`, `renderers/blocks/BlocksRenderer.test.ts`, `renderers/blocks/interaction-handlers.test.ts`

**Interfaces:**
- Consumes: Task 3's hook result, `needsEarlyAudio`, `handleMusicUserToggle`; E2's `contrastRatio`, `readableOn`, `solidOver`, `MIN_BODY_CONTRAST` from `renderers/blocks/widget-style.ts`.
- Produces, in `nav-model.ts`:

```ts
export const NAV_BAR_HEIGHT_PX = 56;
export function resolveNavItems(items: NormalizedNavItem[], blocks: NormalizedBlock[]): NormalizedNavItem[];
export function navColors(
  el: Pick<NormalizedBlockElement, 'navTextColor' | 'navActiveColor' | 'navBgColor'>,
  theme: { primaryColor: string; backgroundColor: string },
): { text: string; active: string; background: string };
export function mostVisibleBlock(visiblePx: ReadonlyMap<string, number>, order: readonly string[]): string | null;
export function hasReachableMusicToggle(blocks: NormalizedBlock[]): boolean;
export function isFixedLayerElement(el: NormalizedBlockElement): boolean;
```

- Produces: `scrollToBlock(blockId, doc, opts?: { reducedMotion?: boolean })`. The default behaviour is unchanged.

- [ ] **Step 1: Write failing model and normalizer tests:**
  - `resolveNavItems` drops missing, popup, cover and hidden targets, keeps order, and allows two items for one block
  - `navColors`, with contrast measured against `solidOver(background, theme.backgroundColor)`: nothing set gives background = theme background and both colours ≥ 4.5; only `navBgColor` set, for `#000000`, `#FFFFFF`, `#B8860B`, `#777777` and `#11223380`, gives both ≥ 4.5; derived active is `primaryColor` when that is readable; an explicitly set text or active colour is returned unchanged even when weak
  - `mostVisibleBlock`: largest wins, tie gives the earlier in `order`, all zero or empty gives `null`
  - `hasReachableMusicToggle`: false for hidden, in a hidden block, or inline on the cover; true for inline in a flow block and for docked on the cover
  - normalizer: keeps valid fields; clamps width and `navFontSize`; drops bad colours, icons and malformed items; cuts the list to 8; drops a second nav, a fourth toggle, both kinds in popups, nav in the cover, both kinds on revision 1 and legacy (never turned into `text`); keeps an item with a missing target; idempotent
  - `autoDesignHeightPx` ignores fixed-layer elements
  - `scrollToBlock` with `reducedMotion: true` uses `behavior: 'auto'`; without it, `'smooth'`
- [ ] **Step 2: Write failing render tests:**
  - public, cover closed: one `<nav aria-label="Menu undangan" … hidden>`, items are `<button type="button">` with `aria-label` = full label, no `aria-current`; the nav is outside every `data-block-id` section
  - item with an icon has an `aria-hidden` SVG and the label; without, only the label
  - all items dropped: guest HTML has no nav; the editing render has a placeholder reading `Menu kosong`
  - bar clearance: `<main>` has class `gt-has-nav-bottom` or `gt-has-nav-top` only when a nav is rendered
  - toggle: `aria-label="Putar musik"`; no song means absent for guests and `gt-music-toggle--dim` while editing; docked is outside the blocks, inline is inside its block
  - built-in button suppressed exactly when `hasReachableMusicToggle` is true
  - `toggleElements` hiding a docked toggle or nav adds `hidden` to it
  - `matchFixture('blocks-d3-nav-music-rev2-public', …)`: cover, two flow blocks, a bottom nav (one icon item, one text item, one item with a missing target), one inline and one docked toggle, autoplay on, a song
- [ ] **Step 3:** `npm test`. Expected: new tests FAIL.
- [ ] **Step 4: Implement components.**
  - `FixedLayer` is a sibling of `<main>` and before `PopupSheet`, so `inertSiblings` covers it. It holds the nav and docked toggles: `position: fixed`, centred, `width: min(100%, 480px)`, `pointer-events: none` with `auto` on its children, z-index `var(--gt-float-z)`. A toggle docked from the cover uses `calc(var(--gt-cover-z) + 1)` while the cover is closed; other docked toggles appear only after opening. The layer is `hidden` while a popup is open.
  - Each element keeps `data-element-id`, honours `hiddenElementIds`, and in the editing render a click selects it (`onSelectLayer`) instead of acting. No drag, resize or marquee for fixed-layer elements.
  - While editing, the nav shows whenever the content is in focus or the nav is selected; toggles show paused.
  - Nav click: run the existing `jumpToBlock` action. Reduced motion comes from `matchMedia('(prefers-reduced-motion: reduce)')`.
  - Active item: one `IntersectionObserver` over the flow blocks with thresholds 0 to 1 in steps of 0.05, using `intersectionRect.height`; disconnect on unmount; no observer support means nothing lit. The active item also gets bold text and a 2 px indicator, so colour is not the only cue. In a scrolling bar, scroll the active item into view inside the bar only, never the page.
  - Toggle icons reuse the FAB's play and pause SVG. Default toggle colours follow the same derivation as `navColors`. `musicShape: 'none'` draws no background.
- [ ] **Step 5: Implement `nav-music.css`,** scoped to new classes only: bar height `calc(56px + env(safe-area-inset-bottom, 0px))` (top likewise); `.gt-has-nav-bottom` / `.gt-has-nav-top` padding on `<main>` of the same size; `scroll-margin-top` on blocks for a top bar; docked toggles, `.gt-fab` and `.gt-toast` move clear of a bottom bar; 44 px minimum hit area through a pseudo-element; visible `:focus-visible` outline.
- [ ] **Step 6: Wire up.** Extend `needsEarlyAudio` with any `musicToggle`. Toggle click follows ruling 7. Resolve `navFontFamily` with the existing `fontClassFor`.
- [ ] **Step 7:** `UPDATE_FIXTURES=1 npm test`, then `git status --short`. Expected: only the new fixture is added, none modified. Read the new fixture once by eye. Then `npm test`, `npx tsc --noEmit`, `npm run lint`. Expected: PASS.
- [ ] **Step 8: Commit** the listed files: `feat(invitation): menu navigasi dan tombol musik (Fase D3)`.

---

### Task 5: Studio UI (Antigravity-suitable)

Work in a separate worktree, branched after Task 2 is committed. Do not touch `apps/api-server`, `apps/web-invitation` or the `utils/` rules; if a rule looks wrong, report it instead.

**Files** (under `apps/web-admin/src/app/templates/components/`):
- Create: `studio/nav-menu-fields.tsx`, `studio/music-toggle-fields.tsx`, `studio/nav-icons.tsx`, and `studio/nav-menu-fields.test.ts`, `studio/music-toggle-fields.test.ts`
- Modify: `studio/panel-add.tsx`, `studio/panel-assets.tsx`, `studio/interaction-model.ts`, `studio/interaction-fields.tsx`, `studio/studio-shell.tsx`, `studio/selection-toolbar.tsx`, `studio/studio.css`, `studio-element-inspector.tsx`
- Test: `studio/interaction-fields.test.ts`, `studio-element-inspector.test.ts`

**Interfaces:**
- Consumes: everything Task 2 produces from `utils/nav-music.ts`; `Field, Slider, ColorBox, Seg, Toggle, hexOr` from `studio/inspector-controls.tsx`; `splitHexAlpha`, `joinHexAlpha` from `utils/text-style.ts`; reducer actions `addElement`, `updateElement`, `updateConfig { recipe }`.
- Produces:
  - `NavMenuFields({ element, config, tab, onPatch }: { element: CanvasElement; config: TemplateConfigV1; tab: 'isi' | 'gaya'; onPatch(patch: Partial<CanvasElement>): void })`
  - `MusicToggleFields` with the same props
  - `weakNavContrast(el: CanvasElement, theme: { primaryColor: string; backgroundColor: string }): boolean`

- [ ] **Step 1: Write failing tests** (static markup and element-tree walking, as in `studio-element-inspector.test.ts`):
  - Tambah > Dasar has tiles `Menu` and `Musik`. `Menu` is disabled with title `Menu sudah ada di template ini`; `Musik` at 3 with `Maksimal 3 tombol musik`; both absent on revision 1
  - nav Isi tab: one row per item with block select, label input (`maxLength` 24), icon select (`Tanpa ikon` + 10), up, down, delete. `Tambah item` is disabled at 8. An item with a missing target shows `Bagian tidak ada` and keeps its `blockId`
  - clearing a label patches the block's name (cut to 24), never `''`
  - nav Gaya tab: `Posisi` (`Atas`, `Bawah`), `Tata letak item` (`Ikon di atas`, `Ikon di samping`), font, size slider 10 to 18, three colours. With `weakNavContrast` it shows `Warna teks menu sulit dibaca di atas latarnya.`
  - toggle: `Letak` (`Di dalam bagian`, `Kiri atas`, `Kanan atas`, `Kiri bawah`, `Kanan bawah`), `Bentuk` (`Bulat`, `Kotak`, `Tanpa latar`), two colours, size slider 24 to 96
  - neither kind shows the Interaksi section; nav has no Duplikat; fixed-layer elements show no position, align or group controls
  - picking `Putar atau jeda musik` writes `{ action: 'music', musicMode: 'toggle' }`; the mode options read `Putar`, `Jeda`, `Putar atau jeda`; switching to another action removes `musicMode`
  - Aset: a `Musik` row reading `Lagu terpasang` or `Belum ada lagu`, checkbox `Putar otomatis setelah Buka Undangan`, help `Beberapa browser bisa menolak; tamu tetap bisa memutar sendiri.`; the checkbox is disabled without a song unless it is already on, and absent on revision 1
- [ ] **Step 2:** `npm test`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Adding a tile, by click or drop, uses `targetBlockFor`; nav gets `seedNavItems(config)`. When `targetBlockFor` returns `null`, show the toast `Tambahkan satu bagian dulu sebelum memasang menu.` The checkbox calls `setAutoplayOnOpen` through `updateConfig`. The 10 icons are inline 24x24 stroke SVGs with `currentColor`; use the same paths as `apps/web-invitation/src/renderers/blocks/nav-icons.tsx` once Task 4 lands. `weakNavContrast` compares only colours the author set, below 4.5:1, with the background composited over the theme background.
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit`, `npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** the listed files: `feat(studio): inspector menu dan musik (Fase D3)`.
- [ ] **Step 6 (Claude): Review Antigravity's diff and rerun Step 4** before merging the worktree; its report is not evidence. Check that both `nav-icons.tsx` files have identical paths.

---

### Task 6: Full regression and on-screen check (coordinator)

- [ ] **Step 1:** Rerun the three baseline commands, plus `npx tsc --noEmit` and `npm run build` in each app, and `npm run lint` in the two web apps. (API lint runs with `--fix` and rewrites files, so use `npx eslint` without `--fix` on the changed API files.) Record counts against the baselines.
- [ ] **Step 2:** Confirm the diff is clean:

```bash
git diff --stat origin/main -- '*__fixtures__*'          # one file, added
git diff origin/main -- apps | grep -n '^+.*console\.log' # no output
git diff --name-only origin/main | grep template-versions.service.spec.ts # no output
```

- [ ] **Step 3: Studio, on screen with screenshots:** add Menu and Musik from tiles; Menu tile then disabled; edit items, icons, order and colours; nav pinned while the canvas scrolls; select by clicking it; save, reload, and find the same values; delete a block used by an item and see the Persiapan warning; each of the other three warnings; Coba: jump, highlight and music work; leaving Coba stops the music.
- [ ] **Step 4: Guest page at 390x844, with a real MP3:**
  - bottom nav, then top nav: scroll and watch the active item change; jump to each block and see its heading below a top bar; the last block's button is clickable above a bottom bar; the toast is not covered
  - autoplay on: music starts on Buka Undangan and the icon shows pause; autoplay off: silent. Block autoplay in the browser: no error toast, icon shows play
  - `musicToggle` present: no built-in button. Only an inline toggle on the cover: the built-in button appears after opening
  - a video with sound pauses the music and resumes it afterwards; pausing by hand during the video keeps it paused
  - open a popup: no nav over it. 8 items with long labels: the bar scrolls and the page has no horizontal overflow
  - jump from a closed cover through an existing button works; reduced motion jumps without smooth scroll
- [ ] **Step 5: One live-style template without any D3 feature:** the built-in button looks and behaves as before.
- [ ] **Step 6:** Fix anything found, rerun its task's tests, and repeat the affected check. Not checkable here: the safe area and autoplay policy on a physical iPhone; ask the user to try those.
