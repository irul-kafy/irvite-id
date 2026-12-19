# Studio Fase D2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Popup blocks, `openPopup` and `toggleElements` click actions, and `startHidden` elements in the template studio and public invitation.

**Architecture:** `popup` is a new `StudioBlockKind` carried through the same four validation places as D1 (API DTO + config-validator, web-admin model/rules, web-invitation normalizer/preview types). The invitation renderer pulls popup blocks out of the page flow and renders them in a fixed dialog sheet; visibility of `startHidden` elements and the open popup are runtime state in `generic.tsx`, driven by new cases in `interaction-handlers.ts`. The studio reuses the block list, canvas, layers and inspector, adding popup-specific entries.

**Tech Stack:** NestJS + class-validator + Jest (api-server), Next 16 + React + `tsx --test` (web-admin, web-invitation), TypeScript strict.

**Spec:** `docs/superpowers/specs/2026-12-19-studio-fase-d2-design.md` (builds on `2026-12-19-studio-fase-d1-design.md`; D1 code is the pattern for every task).

## Global Constraints

- Revision 2 only. Template without popups and without `startHidden` renders byte-identical HTML to before.
- Limits: at most 5 popup blocks per template; `targetIds` 1 to 10 ids; id references (`popupBlockId`, each of `targetIds`, `jumpToBlock.blockId`) match `^[a-zA-Z0-9_-]{1,64}$`, the element/block id cap (DTO, config-validator, studio rules and normalizer agree).
- `startHidden` + `hidden` (layer hide): `hidden` wins, element never rendered.
- `widget` and `video` elements still accept no `interaction`; `startHidden` is allowed on every element kind.
- Popup: `role="dialog"`, `aria-modal="true"`, always a close button, Esc and backdrop click close, focus returns to the trigger, body scroll locked while open, one popup at a time, no fade when `prefers-reduced-motion`.
- Popup blocks are excluded from page flow, `jumpToBlock`, the Bagian rail ordering and any visible-block counts.
- Indonesian UI text, no `console.log`, TypeScript strict, no new dependencies, no Prisma change.
- Never stage `apps/api-server/src/templates/template-versions.service.spec.ts`.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Popup opened while another is open: previous closes, new opens, focus returns to the original trigger when the last one closes.
2. `toggleElements` target missing or in a deleted block: no-op, no throw.
3. Popup with `hidden: true` or kind changed to non-popup after an `openPopup` references it: action is a no-op, Persiapan warns.
4. `startHidden` element is the only trigger for itself (e.g. hidden button that opens a popup): Persiapan warns, studio still shows it with a badge.
5. Server HTML for a `startHidden` element carries `hidden`, so there is no flash of content before hydration.

---

### Task 1: Data model and validation for popup, startHidden, openPopup, toggleElements

**Files:**
- Modify: `apps/api-server/src/templates/dto/template-config.dto.ts`, `apps/api-server/src/templates/utils/config-validator.ts`, `apps/api-server/src/templates/template-blocks.spec.ts`
- Modify: `apps/web-invitation/src/utils/config-normalizer.ts` (+ its test), `apps/web-invitation/src/preview/preview-types.ts`
- Modify: `apps/web-admin/src/app/templates/utils/template-studio-model.ts`, `apps/web-admin/src/app/templates/utils/interaction-rules.ts` (+ tests)

**Interfaces:**
- Consumes: D1 `ElementInteraction` shape and its four validation places.
- Produces: `StudioBlockKind` includes `'popup'`; element field `startHidden?: boolean`; `ElementInteraction.action` includes `'openPopup' | 'toggleElements'` with `popupBlockId?: string` and `targetIds?: string[]`; helper `popupBlockIds(blocks): string[]` in web-admin and web-invitation (ids of non-hidden blocks with kind `popup`).

- [ ] **Step 1: Write failing tests** in each of the three test files, named as the rules below. API: `rejects a 6th popup block`, `rejects toggleElements with 11 targetIds`, `rejects targetIds with an invalid id`, `accepts openPopup with empty popupBlockId (unfinished)`, `accepts startHidden boolean and rejects a string`, `rejects popup with hidden true`. Normalizer: `drops openPopup whose popupBlockId is not a popup block`, `drops toggleElements with no valid targetIds`, `keeps startHidden only when revision is 2`, `forces popup block height to auto when unset`. Web-admin rules: `interactionErrors flags toggleElements with an invalid target id`, unfinished values stay non-blocking (same ruling as D1: empty values warn, wrong values block).
- [ ] **Step 2: Run the three suites; confirm the new tests fail.**
- [ ] **Step 3: Implement** the DTO fields (`@IsOptional @IsString @Matches` for `popupBlockId`, `@IsArray @ArrayMaxSize(10) @Matches each` for `targetIds`, `@IsBoolean` for `startHidden`, `popup` added to the block-kind `@IsIn`), the validator rules (popup count, popup not hidden/sticky), the normalizer (drop rules in the test names) and the web-admin model and rules. Follow the exact D1 patterns for `blockId`.
- [ ] **Step 4: Run all three suites and `tsc --noEmit` for api-server (`npx tsc --noEmit -p apps/api-server`), web-admin and web-invitation; expect green.**
- [ ] **Step 5: Commit** `feat(studio): popup block kind, startHidden and interaction fields (Fase D2)`.

---

### Task 2: Invitation runtime for popups, startHidden and the two actions

**Files:**
- Modify: `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx` (+ test), `interaction-handlers.ts` (+ test), `blocks.css`, `apps/web-invitation/src/renderers/themes/generic.tsx`
- Create: `apps/web-invitation/src/renderers/blocks/PopupSheet.tsx`

**Interfaces:**
- Consumes: Task 1 types and `popupBlockIds`.
- Produces: `PopupSheet` props `{ block: NormalizedBlock; open: boolean; onClose(): void; renderBlock(block): ReactNode }`; interaction runtime gains `openPopup(id: string, trigger: HTMLElement | null)` and `toggleElements(ids: string[])` injected into `runInteraction` like the other D1 effects; `BlocksRenderer` prop `hiddenElementIds: ReadonlySet<string>` (ids currently hidden at runtime, initialised from `startHidden`).

- [ ] **Step 1: Write failing tests**: `server HTML of a template without popups is unchanged` (snapshot against a fixture rendered with the D1 code path), `popup blocks are not rendered as flow sections`, `startHidden element renders with hidden and aria-hidden`, `toggleElements flips visibility for each target and ignores unknown ids`, `openPopup with unknown id is a no-op`, `openPopup closes the current popup first`, `Esc, backdrop click and close button call onClose`, `jumpToBlock ignores popup ids`, `reduced motion removes the sheet transition` (CSS text assertion like `motion.test.ts`).
- [ ] **Step 2: Run web-invitation tests; confirm the new ones fail.**
- [ ] **Step 3: Implement.** `BlocksRenderer` filters `popup` blocks out of `visible`; `PopupSheet` renders the fixed dialog (spec 6.2) around the existing block view, with focus move/return and scroll lock in an effect; `generic.tsx` holds `openPopupId` and `hiddenElementIds` state (initial from elements with `startHidden`, revision 2 only) and wires the two handlers; `blocks.css` gets the sheet styles in one commented block, with 180 ms fade disabled under `prefers-reduced-motion`. Toggling a shown element replays its enter animation when `enterTrigger !== 'off'`.
- [ ] **Step 4: Run web-invitation suite and `tsc --noEmit`; expect green.**
- [ ] **Step 5: Commit** `feat(invitation): popup sheet, start hidden and toggle actions (Fase D2)`.

---

### Task 3: Studio block list, canvas and Persiapan for popups

**Files:**
- Modify: `apps/web-admin/src/app/templates/components/studio/panel-blocks.tsx`, `block-list-rail.tsx`, `studio-stage.tsx` (only if the canvas needs the popup frame), `apps/web-admin/src/app/templates/utils/studio-blocks.ts`, `persiapan-checks.ts` (+ tests), `studio.css`

**Interfaces:**
- Consumes: Task 1 helpers.
- Produces: "Tambah bagian" offers "Popup" while fewer than 5 exist; popup rows show a "Popup" tag and sort after flow blocks; Persiapan warnings `Popup "<nama>" belum punya pembuka`, `Target tampil/sembunyi tidak ditemukan pada "<nama elemen>"`, `Elemen awal tersembunyi tanpa pemicu`.

- [ ] **Step 1: Write failing tests** for: `addBlock('popup') is refused at 5 popups`, `popup rows sort after flow blocks`, `duplicate section clones a popup with fresh ids and keeps the 5 limit`, `popupWarnings lists unopened popups, missing targets and orphan startHidden elements`.
- [ ] **Step 2: Run web-admin tests; confirm failures.**
- [ ] **Step 3: Implement** the block list and Persiapan logic with the same structure as `interactionWarnings`; stage shows the selected popup as a centred card over a dim backdrop using existing frame sizing.
- [ ] **Step 4: Run web-admin suite and `tsc --noEmit`; expect green.**
- [ ] **Step 5: Commit** `feat(admin): popup sections in the studio list, canvas and Persiapan (Fase D2)`.

---

### Task 4: Inspector fields, badge and Coba support

**Files:**
- Modify: `apps/web-admin/src/app/templates/components/studio/interaction-fields.tsx`, `interaction-model.ts` (+ tests), `studio-element-inspector.tsx` (Atur tab: "Awal tersembunyi"), `use-preview-bridge.ts`, `apps/web-invitation/src/preview/preview-protocol.ts`, the element badge in the stage overlay

**Interfaces:**
- Consumes: Tasks 1 to 3.
- Produces: action options "Buka popup" (select from `popupBlockIds`, empty state "Belum ada popup. Tambah bagian Popup dulu.") and "Tampilkan/sembunyikan elemen" (multi-select of all elements by name and section, max 10); Atur tab checkbox "Awal tersembunyi" with help text; badge "Awal tersembunyi" in the studio stage; Coba mode honours `startHidden` and runs both actions in the preview iframe.

- [ ] **Step 1: Write failing tests** for `interactionPatch` switching to and from the two actions (clears stale params), `legacy` untouched, and the model helper that lists toggle candidates (excludes the element itself? no: allowed; excludes `hidden` layers and popups' own close control).
- [ ] **Step 2: Run web-admin tests; confirm failures.**
- [ ] **Step 3: Implement** inspector sections and the Coba/preview payload handling; outside Coba the preview must still show `startHidden` elements.
- [ ] **Step 4: Run web-admin and web-invitation suites and `tsc --noEmit`; expect green.**
- [ ] **Step 5: Commit** `feat(admin): popup and toggle inspector fields, start-hidden badge, Coba support (Fase D2)`.

---

### Task 5: Paste, duplicate and regression guard

**Files:**
- Modify: `apps/web-admin/src/app/templates/utils/studio-clipboard.ts` (+ test), reducer duplicate paths as found

**Interfaces:**
- Produces: cross-template paste drops `openPopup` and `toggleElements` interactions (ids do not exist in the target), reporting them in `skippedLinks` like `jumpToBlock`; duplicating a section remaps `toggleElements.targetIds` and `startHidden` ids to the new element ids within the copy, and `openPopup` stays pointing at the same popup.

- [ ] **Step 1: Write failing tests** `cross-template paste drops openPopup and toggleElements` and `duplicate section remaps targetIds to cloned ids`.
- [ ] **Step 2 to 5:** run, implement, run all three suites, commit `fix(admin): paste and duplicate keep popup and toggle references sane (Fase D2)`.
