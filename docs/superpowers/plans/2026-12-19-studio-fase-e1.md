# Studio Fase E1 (Kontrol Teks Lengkap) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Text elements in studio templates get letter spacing, line height, case transform, underline/strike, a custom shadow, a wider size range (8–160 px) and a font weight control, rendered identically in the studio canvas and the public invitation.

**Architecture:** Eight new optional fields on the text element plus a revision-aware `fontSizePx` range, validated with the same rules in four places (API DTO + `config-validator`, web-admin model + `validateBlocks`, web-invitation normalizer + preview types). The invitation turns them into inline CSS through one pure helper (`textStyleCss`) used by `generic.tsx`; the studio canvas is the same renderer in an iframe, so parity means the drag/resize clamps and the height estimate follow the same limits. Absent fields add nothing to the markup, and revision 1 ignores them.

**Tech Stack:** NestJS + class-validator + Jest (api-server), Next 16 + React + `tsx --test` (web-admin, web-invitation), TypeScript strict.

**Spec:** `docs/superpowers/specs/2026-12-19-studio-fase-e-design.md`, section 4 "E1" and section 6. D1/D2 plans (`2026-12-19-studio-fase-d1.md`, `-d2.md`) show the four-place pattern every task follows.

## Global Constraints

- Scope is E1 only. **Do not change the font list** (`renderers/fonts.ts`, `admin-fonts.ts`, the `fontFamily` enums): it needs user approval (AGENTS.md).
- New fields, all optional, on `kind: 'text'` only:
  - `letterSpacingPx`: number from -5 to 40 (UI step 0.5)
  - `lineHeight`: number from 0.8 to 3 (UI step 0.05; the renderer default stays 1.35)
  - `textTransform`: `'none' | 'uppercase' | 'lowercase' | 'capitalize'`
  - `textDecoration`: `'none' | 'underline' | 'line-through'`
  - `textShadowColor`: `#RRGGBB` or `#RRGGBBAA`, regex `^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$`
  - `textShadowX`, `textShadowY`: numbers from -50 to 50
  - `textShadowBlur`: number from 0 to 80
- `fontSizePx`: 8–160 for blocks elements at revision 2. It stays 10–72 for revision 1 blocks and for legacy `canvasElements`.
- **Revision 2 only.** Revision 1 never renders the new fields. Legacy `canvasElements` reject them at the API.
- **Absent = byte-identical.** Every existing `__fixtures__/*.html` stays unchanged. The value `'none'` for transform or decoration also emits nothing.
- **Shadow rule:** a custom shadow renders only when `textShadowColor` is valid and `textEffect` is `'none'` or absent. Any preset `textEffect` wins, and the inline `text-shadow` is then omitted, because an inline style would beat the `[data-text-effect]` CSS. When the color is set but X/Y/blur are missing, the defaults are X 0, Y 2, blur 8.
- **Rules everywhere:** numbers must be finite and in range. A new field on a non-text element is an error in the API and the studio and is dropped by the normalizer. Out-of-range numbers are rejected by the API and studio and clamped by the normalizer, like the other fields. No raw CSS from users.
- Indonesian UI labels: `Jarak huruf`, `Tinggi baris`, `Huruf` (Normal / BESAR / kecil / Kapital), `Garis` (Tidak ada / Garis bawah / Coret), `Bayangan` (toggle + `Warna bayangan`, `Kekuatan bayangan`, `Geser mendatar`, `Geser tegak`, `Blur`), `Tebal` (Normal / Sedang / Semi tebal / Tebal).
- No `console.log`, no new dependencies, no Prisma change, TypeScript strict.
- Never stage `apps/api-server/src/templates/template-versions.service.spec.ts` (it has an unrelated local change). Always `git add` explicit paths.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Baseline test counts before work: api `src/templates` about 372, web-admin 1032, web-invitation 593. Each task ends with more tests than this and none failing.

## Review Focus

1. **Extreme values.** At fontSizePx 160 with letterSpacing 40, lineHeight 3 and shadow 50/50/80, nothing throws. At fontSizePx 8 with lineHeight 0.8 and letterSpacing -5, too. The values 8, 160, -5, 40, 0.8 and 3 are accepted, and 7.9, 160.1, -5.5, 40.5, 0.79, 3.01 and NaN are rejected in the API and studio and clamped by the normalizer. Tests: Task 1 boundary tests, Task 2 `textStyleErrors` tests, Task 3 normalizer clamp test.
2. **Text with line breaks.** `"Baris satu\nBaris dua"` with `uppercase` + lineHeight 2 keeps the newline in the output and the markup unchanged apart from the style. No `white-space` change: today's wrapping behaviour stays. Test: Task 3 `line breaks survive text transform`.
3. **Revision 1 untouched.** A rev-1 blocks config carrying all eight fields and fontSizePx 120 renders the same as without them, with fontSizePx clamped to 72, and the studio hides the new controls. Tests: Task 3 `revision 1 ignores text style fields`, Task 2 inspector `rev 1 hides new text controls`.
4. **Shadow precedence.** With `textEffect: 'neon'` plus a custom shadow, `data-text-effect="neon"` is present and there is no inline `text-shadow`. With `textEffect: 'none'` or absent, the inline shadow is present. A color set without X/Y/blur uses 0/2/8. Tests: Task 3 `preset text effect wins over custom shadow`, `custom shadow defaults`.
5. **Alpha colors.** `#00000080` round-trips through the API, normalizer and inspector. Changing the RGB in the color box keeps the alpha byte, and changing the strength slider keeps the RGB. 100% strength writes 6-digit `#RRGGBB`. Tests: Task 2 `splitHexAlpha / joinHexAlpha`, `color change keeps alpha`.
6. **Undo merging for sliders.** A slider drag is one undo step. Each slider passes a stable mergeKey (`letter-<id>`, `line-<id>`, `shadow-x-<id>`, `shadow-y-<id>`, `shadow-blur-<id>`, `shadow-alpha-<id>`, `shadow-color-<id>`), the same pattern as the enter-motion sliders (`enter-delay-<id>`). Chip and toggle clicks pass no mergeKey. Test: Task 2 `text style sliders pass stable merge keys`.

---

### Task 1: API DTO and config-validator

**Files:**
- Modify: `apps/api-server/src/templates/dto/template-config.dto.ts` (`CanvasElementDto`, text fields near lines 627–661)
- Modify: `apps/api-server/src/templates/utils/config-validator.ts` (`validateLegacyCanvasElements`, element loop in `validateBlocks`)
- Test: `apps/api-server/src/templates/template-blocks.spec.ts` (new `describe('text style fields (Fase E1)')`)

**Interfaces:**
- Produces: the eight DTO properties named in Global Constraints. `fontSizePx` becomes `@Min(8) @Max(160)`. `export const TEXT_STYLE_FIELDS = ['letterSpacingPx','lineHeight','textTransform','textDecoration','textShadowColor','textShadowX','textShadowY','textShadowBlur'] as const` in `config-validator.ts`.

- [ ] **Step 1: Write failing tests.** Use the same `plainToInstance` + `validateSync` + `validateTemplateConfig` helpers the file already uses. Tests:
  - `accepts every text style field at its bounds`: run twice, once with letterSpacingPx -5, lineHeight 0.8, X -50, Y -50, blur 0, fontSizePx 8, and once with 40, 3, 50, 50, 80, 160. Both runs use textTransform `'capitalize'`, textDecoration `'line-through'` and textShadowColor `'#00000080'`.
  - `rejects out-of-range text style numbers` (table): letterSpacingPx -5.5 and 40.5; lineHeight 0.79 and 3.01; textShadowX 51; textShadowY -51; textShadowBlur -1 and 81; fontSizePx 7 and 161. Each is a DTO error.
  - `rejects bad enums and colors`: textTransform `'small-caps'`, textDecoration `'overline'`, textShadowColor `'#000'`, `'rgba(0,0,0,.5)'` and `'#0000008'`.
  - `rejects text style fields on non-text elements`: a button with `letterSpacingPx: 1` gives BadRequest `Element <id> can use letterSpacingPx only as text`.
  - `legacy canvas elements reject text style fields and keep the 10–72 size`: `canvasElements[0].lineHeight = 1.5` gives BadRequest `Canvas element <id> cannot use lineHeight`. `fontSizePx: 100` on a legacy canvas element gives BadRequest `Canvas element <id> font size must be 10–72 px`.
  - `config without the new fields validates exactly as before`: reuse an existing passing blocks fixture and expect no throw.
- [ ] **Step 2: Run** `cd apps/api-server && npx jest src/templates/template-blocks.spec.ts -t "Fase E1"`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - DTO: use `@IsOptional @IsNumber @Min @Max` for the numbers, `@IsIn` for the enums, and `@IsString @Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)` for the color.
  - Validator: in `validateBlocks`, for `el.kind !== 'text'`, throw on the first `TEXT_STYLE_FIELDS` key that is not `undefined`. In `validateLegacyCanvasElements`, throw on any `TEXT_STYLE_FIELDS` key and on `fontSizePx` outside 10–72.
- [ ] **Step 4: Run** `npx jest src/templates` (expect about 372 + new, all PASS) and `npx tsc --noEmit -p apps/api-server` from the repo root (expect no errors).
- [ ] **Step 5: Commit**

```bash
git add -- apps/api-server/src/templates/dto/template-config.dto.ts apps/api-server/src/templates/utils/config-validator.ts apps/api-server/src/templates/template-blocks.spec.ts
git commit -m "feat(api): text style fields for studio text elements (Fase E1)" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Web-admin model, rules and inspector controls

**Files:**
- Modify: `apps/web-admin/src/app/templates/utils/template-studio-model.ts` (`CanvasElement`, after `textEffect`, line ~222)
- Create: `apps/web-admin/src/app/templates/utils/text-style.ts` + `text-style.test.ts`
- Modify: `apps/web-admin/src/app/templates/utils/studio-blocks.ts` (`validateBlocks` element loop) + `studio-blocks.test.ts`
- Create: `apps/web-admin/src/app/templates/components/studio/text-style-fields.tsx`
- Modify: `apps/web-admin/src/app/templates/components/studio-element-inspector.tsx` (Gaya tab text section, lines ~392–456) + `studio-element-inspector.test.ts`

**Interfaces:**
- Consumes: the Task 1 field names and ranges (copied, not imported across apps).
- Produces:
  - In `text-style.ts`:
    - `TEXT_STYLE_FIELDS` (same list as Task 1).
    - `TEXT_STYLE_LIMITS = { letterSpacing: {min:-5,max:40,step:0.5,def:0}, lineHeight: {min:0.8,max:3,step:0.05,def:1.35}, shadowOffset: {min:-50,max:50,step:1}, shadowBlur: {min:0,max:80,step:1} } as const`.
    - `TEXT_SHADOW_DEFAULT = { textShadowColor: '#00000059', textShadowX: 0, textShadowY: 2, textShadowBlur: 8 } as const`.
    - `fontSizeRange(revision: 1 | 2): { min: number; max: number }`, which returns `{8,160}` for 2 and `{10,72}` for 1.
    - `textStyleErrors(el: CanvasElement, revision: 1 | 2): string[]`.
    - `splitHexAlpha(hex: string): { rgb: string; alphaPct: number }`.
    - `joinHexAlpha(rgb: string, alphaPct: number): string`.
  - In `text-style-fields.tsx`: `TextStyleFields({ element, onPatch }: { element: CanvasElement; onPatch: ElementPatchFn })`. It is hook-free so the test can expand it like `PhotoStyleFields`.

- [ ] **Step 1: Write failing tests.**
  - `text-style.test.ts`:
    - `fontSizeRange per revision`.
    - `textStyleErrors accepts bounds and absent fields` (an empty array for an element with no new fields).
    - `textStyleErrors flags each out-of-range field`: letterSpacingPx 40.5 gives `Jarak huruf pada "<label>" harus -5–40 px`. lineHeight 3.01 gives `Tinggi baris pada "<label>" harus 0,8–3`. Shadow X 51, blur 81, a bad color `'#000'`, NaN and fontSizePx 161 at rev 2 each give one message. fontSizePx 100 at rev 1 is flagged.
    - `textStyleErrors flags text style fields on a button`.
    - `splitHexAlpha / joinHexAlpha`: `'#11223380'` gives `{ rgb: '#112233', alphaPct: 50 }`. `'#112233'` gives alphaPct 100. `joinHexAlpha('#112233', 100)` gives `'#112233'`. `joinHexAlpha('#112233', 35)` gives `'#11223359'` (uppercase hex, `round(pct*255/100)`).
  - `studio-blocks.test.ts`: `validateBlocks reports text style errors` (lineHeight 5 on a text element gives one error) and `validateBlocks unchanged for configs without text style fields`.
  - `studio-element-inspector.test.ts`, rendering `ElementTabBody` tab `'gaya'` with `config: { renderRevision: 2 }`:
    - `rev 2 text shows Jarak huruf, Tinggi baris, Huruf, Garis, Bayangan, Tebal`.
    - `rev 1 hides new text controls but keeps Tebal`.
    - `button shows no text style controls`.
    - `size slider range is 8–160 on rev 2 and 10–72 on rev 1`.
    - `text style sliders pass stable merge keys`: find the `Slider`s inside the expanded `TextStyleFields`, call `onChange` and assert the mergeKey list from Review Focus 6.
    - `Bayangan toggle on writes TEXT_SHADOW_DEFAULT, off writes the four fields as undefined in one patch`.
    - `color change keeps alpha`: element `textShadowColor '#00000080'`, ColorBox onChange `'#ff0000'` gives patch `'#FF000080'` (case-insensitive compare).
    - `chips patch without mergeKey`.
- [ ] **Step 2: Run** `cd apps/web-admin && npx tsx --test src/app/templates/utils/text-style.test.ts src/app/templates/utils/studio-blocks.test.ts src/app/templates/components/studio-element-inspector.test.ts`. Expected: FAIL (module missing or new assertions).
- [ ] **Step 3: Implement.**
  - Add the eight optional fields to `CanvasElement` with range doc comments.
  - Write `text-style.ts`.
  - In `validateBlocks`, push `...textStyleErrors(e, config.renderRevision === 2 ? 2 : 1)`.
  - Build `TextStyleFields` from the existing `Slider`, `ChipRow`, `ColorBox` and `Toggle` in `studio/inspector-controls.tsx`. Sliders show `?? def` when the field is absent. Choosing `'none'` in Huruf or Garis patches `undefined`, so the saved config stays minimal. The shadow sub-controls appear only while the toggle is on.
  - In the inspector text section:
    - Replace the hard-coded `min={10} max={56}` size range with `fontSizeRange(rev)`.
    - Add a `Tebal` `ChipRow` (`normal|medium|semibold|bold` → Normal / Sedang / Semi tebal / Tebal) for `kind === 'text'` on both revisions. The field already exists and already renders.
    - Render `<TextStyleFields>` only when `kind === 'text' && interactionsEditable` (the existing `config?.renderRevision === 2` flag at line ~207).
- [ ] **Step 4: Run** `cd apps/web-admin && npm test` (expect 1032 + new, 0 fail) and `npx tsc --noEmit -p apps/web-admin` (no errors).
- [ ] **Step 5: Commit** the files above by path: `feat(studio): text style controls in the inspector (Fase E1)` with the trailer.

---

### Task 3: Invitation normalizer, preview types, renderer and fixture

**Files:**
- Modify: `apps/web-invitation/src/utils/config-normalizer.ts` (`NormalizedBlockElement` type ~line 190, `normalizeBlockElement` ~line 633). Leave the legacy `canvasElements` normalizer (~line 975) unchanged.
- Modify: `apps/web-invitation/src/preview/preview-types.ts` (element type ~line 196)
- Create: `apps/web-invitation/src/renderers/blocks/text-style.ts` + `text-style.test.ts`
- Modify: `apps/web-invitation/src/renderers/themes/generic.tsx` (`renderCanvasNode`, `case 'text'`, lines ~1165–1188)
- Test: `apps/web-invitation/src/utils/config-normalizer.test.ts`, `apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts`
- Create: `apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-e1-text-rev2-public.html` (generated)

**Interfaces:**
- Consumes: the field names and ranges from Global Constraints.
- Produces:
  - In `renderers/blocks/text-style.ts`:
    - `TEXT_SHADOW_DEFAULT` (same values as Task 2).
    - `fontSizeLimits(revision: 1 | 2): { min: number; max: number }`.
    - `textStyleCss(el: NormalizedBlockElement, revision: 1 | 2): React.CSSProperties`. It returns only the keys that apply: `letterSpacing: '<n>px'`, `lineHeight: <n>`, `textTransform` (not for `'none'`), `textDecoration` (`'underline' | 'line-through'`, not for `'none'`), and `textShadow: '<x>px <y>px <blur>px <color>'` only when revision is 2, the color is valid and `el.textEffect === 'none'`. It returns `{}` for revision 1.
  - `NormalizedBlockElement` gains the eight optional fields.

- [ ] **Step 1: Write failing tests.**
  - `config-normalizer.test.ts`:
    - `keeps valid text style fields at revision 2`.
    - `clamps text style numbers into range` (letterSpacingPx 99 → 40, lineHeight 0.1 → 0.8, blur 500 → 80, X -99 → -50).
    - `drops invalid enums and colors`.
    - `drops text style fields on non-text elements`.
    - `revision 1 ignores text style fields`: none of the keys are present, and fontSizePx 120 → 72.
    - `revision 2 font size range is 8–160`: 4 → 8, 200 → 160, 120 stays.
    - `absent fields add no keys` (`Object.keys` of a normalized plain text element equals today's list).
  - `text-style.test.ts`:
    - `empty element gives {}`.
    - `maps each field to CSS`.
    - `preset text effect wins over custom shadow` (`textEffect 'neon'` → no `textShadow` key).
    - `custom shadow defaults` (color only → `'0px 2px 8px #00000059'`-style string with the given color).
    - `revision 1 gives {}`.
  - `BlocksRenderer.test.ts`, new `describe('text style (Fase E1)')`:
    - `existing fixtures unchanged`: re-run the existing `matchFixture` calls with no edits.
    - `matchFixture('blocks-e1-text-rev2-public', …)` for a rev-2 page with one text element carrying all eight fields and fontSizePx 120.
    - `line breaks survive text transform`: text `'Baris satu\nBaris dua'`, uppercase, lineHeight 2. The HTML contains `Baris satu\nBaris dua` and `text-transform:uppercase;line-height:2`.
    - `neon text has data-text-effect and no inline text-shadow`.
    - `rev 1 config with the fields renders the same HTML as without them` (compare two renders).
- [ ] **Step 2: Run** `cd apps/web-invitation && npx tsx --test src/utils/config-normalizer.test.ts src/renderers/blocks/text-style.test.ts src/renderers/blocks/BlocksRenderer.test.ts`. Expected: FAIL. The new fixture is reported missing.
- [ ] **Step 3: Implement.**
  - Normalizer: add a helper `textStyleFields(item, kind, revision)` that returns `{}` unless `revision === 2 && kind === 'text'`. Use `optClamp` for the numbers, `optOneOf` for the enums and `hexAlphaOrUndef` for the color, and add a key only when its value is defined. Spread it into `normalizeBlockElement` next to `startHidden`. Change `fontSizePx` to `clampNum(item.fontSizePx, fontSizeLimits(revision).min, fontSizeLimits(revision).max, 16)`. Import the limits from `renderers/blocks/text-style.ts`, or keep the constants in the normalizer and re-export them; either way there is one source of truth.
  - Preview types: add the eight optional fields.
  - `generic.tsx` `case 'text'`: spread `...textStyleCss(el, config.renderRevision === 2 ? 2 : 1)` after the existing keys, so a set `lineHeight` replaces `1.35`. Absent fields produce no keys, so the markup is identical.
- [ ] **Step 4: Generate only the new fixture and verify the old ones did not move.**
  - Run `UPDATE_FIXTURES=1 npx tsx --test --test-name-pattern "Fase E1" src/renderers/blocks/BlocksRenderer.test.ts`.
  - Then run `git status --short apps/web-invitation/src/renderers/blocks/__fixtures__`. Expected: only `?? …/blocks-e1-text-rev2-public.html`.
  - Open the file and check the inline style values by eye.
- [ ] **Step 5: Run** `npm test` in web-invitation (expect 593 + new, 0 fail) and `npx tsc --noEmit -p apps/web-invitation`.
- [ ] **Step 6: Commit** the files above plus the new fixture by path: `feat(invitation): render text style fields (Fase E1)` with the trailer.

---

### Task 4: Studio canvas parity, copy/paste/duplicate, final regression

**Files:**
- Modify: `apps/web-invitation/src/renderers/blocks/InteractiveBlockElementBox.tsx`: replace `MIN_FONT_SIZE_PX = 10` / `MAX_FONT_SIZE_PX = 72` (lines 33–34) with `fontSizeLimits(revision)`, and pass `revision: 1 | 2` from `BlocksRenderer` (`config.renderRevision`) through its props.
- Modify: `apps/web-admin/src/app/templates/components/studio/use-preview-bridge.ts` line ~95: clamp `fontSizePx` to 8–160. The iframe already enforces the per-revision range, and the API rejects anything outside it. Update `use-preview-bridge.test.ts`.
- Modify: `apps/web-admin/src/app/templates/utils/multi-geometry.ts` line ~40: the text fallback height becomes `Math.max(24, Math.round(fontSize * (el.lineHeight ?? 1.4)))`. When the field is absent the result is the same as today. Update `multi-geometry.test.ts`.
- Test: `apps/web-admin/src/app/templates/utils/studio-clipboard.test.ts`, `studio-blocks.test.ts`, `studio-reducer.test.ts`, `apps/web-invitation/src/renderers/blocks/drag-math.test.ts` (or whichever existing test covers text corner resize)

**Interfaces:**
- Consumes: `fontSizeLimits` (Task 3) and the `CanvasElement` fields (Task 2).
- Produces: no new public API.

- [ ] **Step 1: Write failing tests.**
  - `copy/paste keeps text style fields`: `serializeClipboardElements` → `parseClipboardElements` → `preparePastedElements` keeps all eight fields with the same values.
  - `duplicateElementInBlock keeps text style fields`.
  - `multi-duplicate keeps text style fields` (the reducer `duplicateElement` with two selected text elements).
  - `bridge clamps fontSizePx to 8–160` (7 → 8, 200 → 160, 120 stays).
  - `text resize clamps to the revision range`: rev 2 reaches 160, rev 1 stops at 72.
  - `text fallback height uses lineHeight` (fontSizePx 20 + lineHeight 2 → 40; no lineHeight → 28).
- [ ] **Step 2: Run** the touched suites and confirm the new tests fail. The copy and duplicate tests may already pass because both use object spread. Keep them as regression guards and note that in the commit body.
- [ ] **Step 3: Implement** the clamp, prop and estimate changes listed under Files.
- [ ] **Step 4: Full regression.**
  - `cd apps/api-server && npx jest src/templates`.
  - `cd apps/web-admin && npm test`.
  - `cd apps/web-invitation && npm test`.
  - `npx tsc --noEmit` for all three apps.
  - Expected: all green, counts at or above the baseline plus the new tests.
  - Also run `git status --short -- '**/__fixtures__/*.html'`. Expected: no modified existing fixtures.
- [ ] **Step 5: Visual check (required before PR).** Start the studio (web-admin + web-invitation dev). On a rev-2 template:
  - Set each control and confirm the canvas updates live.
  - Drag one slider and press Ctrl+Z once to confirm it undoes the whole drag.
  - Set a preset effect plus a custom shadow and confirm the preset shows.
  - Resize text to 160 px by the corner handle.
  - Copy/paste and duplicate the element.
  - Open the public preview and confirm it matches.
  - Open a rev-1 template and confirm the new controls are hidden.
- [ ] **Step 6: Commit** the touched files by path: `feat(studio): text style parity on canvas, copy and duplicate (Fase E1)` with the trailer.
