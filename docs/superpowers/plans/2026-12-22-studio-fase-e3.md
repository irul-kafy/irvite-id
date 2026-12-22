# Studio Fase E3 (Detail Acara Bisa Dihapus) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In studio templates with `layoutMode: 'blocks'` and `renderRevision: 2`, the user can delete or hide the Detail Acara block (`kind: 'eventDetails'`) and its `eventDetails` widget, add both back later, and Persiapan shows a non-blocking warning when guests will see no event details.

**Architecture:** One predicate, `eventDetailsOptional(config)` (true only for blocks + revision 2), gates every place that protects Detail Acara today: the API `config-validator` sections check, the web-admin model (`removeBlock`, `updateBlock`, `canRemoveElement`, paste, the studio `validateTemplateSnapshot` sections check), the UI buttons, and the invitation normalizer's forced `hidden: false`. Revision 1 and legacy mode keep exactly today's rules, so published invitations and old templates do not change. The way back is two paths: re-adding the Detail Acara block seeds the widget when none exists, and a new "Detail acara" tile in Tambah adds the widget to any block (disabled while one exists, like the other singleton widgets). `config.sections` is left as it is in blocks mode. The studio never edits it there, and the blocks renderer never reads it.

**Tech Stack:** NestJS + Jest (api-server), Next 16 + React + `tsx --test` (web-admin, web-invitation), TypeScript strict.

**Spec:** `docs/superpowers/specs/2026-12-19-studio-fase-e-design.md`, section 3 (anti-goals), section 4 "E3", section 6. The E1 plan (`docs/superpowers/plans/2026-12-19-studio-fase-e1.md`) shows the test style and commands used here.

## Global Constraints

- **Revision 2 + blocks only.** `eventDetailsOptional(config) === (config.layoutMode === 'blocks' && config.renderRevision === 2)`. Every other config (revision 1 blocks, `renderRevision` absent, legacy mode) keeps today's behaviour byte for byte: the API still throws `The eventDetails section must be present` / `The eventDetails section must be enabled`, and the studio still refuses to delete or hide.
- Persiapan copy, verbatim: missing widget → `Belum ada detail acara`. Widget exists but guests never see it (element hidden or its block hidden) → `Detail acara disembunyikan dari tamu`. Both go in the existing non-blocking `warnings` list and never block saving or publishing.
- New Tambah tile: preset kind `'eventDetails'`, label `Detail acara`, widget key `'eventDetails'`, listed first in `DATA_PRESET_KINDS`.
- UI copy that goes away (revision 2 only): `Detail Acara tidak bisa dihapus`, `Detail Acara tidak bisa disembunyikan`. Revision 1 keeps showing them.
- Singleton rules stay: one `eventDetails` widget per config (`widgetsInUse`, API `Widget eventDetails can be used only once`). At most one `eventDetails` block (`addBlockAllowed`). `duplicateBlock` still turns a copied `eventDetails` block into `custom` and skips the in-use widget. `duplicateElementInBlock` still refuses widgets.
- **Existing fixtures stay byte-identical**: every file in `apps/web-invitation/src/renderers/blocks/__fixtures__/` except the one new fixture.
- `apps/api-server/src/templates/utils/config-validator.ts` is **not valid UTF-8** (line ~289 has a Windows-1252 en dash). The Edit tool refuses it. Change it with a byte-preserving script, for example `node -e` that reads it with `fs.readFileSync(p,'latin1')`, does an exact `String.replace` of the ASCII lines, asserts the replacement happened once, and writes it back with `'latin1'`. Then run `git diff --stat` on it and confirm only the intended lines changed.
- No Prisma change, no new dependency, no `console.log`, TypeScript strict.
- Never stage `apps/api-server/src/templates/template-versions.service.spec.ts` (unrelated local change). Always `git add` explicit paths.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Baselines before work: api `src/templates` 393, web-admin 1058, web-invitation 618. Each task ends with more tests than that and none failing.

## Review Focus

1. **Delete, then add back.** Revision 2: removing the Detail Acara block works. `addBlockAllowed(config,'eventDetails')` is then true. Adding it creates a block that holds one flow `eventDetails` widget. Adding it while the widget still lives in another block creates an empty block, because the singleton holds. Deleting only the widget leaves the block. The Tambah tile then adds the widget back. Tests: Task 2 `rev 2: delete and re-add Detail Acara block seeds the widget`, `rev 2: re-added block stays empty when the widget lives elsewhere`, `eventDetails preset creates a flow widget`.
2. **Undo/redo of the delete.** Block delete, widget delete and hide are each one undo step. Undo restores the same block id, its elements and its position. Redo removes it again. Test: Task 2 `rev 2: removeBlock eventDetails undo/redo`.
3. **Revision 1 still blocked.** The same actions on a revision-1 or no-revision config change nothing and add no history. The UI keeps the disabled buttons and old tooltips. The API still rejects missing or disabled sections. Tests: Task 1 `rev 1 and legacy still require eventDetails`, Task 2 `rev 1 keeps Detail Acara protected`, Task 3 `rev 1 keeps disabled buttons`.
4. **Paste/duplicate of the widget.** On a revision-2 target, pasting a copied `eventDetails` widget adds it when none exists and skips it when one exists. A revision-1 target always skips it, as today. Duplicating an `eventDetails` block still gives a `custom` copy without the widget. Tests: Task 2 `rev 2 paste restores a deleted eventDetails widget`, plus the existing duplicate tests staying green.
5. **Guest page without the block.** A revision-2 public page with no `eventDetails` widget renders without throwing and has no `gt-event-details`. Countdown (it reads `data.event`, not the widget) and RSVP still render. A hidden revision-2 Detail Acara block is left out of the public page and dimmed in preview. Scroll buttons, and a `jumpToBlock` pointing at the deleted block, do nothing and do not throw: `findScrollTargetBlockId` returns null, and `interactionWarnings` already reports `Ada elemen yang menuju bagian yang sudah dihapus`. Tests: Task 5 fixture plus `rev 2 page without Detail Acara keeps countdown and RSVP`, `hidden rev 2 Detail Acara block`, Task 4 `dangling jump to deleted Detail Acara still warns`.
6. **Save path.** Autosave of a revision-2 config with no `eventDetails` widget passes the studio `validateTemplateSnapshot` and the API. A revision-2 config whose `sections` has no `eventDetails`, or has it disabled, also passes. Tests: Task 1 `rev 2 blocks may omit or disable eventDetails section`, Task 2 `validateTemplateSnapshot accepts rev 2 without Detail Acara`.

---

### Task 1: API config-validator

**Files:**
- Modify: `apps/api-server/src/templates/utils/config-validator.ts` (`validateTemplateConfig`, lines ~374–408; byte-preserving edit, see Global Constraints)
- Test: `apps/api-server/src/templates/template-blocks.spec.ts` (new `describe('Detail Acara optional (Fase E3)')`, reusing `blocksConfig`, `el`, `toDto`, `dtoErrors`)

**Interfaces:**
- Produces: `validateTemplateConfig` skips the two eventDetails section checks when `config.layoutMode === 'blocks' && config.renderRevision === 2`. Duplicate id/order checks and the `Maximum 9 sections` check still run for every config.

- [ ] **Step 1: Write failing tests**
  - `rev 2 blocks may omit or disable eventDetails section`: `blocksConfig({ renderRevision: 2, sections: [] })`, then `sections: [{ id: 'eventDetails', enabled: false, order: 1, variant: 'default' }]`, then `sections: [{ id: 'greeting', enabled: true, order: 1, variant: 'default' }]`. Each has `dtoErrors(cfg)` equal to `[]` and `validateTemplateConfig(toDto(cfg))` not throwing.
  - `rev 2 blocks without an eventDetails block or widget pass`: `blocksConfig({ renderRevision: 2 })` with `blocks` set to the cover only, then to cover + a `custom` block holding a countdown widget (`el('w', { kind: 'widget', widgetKey: 'countdown', positionMode: 'flow' })`). Both pass.
  - `rev 1 and legacy still require eventDetails`: `blocksConfig({ sections: [] })` (no renderRevision) and `blocksConfig({ renderRevision: 1, sections: [] })` throw `The eventDetails section must be present`. With the section disabled they throw `The eventDetails section must be enabled`. The existing legacy tests in `utils/config-validator.spec.ts` ("should throw if eventDetails is missing/disabled") stay unchanged and green.
  - `rev 2 still rejects a second eventDetails widget`: two `eventDetails` widgets in two blocks throw `Widget eventDetails can be used only once`.
  - `rev 2 still rejects duplicate section ids and orders`: `sections: [{id:'greeting',order:1,...},{id:'greeting',order:2,...}]` throws `Duplicate section ID found: greeting`.

- [ ] **Step 2: Run** `cd apps/api-server && npx jest src/templates/template-blocks.spec.ts -t "Fase E3"`. Expected: the two rev-2 "pass" tests FAIL with `The eventDetails section must be present`.

- [ ] **Step 3: Implement.** In `validateTemplateConfig`, compute `const eventDetailsOptional = isBlocks && config.renderRevision === 2;` and wrap the two `throw` checks in `if (!eventDetailsOptional) { … }`. Leave the loop's duplicate checks as they are. Use the byte-preserving edit, then run `git diff -- apps/api-server/src/templates/utils/config-validator.ts`. Expected: only these lines change, and the en dash line is untouched.

- [ ] **Step 4: Run** `cd apps/api-server && npx jest src/templates`. Expected: all green, more than 393 tests.

- [ ] **Step 5: Commit**
```bash
git add -- apps/api-server/src/templates/utils/config-validator.ts apps/api-server/src/templates/template-blocks.spec.ts
git commit -m "feat(api): Detail Acara optional for revision 2 blocks (Fase E3)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Web-admin model rules

**Files:**
- Modify: `apps/web-admin/src/app/templates/utils/studio-blocks.ts` (new `eventDetailsOptional`; `removeBlock` ~229; `updateBlock` ~292)
- Modify: `apps/web-admin/src/app/templates/utils/studio-reducer.ts` (`canRemoveElement` ~311; `toggleHidden` ~569; `removeElement` ~594/599; `addBlock` ~463)
- Modify: `apps/web-admin/src/app/templates/utils/studio-clipboard.ts` (`preparePaste`, eventDetails skip ~205)
- Modify: `apps/web-admin/src/app/templates/utils/element-presets.ts` (`ElementPresetKind`, `DATA_PRESET_KINDS`, `ELEMENT_PRESET_LABELS`, `PRESET_WIDGET_KEY`)
- Modify: `apps/web-admin/src/app/templates/utils/template-studio-model.ts` (`validateTemplateSnapshot` sections check ~875)
- Modify: `apps/web-admin/src/app/templates/utils/studio-initial.ts` (doc comment above `createBlankStudioConfig` only: sections are kept for revision-1 compatibility, no longer required for revision 2)
- Test: `utils/studio-blocks.test.ts`, `utils/studio-reducer.test.ts`, `utils/studio-clipboard.test.ts` (create it if absent, else append), `utils/element-presets.test.ts` (append; create if absent), `utils/template-studio-model.test.ts` (append; create if absent)

**Interfaces:**
- Produces:
  - `export function eventDetailsOptional(config: Pick<TemplateConfigV1, 'layoutMode' | 'renderRevision'> | null | undefined): boolean` in `studio-blocks.ts`.
  - `export function canRemoveElement(element: Pick<CanvasElement, 'kind' | 'widgetKey'>, eventDetailsIsOptional = false): boolean` in `studio-reducer.ts`. It returns true for every element when the flag is true. The default keeps today's answer for callers that do not pass it.
  - `removeBlock(config, blockId)`: the cover is always protected. `eventDetails` is protected only when `!eventDetailsOptional(config)`.
  - `updateBlock`: the forced `hidden` reset applies to `popup` always and to `eventDetails` only when `!eventDetailsOptional(config)`.
  - Reducer `addBlock` with `kind: 'eventDetails'`, when `eventDetailsOptional(config)` and `!widgetsInUse(config).has('eventDetails')`: the new block gets `createElementPreset('eventDetails', config.theme)` through `addElementToBlock`, in the same single commit (one undo step).
  - `addBlockAllowed` is unchanged: it is already true once no `eventDetails` block exists.
  - `preparePaste`: the `normalizedKey === 'eventDetails'` blanket skip applies only when `revision1Target`. The in-use check still applies everywhere.
  - Element preset `'eventDetails'` → `{ kind: 'widget', widgetKey: 'eventDetails', positionMode: 'flow', label: 'Detail acara', … }` through the existing widget branch of `createElementPreset`.
  - `validateTemplateSnapshot` skips the `Bagian Detail Acara wajib aktif` check when `eventDetailsOptional(snapshot.config)`.

- [ ] **Step 1: Write failing tests.** Use the existing helpers (`el`, `blk`, `run`, `find`, `ids`, `createStudioState`). Add `rev2(config)` = `{ ...config, renderRevision: 2 }`.
  - `eventDetailsOptional`: true only for `{layoutMode:'blocks', renderRevision:2}`. False for revision 1, for revision undefined, for legacy with revision 2, and for null/undefined.
  - `removeBlock` on rev 2 removes the `eventDetails` block, and the cover is still protected. On rev 1 the existing `removeBlock protects cover and eventDetails` test stays green unchanged.
  - `updateBlock` on rev 2 sets `hidden: true` on `eventDetails` and still refuses `hidden: true` on a popup. On rev 1 the existing `updateBlock cannot hide eventDetails` test stays green.
  - `canRemoveElement`: for an eventDetails widget, `canRemoveElement(w)` is false, `canRemoveElement(w, false)` is false, and `canRemoveElement(w, true)` is true.
  - `rev 2: removeBlock eventDetails undo/redo`: with `base()` made rev 2, run `removeBlock 'ev'`. Expect `ids` `['cover','b1']` and `past.length` 1. Undo gives `['cover','ev','b1']` with the same elements. Redo gives `['cover','b1']`.
  - `rev 2: delete and re-add Detail Acara block seeds the widget`: from a rev-2 config whose `ev` block holds the widget `w`, run `removeBlock 'ev'`. Then `addBlockAllowed(config,'eventDetails')` is true. `addBlock eventDetails` makes exactly one new `eventDetails` block with one element: `kind 'widget'`, `widgetKey 'eventDetails'`, `positionMode 'flow'`. `past.length` goes up by exactly 1 for the add. A second `addBlockAllowed` is false.
  - `rev 2: re-added block stays empty when the widget lives elsewhere`: the widget sits in `b1` (custom) and there is no `eventDetails` block. `addBlock eventDetails` makes a block with `elements` `[]`.
  - `rev 2: eventDetails widget can be removed (single, targeted, multi) and hidden`: `removeElement` with selection, `removeElement` with `elementId`, and multi-select with a text element all remove it. `toggleHidden` sets `hidden: true`. Undo restores it.
  - `rev 1 keeps Detail Acara protected`: the same actions on `base()` (no renderRevision) and on `{...base config, renderRevision: 1}` leave the config `===` unchanged and `past.length` 0. `addBlock eventDetails` on rev 1 without an `eventDetails` block adds an empty block (today's behaviour, no seeding).
  - `rev 2 paste restores a deleted eventDetails widget`: `preparePaste([w], rev2 config without widget, {offsetPx:16, crossTemplate:false}).elements` has length 1 with `widgetKey 'eventDetails'` and a new id. The same call on a rev-2 config that has the widget gives length 0 with `skippedWidgets` 1. On a rev-1 config without the widget it also gives length 0.
  - `eventDetails preset creates a flow widget`: `createElementPreset('eventDetails', theme)` has `kind 'widget'`, `widgetKey 'eventDetails'`, `positionMode 'flow'`, `width 390`, `label 'Detail acara'`. `DATA_PRESET_KINDS[0] === 'eventDetails'`. `PRESET_WIDGET_KEY.eventDetails === 'eventDetails'`. Update any existing test that asserts the exact `DATA_PRESET_KINDS` list.
  - `validateTemplateSnapshot accepts rev 2 without Detail Acara`: a rev-2 blocks snapshot (cover + custom, `sections: []`) has no error with message `Bagian Detail Acara wajib aktif`. The same snapshot with renderRevision 1 still has that error.

- [ ] **Step 2: Run** `cd apps/web-admin && npx tsx --test src/app/templates/utils/studio-blocks.test.ts src/app/templates/utils/studio-reducer.test.ts src/app/templates/utils/studio-clipboard.test.ts src/app/templates/utils/element-presets.test.ts src/app/templates/utils/template-studio-model.test.ts`. Expected: FAIL (missing export, protected actions still refused).

- [ ] **Step 3: Implement** the Interfaces above. In the reducer, compute `const optional = eventDetailsOptional(config)` once per case and pass it to every `canRemoveElement` call (lines ~569, ~594, ~599). Import `createElementPreset` from `./element-presets`. If that import makes a cycle, move nothing: build the widget inline with the same fields the preset uses, and say so in the commit message. Update the doc comments that call eventDetails "required content" so they say "required on revision 1".

- [ ] **Step 4: Run** `cd apps/web-admin && npm test`. Expected: all green, more than 1058 tests, and no existing eventDetails test edited except a `DATA_PRESET_KINDS` list assertion.

- [ ] **Step 5: Commit**
```bash
git add -- apps/web-admin/src/app/templates/utils/studio-blocks.ts apps/web-admin/src/app/templates/utils/studio-reducer.ts apps/web-admin/src/app/templates/utils/studio-clipboard.ts apps/web-admin/src/app/templates/utils/element-presets.ts apps/web-admin/src/app/templates/utils/template-studio-model.ts apps/web-admin/src/app/templates/utils/studio-initial.ts apps/web-admin/src/app/templates/utils/*.test.ts
git commit -m "feat(studio): Detail Acara deletable on revision 2 (model) (Fase E3)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Web-admin UI enabling

**Files:**
- Modify: `apps/web-admin/src/app/templates/components/studio/panel-blocks.tsx` (`isDetails` ~56 → `detailsLocked = isDetails && !eventDetailsOptional(config)`, used for the hide button ~117 and delete button ~166 and their titles)
- Modify: `apps/web-admin/src/app/templates/components/studio/block-inspector.tsx` (`isDetails` ~99 → same `detailsLocked`, "Sembunyikan bagian" toggle ~173)
- Modify: `apps/web-admin/src/app/templates/components/studio/panel-layers.tsx` (new prop; `canRemoveElement(fullEl, eventDetailsOptional)` ~201)
- Modify: `apps/web-admin/src/app/templates/components/studio/selection-toolbar.tsx` (new prop; ~189)
- Modify: `apps/web-admin/src/app/templates/components/studio-element-inspector.tsx` (~744: `canRemoveElement(element, eventDetailsOptional(config))`)
- Modify: `apps/web-admin/src/app/templates/components/studio/studio-shell.tsx` (pass the prop to `PanelLayers` ~837 and `SelectionToolbar` ~808)
- Test: `components/studio/panel-layers.test.ts` (append), new `components/studio/panel-blocks.test.ts` and `components/studio/block-inspector.test.ts` (copy the `next/font/google` stub header from `panel-layers.test.ts`), `components/studio-element-inspector.test.ts` (append)

**Interfaces:**
- Consumes: `eventDetailsOptional` (studio-blocks), `canRemoveElement(element, eventDetailsIsOptional)` (studio-reducer) from Task 2.
- Produces: `PanelLayersProps.eventDetailsOptional?: boolean` and `SelectionToolbarProps.eventDetailsOptional?: boolean`, both defaulting to `false`. studio-shell passes `eventDetailsOptional={eventDetailsOptional(config)}`.

- [ ] **Step 1: Write failing tests** (renderToStaticMarkup, regex on attributes as in `panel-layers.test.ts`).
  - `PanelBlocks rev 2 enables delete and hide of Detail Acara`: a rev-2 config with cover + `eventDetails` block labelled `Detail Acara`. The output has no `disabled=""` before `aria-label="Hapus Detail Acara"` or `aria-label="Sembunyikan Detail Acara"`, and no `tidak bisa dihapus` text. The cover's delete button stays disabled.
  - `PanelBlocks rev 1 keeps disabled buttons`: the same config without renderRevision has both buttons disabled and the titles `Detail Acara tidak bisa dihapus` / `Detail Acara tidak bisa disembunyikan`.
  - `BlockInspector rev 2 hide toggle enabled for Detail Acara`, and rev 1 disabled with the title `Detail Acara tidak bisa disembunyikan`. Find the toggle by its label `Sembunyikan bagian`.
  - `PanelLayers eventDetailsOptional enables hide and delete of the eventDetails widget`: with `eventDetailsOptional: true` there is no `disabled=""` before `aria-label="Sembunyikan Detail Acara"` or `aria-label="Hapus Detail Acara"`. Without the prop, the existing M2 assertions stay green.
  - `BlocksElementInspector rev 2 shows an enabled delete for the eventDetails widget`: render with a rev-2 `config` and assert that the delete control has no `disabled`. With a rev-1 config it is disabled, as today. Use the delete control's existing label in that file.

- [ ] **Step 2: Run** `cd apps/web-admin && npx tsx --test src/app/templates/components/studio/panel-blocks.test.ts src/app/templates/components/studio/block-inspector.test.ts src/app/templates/components/studio/panel-layers.test.ts src/app/templates/components/studio-element-inspector.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the files above. Titles for an unlocked Detail Acara are the normal ones (`Hapus bagian`, `Sembunyikan bagian` / `Tampilkan bagian`).

- [ ] **Step 4: Run** `cd apps/web-admin && npm test && npx tsc --noEmit -p .`. Expected: all green, no type errors.

- [ ] **Step 5: Verify on screen** (memory rule: verify visually). Start the studio. Open a revision-2 template, delete Detail Acara in Bagian, then press undo and redo. Add it back from "+ Bagian" and see the widget appear. Delete only the widget, then add it again from the Tambah tile "Detail acara". Hide the block and see "Disembunyikan" in preview. Open a revision-1 template and see the buttons still disabled.

- [ ] **Step 6: Commit**
```bash
git add -- apps/web-admin/src/app/templates/components/studio/panel-blocks.tsx apps/web-admin/src/app/templates/components/studio/block-inspector.tsx apps/web-admin/src/app/templates/components/studio/panel-layers.tsx apps/web-admin/src/app/templates/components/studio/selection-toolbar.tsx apps/web-admin/src/app/templates/components/studio-element-inspector.tsx apps/web-admin/src/app/templates/components/studio/studio-shell.tsx apps/web-admin/src/app/templates/components/studio/panel-blocks.test.ts apps/web-admin/src/app/templates/components/studio/block-inspector.test.ts apps/web-admin/src/app/templates/components/studio/panel-layers.test.ts apps/web-admin/src/app/templates/components/studio-element-inspector.test.ts
git commit -m "feat(studio): enable Detail Acara delete/hide buttons on revision 2 (Fase E3)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Persiapan warning

**Files:**
- Modify: `apps/web-admin/src/app/templates/utils/persiapan-checks.ts` (new export)
- Modify: `apps/web-admin/src/app/templates/components/studio-persiapan-panel.tsx` (~99: append to `warnings`)
- Test: `apps/web-admin/src/app/templates/utils/persiapan-checks.test.ts`

**Interfaces:**
- Produces: `export function eventDetailsWarnings(config: TemplateConfigV1): string[]`. It returns `[]` when `config.blocks` is absent (legacy) or when some `eventDetails` widget (`kind 'widget'`, `widgetKey 'eventDetails'`) is not hidden and sits in a non-hidden block. It returns `['Detail acara disembunyikan dari tamu']` when one exists but every one is hidden (element or block). It returns `['Belum ada detail acara']` when none exists. The panel uses `const warnings = [...eventDetailsWarnings(c), ...interactionWarnings(c), ...popupWarnings(c)]`.

- [ ] **Step 1: Write failing tests**
  - `eventDetailsWarnings: missing widget` → `['Belum ada detail acara']` (cover + custom, rev 2).
  - `eventDetailsWarnings: widget present` → `[]`. This also holds when it sits in a `custom` block rather than an `eventDetails` block, and when it is in a popup.
  - `eventDetailsWarnings: hidden widget or hidden block` → `['Detail acara disembunyikan dari tamu']` for each case.
  - `eventDetailsWarnings: legacy config without blocks` → `[]`.
  - `eventDetailsWarnings: empty Detail Acara block` (the block kind exists, no widget) → `['Belum ada detail acara']`.
  - `dangling jump to deleted Detail Acara still warns`: a button with `interaction: { action: 'jumpToBlock', blockId: 'ev' }` and no block `ev`. `interactionWarnings` includes `Ada elemen yang menuju bagian yang sudah dihapus`. This pins the existing behaviour.

- [ ] **Step 2: Run** `cd apps/web-admin && npx tsx --test src/app/templates/utils/persiapan-checks.test.ts`. Expected: FAIL (missing export).

- [ ] **Step 3: Implement** `eventDetailsWarnings` and wire it into the panel. It is warning-level only. Do not touch `foundationChecks`, the readiness percentage, or any save/publish gate.

- [ ] **Step 4: Run** `cd apps/web-admin && npm test`. Expected: all green. Then **verify on screen**: on a rev-2 template with Detail Acara deleted, the Persiapan panel shows `Belum ada detail acara` under the warnings and the publish button stays enabled.

- [ ] **Step 5: Commit**
```bash
git add -- apps/web-admin/src/app/templates/utils/persiapan-checks.ts apps/web-admin/src/app/templates/utils/persiapan-checks.test.ts apps/web-admin/src/app/templates/components/studio-persiapan-panel.tsx
git commit -m "feat(studio): Persiapan warns when there is no Detail Acara (Fase E3)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Invitation normalizer and renderer without Detail Acara, final regression

**Files:**
- Modify: `apps/web-invitation/src/utils/config-normalizer.ts` (`normalizeBlocks` `build`, line ~764)
- Test: `apps/web-invitation/src/utils/config-normalizer.test.ts`, `apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts` (new `describe('Detail Acara optional (Fase E3)')`)
- Create: `apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-e3-no-details-rev2-public.html` (generated with `UPDATE_FIXTURES=1`)

**Interfaces:**
- Produces: block `hidden` = `false` for `cover` and `popup` always, and for `eventDetails` only when `revision !== 2`. Otherwise it is `Boolean(src.hidden)`. Sections normalization is unchanged: it still re-adds an enabled `eventDetails` section, which the blocks branch of `GenericTheme` never reads (`isBlocksLayout` returns before the section loop and the auto-nav).

- [ ] **Step 1: Write failing tests**
  - Normalizer `rev 2 keeps a hidden eventDetails block hidden`: the same input as `blocks config is normalized with defaults` plus `renderRevision: 2` gives `c.blocks[1].hidden === true`. The existing rev-1 assertion (`// eventDetails is never hidden`) stays unchanged.
  - Normalizer `rev 2 config without eventDetails block or widget`: a cover + custom block with a countdown widget, and `sections: [{ id: 'greeting', enabled: true, order: 1, variant: 'default' }]`. The output has 2 blocks, no element with `widgetKey 'eventDetails'`, and no block of kind `eventDetails` (nothing is re-inserted into `blocks`).
  - Renderer `server HTML of a revision 2 page without Detail Acara`: `matchFixture('blocks-e3-no-details-rev2-public', renderPage(cfg([coverBlock, { id: 'cd', kind: 'countdown', label: 'Hitung', elements: [{ ...textEl('wc'), kind: 'widget', widgetKey: 'countdown' }] }, { id: 'rv', kind: 'rsvp', label: 'RSVP', elements: [{ ...textEl('wr'), kind: 'widget', widgetKey: 'rsvp' }] }], 2)))`. Use the `cfg`/`renderPage` helpers defined like the D2 describe, with `sections` set to `[]` in that config.
  - Renderer `rev 2 page without Detail Acara keeps countdown and RSVP`: public HTML has no `gt-event-details` and matches `/gt-countdown/`. Preview HTML (`isPreview: true`) matches `/gt-rsvp/`.
  - Renderer `hidden rev 2 Detail Acara block`: an `eventDetails` block with `hidden: true` holding the widget, rev 2. Public HTML has no `data-block-id="ev"` and no `gt-event-details`. Preview `blockHtml(prev,'ev')` matches `/Disembunyikan/`. The same config at rev 1 renders the block in public (today's behaviour).
  - `findScrollTargetBlockId` with no rsvp or location block and no matching widget returns `null` (add it to `button-actions.test.ts` if it is not already covered).

- [ ] **Step 2: Run** `cd apps/web-invitation && npx tsx --test src/utils/config-normalizer.test.ts src/renderers/blocks/BlocksRenderer.test.ts src/renderers/blocks/button-actions.test.ts`. Expected: FAIL. The rev-2 hidden test fails and the new fixture is reported missing.

- [ ] **Step 3: Implement** the one-line `hidden` change. Generate the fixture: `cd apps/web-invitation && UPDATE_FIXTURES=1 npx tsx --test src/renderers/blocks/BlocksRenderer.test.ts`. Then run `git status --short apps/web-invitation/src/renderers/blocks/__fixtures__`. Expected: only `?? …/blocks-e3-no-details-rev2-public.html`. Open it and check that it has `gt-countdown`, no `gt-event-details`, and no `Detail`. If any existing fixture shows `M`, revert it (`git checkout -- <file>`) and fix the code instead.

- [ ] **Step 4: Final regression**
  - `cd apps/api-server && npx jest src/templates` → green, more than 393 tests.
  - `cd apps/web-admin && npm test && npx tsc --noEmit -p .` → green, more than 1058 tests.
  - `cd apps/web-invitation && npm test && npx tsc --noEmit -p .` → green, more than 618 tests.
  - `git status --short -- '**/__fixtures__/*'` → no modified existing fixtures. `git status --short` → `template-versions.service.spec.ts` still unstaged and modified, nothing else stray.
  - On screen: preview a rev-2 template with Detail Acara deleted as a guest page. Countdown and RSVP work, and a cover-open button and scroll buttons do not throw (check the console).

- [ ] **Step 5: Commit**
```bash
git add -- apps/web-invitation/src/utils/config-normalizer.ts apps/web-invitation/src/utils/config-normalizer.test.ts apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts apps/web-invitation/src/renderers/blocks/button-actions.test.ts apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-e3-no-details-rev2-public.html
git commit -m "feat(invitation): honor hidden Detail Acara on revision 2, page without it (Fase E3)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```
