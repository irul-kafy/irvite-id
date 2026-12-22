# Studio Fase E4 (Sampul Bebas) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In studio templates with `layoutMode: 'blocks'` and `renderRevision: 2`, the cover may be empty and have no opener. When the cover has no opener a guest can reach, the renderer shows a default "Buka Undangan" button so guests are never trapped, and the Persiapan row "Tombol Buka Undangan" becomes an info line instead of a missing requirement.

**Architecture:** Nothing today stops an empty cover. The API (`config-validator.ts`, DTO) only requires exactly one cover, first. The studio `validateBlocks` checks the same. `canRemoveElement` and the normalizer never protect cover elements. So E4 adds no permission, only a safety net. One predicate decides "does the guest have a way out": the studio already has it (`hasOpenCoverButton` in `persiapan-checks.ts`). The renderer gets a port of it for normalized blocks (`coverHasOpener`), with the same test matrix, so the studio and the guest page always agree. `BlocksRenderer` renders the default button inside the cover overlay only when `renderRevision === 2` and `!coverHasOpener(blocks, 2)`. Revision 1 and legacy mode are not touched.

**Tech Stack:** NestJS + Jest (api-server), Next 16 + React + `tsx --test` (web-admin, web-invitation), TypeScript strict.

**Spec:** `docs/superpowers/specs/2026-12-19-studio-fase-e-design.md`, section 3 (anti-goal "Tamu terjebak di sampul tanpa cara membuka"), section 4 "E4", section 6. The E3 plan (`docs/superpowers/plans/2026-12-22-studio-fase-e3.md`) shows the test style and commands used here.

## Global Constraints

- **Revision 2 + blocks only.** The default button renders only when `renderRevision === 2` and the cover has no reachable opener. Revision 1 (and `renderRevision` absent) and legacy mode render byte for byte as today, and their Persiapan row keeps today's texts (`Tombol buka undangan sudah ada` / `Belum ada tombol untuk membuka undangan. Tamu tidak bisa masuk dari sampul.`).
- **"Reachable opener" has one definition**, the one `hasOpenCoverButton` already uses for revision 2: a cover element that is not layer-hidden, whose `interaction.action === 'openInvitation'` (an interaction wins over `buttonAction`), or, with no interaction, a `kind 'button'` with `buttonAction 'open-cover'`; a `startHidden` opener counts only when `guestReachability(blocks, [cover.id]).showable` has it (a trigger on the cover or in a popup opened from the cover shows it). Openers placed inside popups do not count (same as today's studio check).
- Default button copy, verbatim: visible text `Buka Undangan`, `aria-label="Buka undangan"`, marker attribute `data-default-opener=""`. Persiapan subtitle for revision 2 without an opener, verbatim: `Tidak ada tombol buka di sampul, memakai tombol bawaan`. The row counts as done (info, not a missing item) so readiness is not lowered.
- Cover stays required, first, single and undeletable. No change to `removeBlock`, `addBlockAllowed`, `validateBlocks`, the API validator or the DTO.
- **Existing fixtures stay byte-identical**, with exactly one ruled exception: `blocks-d1-rev2-public.html`, `blocks-e1-text-rev2-public.html` and `blocks-e3-no-details-rev2-public.html` use the shared test `coverBlock`, which has no opener, so on revision 2 they must gain the default button. Their diff must be only the inserted default-button node inside `gt-blocks-cover`. Every other fixture (rev 1, legacy, preview) shows no change.
- `apps/api-server/src/templates/utils/config-validator.ts` is **not valid UTF-8**. This plan does not change it. If a task ever needs to, use the byte-preserving `node -e` latin1 edit described in the E3 plan.
- No Prisma change, no new dependency, no `console.log`, TypeScript strict, Indonesian UI copy.
- Never stage `apps/api-server/src/templates/template-versions.service.spec.ts` (unrelated local change). Always `git add` explicit paths.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Baselines before work: api `src/templates` 398, web-admin 1097, web-invitation 624. Each task ends with more tests than that (where it adds tests) and none failing.

## Review Focus

1. **A working opener means no default button.** A revision-2 cover with a visible `openInvitation` button, or a legacy `open-cover` button without interaction, renders no `data-default-opener`. Tests: Task 3 `rev 2 cover with an opener has no default button`, Task 2 matrix.
2. **startHidden opener.** Only opener is `startHidden` and nothing shows it → default button. A visible cover toggle (or one inside a popup opened from the cover) shows it → no default button. A toggle on the page behind the cover does not count. Tests: Task 2 `startHidden opener needs a reachable trigger`, Task 4 keeps the existing `hasOpenCoverButton` I-1 test green.
3. **Opener that is not really one.** A layer-hidden opener, a button with `buttonAction 'open-cover'` but an `interaction` of another action (interaction wins on rev 2), and an empty cover all get the default button. Tests: Task 2 `hidden or overridden opener does not count`, Task 3 fixture `blocks-e4-empty-cover-rev2-public`.
4. **Studio editing does not break.** In the studio preview (Coba off) the default button is shown but inert: no click handler, `tabIndex -1`, `aria-hidden`, so it never opens the cover or steals block selection. In Coba and on the public page it calls `openCover` (cover exit transition, then `handleOpen`, which also unlocks audio). Tests: Task 3 `default button is inert while editing`, `default button is live in Coba`; on-screen check in Task 5.
5. **Studio and guest page agree.** For each case in the shared matrix, `hasOpenCoverButton(config)` (web-admin) and `coverHasOpener(normalizeConfig(config).blocks, 2)` (web-invitation) give the same answer. Tests: Task 2 mirrors the web-admin cases one for one; Task 4 adds the two cases the web-admin file lacks (empty cover, overridden `open-cover`).

---

### Task 1: API pins (test only)

**Files:**
- Test: `apps/api-server/src/templates/template-blocks.spec.ts` (new `describe('Sampul bebas (Fase E4)')`, reusing `blocksConfig`, `el`, `toDto`, `dtoErrors`)

**Interfaces:**
- Produces: nothing new. Pins that the API already accepts an empty cover and a cover without opener, so a later change cannot reintroduce a requirement.

- [ ] **Step 1: Write tests**
  - `rev 2 accepts an empty cover`: `blocksConfig({ renderRevision: 2 })` with `blocks[0].elements = []`. `dtoErrors(cfg)` equals `[]` and `validateTemplateConfig(toDto(cfg))` does not throw.
  - `rev 2 accepts a cover without an opener`: cover elements = one text `el('t1')` only. Passes.
  - `rev 1 also accepts an empty cover` (today's behaviour, pinned): same as the first with no `renderRevision`. Passes.
  - `cover is still required and first`: blocks without the cover, and with the cover second, throw `Exactly one cover block is required and it must be first`.

- [ ] **Step 2: Run** `cd apps/api-server && npx jest src/templates/template-blocks.spec.ts -t "Fase E4"`. Expected: PASS straight away (pins, no product change). If one fails, stop and report: the spec assumption "nothing blocks an empty cover" is wrong.

- [ ] **Step 3: Run** `cd apps/api-server && npx jest src/templates`. Expected: green, more than 398 tests.

- [ ] **Step 4: Commit**
```bash
git add -- apps/api-server/src/templates/template-blocks.spec.ts
git commit -m "test(api): pin empty cover and cover without opener (Fase E4)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Renderer predicate `coverHasOpener`

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/cover-opener.ts`
- Test: `apps/web-invitation/src/renderers/blocks/cover-opener.test.ts`

**Interfaces:**
- Consumes: `NormalizedBlock`, `NormalizedBlockElement` from `../../utils/config-normalizer`.
- Produces: `export function coverHasOpener(blocks: readonly NormalizedBlock[], revision: 1 | 2): boolean`. Same semantics as web-admin `hasOpenCoverButton` (see Global Constraints): finds the `kind 'cover'` block (false when none); revision 1 counts only a non-hidden `button` with `buttonAction 'open-cover'`; revision 2 lets `interaction` win and filters `startHidden` openers by a reachability fixpoint started from the cover id. Port the fixpoint as a private `showableFrom(blocks, startIds): Set<string>` in the same file (same loop as `guestReachability` in `apps/web-admin/src/app/templates/utils/persiapan-checks.ts`: skip hidden blocks and hidden elements, a popup counts only when `kind 'popup'` and not hidden, `openPopup` adds its popup, `toggleElements` adds its `targetIds`). Do not import from web-admin.

- [ ] **Step 1: Write failing tests** (build input through `normalizeConfig({ ...minimal blocks config, renderRevision }).blocks` so the test sees what the renderer sees; one helper `blocksWith(coverElements, extraBlocks = [], revision = 2)`)
  - `open-cover button counts on rev 1 and rev 2` → true / true.
  - `empty cover has no opener` → false on rev 1 and rev 2. `no cover block` (input with only a custom block is normalized with a synthetic empty cover) → false.
  - `rev 2 openInvitation interaction counts on a button and on a text element` → true. The same on rev 1 → false (rev 1 ignores interactions; the normalizer drops them anyway).
  - `hidden or overridden opener does not count`: `hidden: true` open-cover button → false; rev 2 button with `buttonAction 'open-cover'` and `interaction: { action: 'maps' }` → false; same element on rev 1 → true.
  - `startHidden opener needs a reachable trigger` (rev 2, mirror of web-admin I-1): opener alone → false; plus visible cover toggle → true; toggle itself startHidden → false; toggle layer-hidden → false; toggle on a page block → false; toggle inside a popup opened from the cover → true.
  - `opener inside a popup does not count`: cover holds only an `openPopup` button, the popup holds an `openInvitation` button → false.

- [ ] **Step 2: Run** `cd apps/web-invitation && npx tsx --test src/renderers/blocks/cover-opener.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `cover-opener.ts` per Interfaces, with a doc comment that names `hasOpenCoverButton` as its twin and says both must change together.

- [ ] **Step 4: Run** `cd apps/web-invitation && npx tsx --test src/renderers/blocks/cover-opener.test.ts && npx tsc --noEmit -p .`. Expected: PASS, no type errors.

- [ ] **Step 5: Commit**
```bash
git add -- apps/web-invitation/src/renderers/blocks/cover-opener.ts apps/web-invitation/src/renderers/blocks/cover-opener.test.ts
git commit -m "feat(invitation): coverHasOpener, twin of the studio open-button check (Fase E4)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Default "Buka Undangan" button in BlocksRenderer

**Files:**
- Modify: `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx` (`BlocksRenderer`, cover overlay ~585–597)
- Modify: `apps/web-invitation/src/renderers/blocks/blocks.css` (new `.gt-cover-default-open` rules)
- Test: `apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts` (new `describe('Sampul bebas (Fase E4)')`, `cfg`/`renderPage` helpers like the E3 describe)
- Create: `apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-e4-empty-cover-rev2-public.html`
- Regenerate (ruled exception): `__fixtures__/blocks-d1-rev2-public.html`, `__fixtures__/blocks-e1-text-rev2-public.html`, `__fixtures__/blocks-e3-no-details-rev2-public.html`

**Interfaces:**
- Consumes: `coverHasOpener` (Task 2), the existing `openCover` callback in `BlocksRenderer`.
- Produces: inside the `gt-blocks-cover` overlay, after the `gt-blocks-column` div, when `renderRevision === 2 && !coverHasOpener(blocks, 2)`:
  `<div className="gt-cover-default-open"><button type="button" className="gt-cover__cta gt-cover-default-open__btn" data-default-opener="" aria-label="Buka undangan">Buka Undangan</button></div>`.
  Editing (`isPreview && !interactionsLive`): add class `gt-cover-default-open--mock` on the wrapper, `tabIndex={-1}` and `aria-hidden` on the button, no `onClick`. Otherwise `onClick={openCover}`.
  CSS: wrapper `position: absolute; left: 50%; bottom: max(48px, calc(env(safe-area-inset-bottom) + 32px)); transform: translateX(-50%); z-index` above cover content; button `background: var(--gt-primary); color: #fff`; `--mock` sets `pointer-events: none`. No change to `gt-cover__cta` itself.

- [ ] **Step 1: Write failing tests**
  - `server HTML of a revision 2 empty cover`: `matchFixture('blocks-e4-empty-cover-rev2-public', renderPage(cfg([{ ...coverBlock, elements: [] }, { id: 'gr', kind: 'greeting', label: 'Salam', elements: [textEl('t1', { text: 'Halo' })] }], 2)))`.
  - `rev 2 empty cover shows a live default button`: public HTML matches `/data-default-opener=""/`, `/aria-label="Buka undangan"/`, `/>Buka Undangan</`, and has no `gt-cover-default-open--mock` and no `tabindex="-1"` on it.
  - `rev 2 cover with an opener has no default button`: cover holds a button with `interaction: { action: 'openInvitation' }`; then one with `buttonAction: 'open-cover'` and no interaction. Neither HTML matches `/data-default-opener/`.
  - `startHidden opener without trigger gets the default button`: rev 2 cover with only a `startHidden` openInvitation button → matches `/data-default-opener/`.
  - `rev 1 never shows the default button`: the empty-cover config at revision 1 → no `data-default-opener`. Legacy (non-blocks) render → none.
  - `default button is inert while editing`: `renderPage(emptyRev2, { isPreview: true, previewFocus: 'cover' })` matches `/gt-cover-default-open--mock/` and `tabindex="-1"` on the button.
  - `default button is live in Coba`: same with `interactionsLive: true` (GenericTheme derives `cobaMode = isPreview && interactionsLive`) → no `--mock`, no `tabindex="-1"`.

- [ ] **Step 2: Run** `cd apps/web-invitation && npx tsx --test src/renderers/blocks/BlocksRenderer.test.ts`. Expected: FAIL (new fixture missing, no default button).

- [ ] **Step 3: Implement** per Interfaces. Compute `const needsDefaultOpener = renderRevision === 2 && Boolean(cover) && !coverHasOpener(blocks, 2);` once in `BlocksRenderer`. Pass the full `blocks` prop (popups included), not `visible`.

- [ ] **Step 4: Generate fixtures** `cd apps/web-invitation && UPDATE_FIXTURES=1 npx tsx --test src/renderers/blocks/BlocksRenderer.test.ts`. Then `git status --short src/renderers/blocks/__fixtures__` must show exactly: `?? …/blocks-e4-empty-cover-rev2-public.html` and ` M` on the three ruled files. Run `git diff --word-diff -- src/renderers/blocks/__fixtures__`: each of the three diffs is only the inserted `<div class="gt-cover-default-open">…</div>` right after the cover column. Any other `M`, or any other change in those three, means a bug: revert with `git checkout -- <file>` and fix the code. Open the new fixture and check it has `data-default-opener` and `gt-blocks-cover`.

- [ ] **Step 5: Run** `cd apps/web-invitation && npm test && npx tsc --noEmit -p .`. Expected: green, more than 624 tests.

- [ ] **Step 6: Commit**
```bash
git add -- apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx apps/web-invitation/src/renderers/blocks/blocks.css apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-e4-empty-cover-rev2-public.html apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-d1-rev2-public.html apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-e1-text-rev2-public.html apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-e3-no-details-rev2-public.html
git commit -m "feat(invitation): default Buka Undangan button when the rev 2 cover has no opener (Fase E4)" -m "The three rev 2 fixtures built on the shared opener-less test cover gain the default button; no other markup changes." -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Persiapan row "Tombol Buka Undangan" as info on revision 2

**Files:**
- Modify: `apps/web-admin/src/app/templates/utils/persiapan-checks.ts` (new export next to `hasOpenCoverButton`)
- Modify: `apps/web-admin/src/app/templates/components/studio-persiapan-panel.tsx` (`open-button` row ~56 and ~81–89)
- Test: `apps/web-admin/src/app/templates/utils/persiapan-checks.test.ts` (append)

**Interfaces:**
- Consumes: `hasOpenCoverButton` (unchanged).
- Produces: `export function openButtonCheck(config: TemplateConfigV1): { done: boolean; subtitle: string }`.
  - opener present (any revision) → `{ done: true, subtitle: 'Tombol buka undangan sudah ada' }`.
  - no opener, `config.layoutMode === 'blocks' && config.renderRevision === 2` → `{ done: true, subtitle: 'Tidak ada tombol buka di sampul, memakai tombol bawaan' }`.
  - no opener otherwise → `{ done: false, subtitle: 'Belum ada tombol untuk membuka undangan. Tamu tidak bisa masuk dari sampul.' }`.
  The panel's `open-button` row uses `done`/`subtitle` from it; title and `tab` stay.

- [ ] **Step 1: Write failing tests**
  - `openButtonCheck: rev 2 empty cover is info, not missing` → `{ done: true, subtitle: 'Tidak ada tombol buka di sampul, memakai tombol bawaan' }` for `withCoverElements([], 2)`.
  - `openButtonCheck: rev 2 with opener` → `Tombol buka undangan sudah ada`.
  - `openButtonCheck: rev 1 and no revision keep the requirement` → `done: false` with the old subtitle for `withCoverElements([])` and `withCoverElements([], 1)`.
  - `openButtonCheck: rev 2 startHidden opener without trigger is info` → done true, the bawaan subtitle.
  - Parity cases the file lacks (Review Focus 5): `hasOpenCoverButton(withCoverElements([], 2))` false; rev 2 `button({ buttonAction: 'open-cover', interaction: { action: 'maps' } })` false.
  - Panel: `StudioPersiapanPanel rev 2 empty cover shows the bawaan subtitle` via `renderToStaticMarkup` (copy the stub header from `components/studio/panel-layers.test.ts`; create `components/studio-persiapan-panel.test.ts`) → HTML contains `memakai tombol bawaan` and not `Tamu tidak bisa masuk dari sampul`.

- [ ] **Step 2: Run** `cd apps/web-admin && npx tsx --test src/app/templates/utils/persiapan-checks.test.ts src/app/templates/components/studio-persiapan-panel.test.ts`. Expected: FAIL (missing export).

- [ ] **Step 3: Implement** `openButtonCheck` and wire it into the panel. Do not touch `hasOpenCoverButton`, `foundationChecks` or the warnings list.

- [ ] **Step 4: Run** `cd apps/web-admin && npm test && npx tsc --noEmit -p .`. Expected: green, more than 1097 tests, no existing `hasOpenCoverButton` test edited.

- [ ] **Step 5: Commit**
```bash
git add -- apps/web-admin/src/app/templates/utils/persiapan-checks.ts apps/web-admin/src/app/templates/utils/persiapan-checks.test.ts apps/web-admin/src/app/templates/components/studio-persiapan-panel.tsx apps/web-admin/src/app/templates/components/studio-persiapan-panel.test.ts
git commit -m "feat(studio): Persiapan open-button row is info on revision 2 (Fase E4)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Final regression and on-screen check

**Files:** none changed (fix-ups go back to the owning task's files and get their own commit).

- [ ] **Step 1: Run all suites**
  - `cd apps/api-server && npx jest src/templates` → green, more than 398.
  - `cd apps/web-admin && npm test && npx tsc --noEmit -p .` → green, more than 1097.
  - `cd apps/web-invitation && npm test && npx tsc --noEmit -p .` → green, more than 624.
  - `git status --short` → only `template-versions.service.spec.ts` modified and unstaged; `git log --stat origin/main..HEAD -- '**/__fixtures__/*'` lists only the new E4 fixture and the three ruled ones.

- [ ] **Step 2: Verify on screen** (memory rule). In the studio, on a revision-2 template: delete every cover element. The preview shows the default "Buka Undangan" at the bottom of the cover; clicking it while editing does nothing and does not change selection. Persiapan shows `Tidak ada tombol buka di sampul, memakai tombol bawaan` with a check. In Coba, the default button opens the cover with the exit transition. Add an `openInvitation` button back: the default button disappears. Open the guest page of that template: default button opens the invitation, music starts, no console errors. Open a revision-1 template: no default button, Persiapan row unchanged.
