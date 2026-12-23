# Studio Fase E2 (Widget Bisa Ditata) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On revision 2 studio templates, each data widget (eventDetails, countdown, map, rsvp, guestQr, gift, wishes) can carry one optional `widgetStyle` (text, accent, background and border colour, border width, corner radius, font). It looks the same in the studio canvas and on the guest page.

**Architecture:** Widgets are ordinary block elements (`blocks[].elements[]`, `kind: 'widget'`, `widgetKey`), so `widgetStyle` is one nested object on the element, checked in the same four places as E1. `renderCanvasNode` (`case 'widget'` in `generic.tsx`) wraps a styled widget in `<div class="gt-ws gt-ws--…" style="--gt-ws-…">`. A new `widget-style.css` maps those variables onto each widget's existing classes and variables. Colours that are inline today are chosen in JSX. With no `widgetStyle` there is no wrapper, so the markup is byte-identical. The canvas is the same renderer in an iframe, so parity needs no extra code.

**Tech Stack:** NestJS + class-validator + Jest (api-server), Next 16 + React + `tsx --test` (web-admin, web-invitation), TypeScript strict.

**Spec:** `docs/superpowers/specs/2026-12-19-studio-fase-e-design.md`, sections 2, 3, 4 "E2", 5 (approach A) and 6. Closest precedent: `docs/superpowers/plans/2026-12-19-studio-fase-e1.md`.

## Global Constraints

- **Shape**, all fields optional:
  ```ts
  interface WidgetStyle {
    textColor?: string;        // #RRGGBB
    accentColor?: string;      // #RRGGBB
    backgroundColor?: string;  // #RRGGBB or #RRGGBBAA
    borderColor?: string;      // #RRGGBB or #RRGGBBAA
    borderWidthPx?: number;    // 0–20
    cornerRadiusPx?: number;   // 0–80
    fontFamily?: 'heading' | 'body' | 'INTER' | 'PLAYFAIR_DISPLAY' | 'LORA' | 'MONTSERRAT';
  }
  ```
- **Allowed only** on `kind: 'widget'` whose `widgetKey` is not `gallery` (legacy `rsvpQr` counts as rsvp and is allowed), in blocks mode at revision 2. Elsewhere the API and studio reject it and the normalizer drops it. This includes legacy `canvasElements`.
- **Absent = byte-identical.** `widgetStyle` absent, `{}`, or fully invalid renders no wrapper. No existing `__fixtures__/*.html` may change; exactly one new fixture is added.
- API and studio reject bad values. The normalizer clamps numbers and drops bad colours and fonts, field by field. No raw CSS from users.
- **Do not change the font list** (`renderers/fonts.ts`, `admin-fonts.ts`, the enums): it needs user approval (AGENTS.md).
- The one-widget-per-kind rule and the gallery's own style fields stay as they are.
- `apps/api-server/src/templates/utils/config-validator.ts` is **not valid UTF-8** (byte `0x96` near "72 px on revision 1") and uses CRLF. Do not use Edit/Write on it. Use a script that does `readFileSync(f, 'latin1')`, replaces an exact anchor that occurs once, and does `writeFileSync(f, s, 'latin1')`. Inserted text is ASCII with `\r\n`.
- UI copy is Indonesian. No `console.log`, new dependency or Prisma change. TypeScript strict.
- Never stage `apps/api-server/src/templates/template-versions.service.spec.ts` (unrelated local change). Always `git add` explicit paths.
- End each commit message with the executing session's own `Co-Authored-By` line.
- Baselines, measured 2026-12-23: api `src/templates` 402, web-admin 1105, web-invitation 639. No task may end with a failing test.

## Rulings on spec ambiguities

1. **Alpha.** Text and accent take 6 digits only: the button label colour is computed from the accent, which alpha would break. Background and border also take 8 digits. This matches the existing `color` and `bgColor` fields.
2. **What gets background, border and radius:** the widget's own cards, not the outer box. eventDetails: its section. countdown: each number box. map: the address card. rsvp: the form card. guestQr: the ticket card. gift: each bank card and the QRIS card. wishes: the form card, message cards and empty state.
3. **Accent** colours titles, icons, countdown numbers, badges and main buttons. Button label colour is derived (dark or white). **Text** colours everything else. With no accent, titles that would otherwise keep a theme colour inside a card follow the text colour.
4. **Never styled:** the white area behind QR codes (scanning), the downloaded ticket PNG, the QRIS zoom dialog's colours, form inputs and unselected RSVP choices (they keep their own background and text, so they stay readable), bank and QRIS logos, the table-number badge.
5. **Font** is a class, not a variable: `FONT_MAP` holds next/font class names, not family names. The wrapper gets the class and its descendants inherit it, including the account number.
6. **"Warna Elemen / Teks"** never affected widgets. It is hidden only where the new section shows (revision 2, not gallery), so there are not two text colours.

## Review Focus

1. **Unreadable buttons.** A pale accent (`#FFF3C4`) must not leave white text on the submit and download buttons; `#19382C` gets white. Test: Task 3 `on-accent text stays readable`.
2. **QR stops scanning.** A dark background must not reach the box behind either QR. Test: Task 3 `QR surfaces are never styled`.
3. **Widget with nothing to show.** A styled rsvp on a public link must still render nothing, not an empty styled wrapper. Test: Task 3 `a styled widget with no content renders nothing`.
4. **Leftover empty style.** Turning the last option off must remove `widgetStyle`, not save `{}`. "Kembalikan ke tema" clears it in one undo step. Tests: Task 2 `patchWidgetStyle`, Task 4 `reset`.
5. **Paste into a revision 1 template.** Pasting a styled widget must not make that template impossible to save. Test: Task 2 `preparePaste into revision 1 drops widgetStyle`.

---

### Task 1: API DTO and config-validator

**Files:**
- Modify: `apps/api-server/src/templates/dto/template-config.dto.ts` (new class before `CanvasElementDto`, property next to `interaction`)
- Modify (byte-preserving): `apps/api-server/src/templates/utils/config-validator.ts` (`validateLegacyCanvasElements`, element loop of `validateBlocks`)
- Test: `apps/api-server/src/templates/template-blocks.spec.ts` (new `describe('widget style (Fase E2)')`)

**Interfaces:**
- Produces: `export class WidgetStyleDto` with the seven fields, and `CanvasElementDto.widgetStyle?: WidgetStyleDto` decorated `@IsOptional() @ValidateNested() @Type(() => WidgetStyleDto)`, like `interaction`.

- [ ] **Step 1: Write failing tests.** Reuse `blocksConfig`, `el`, `toDto`, `dtoErrors`. Local helper `withWidget(widgetStyle, { revision = 2, widgetKey = 'rsvp', kind = 'widget' } = {})` puts one element in `blocks[1].elements`. "Accepted" means `dtoErrors` equals `[]` and `validateTemplateConfig(toDto(cfg))` does not throw.
  - `accepts every field at its bounds`: once with 0/0, once with 20/80, both with `textColor '#112233'`, `accentColor '#AABBCC'`, `backgroundColor '#11223380'`, `borderColor '#FFFFFF'`, `fontFamily 'LORA'`.
  - `accepts all styleable widgets` (`it.each`): eventDetails, countdown, map, rsvp, rsvpQr, guestQr, gift, wishes. Also accepts `{}`.
  - `rejects bad values` (`it.each`, DTO errors not empty): borderWidthPx -1, 21, NaN; cornerRadiusPx -1, 81; textColor `'#11223380'`, `'red'`; accentColor `'#abc'`; backgroundColor `'rgba(0,0,0,.5)'`; borderColor `'#1234567'`; fontFamily `'COMIC'`; unknown key `boxShadow: 'x'`.
  - `rejects the gallery and other kinds`: BadRequest `Element w1 can use widgetStyle only as a widget other than gallery`, for `widgetKey 'gallery'` and for a text element.
  - `rejects revision 1`: BadRequest `Element w1 can use widgetStyle only on revision 2`, for revision 1 and for an absent `renderRevision`.
  - `rejects a non-object`: `null` and `[]` give BadRequest `Element w1 has an invalid widgetStyle`.
  - `legacy canvas elements reject it`: BadRequest `Canvas element c1 cannot use widgetStyle`.
- [ ] **Step 2: Run** `cd apps/api-server && npx jest src/templates/template-blocks.spec.ts -t "Fase E2"`. Expected: FAIL.
- [ ] **Step 3: Implement.** DTO: `@Matches(/^#[0-9A-Fa-f]{6}$/)` for text and accent, `@Matches(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)` for background and border, `@IsNumber() @Min() @Max()` for numbers, `@IsIn` for the font. In the `validateBlocks` loop, when `el.widgetStyle !== undefined`, check in this order: revision, kind/gallery, object shape. Anchor the edit on `if (el.interaction !== undefined) {\r\n        validateInteraction(`.
- [ ] **Step 4: Verify the bytes.** `git diff --stat -- apps/api-server/src/templates/utils/config-validator.ts` shows insertions only (0 deletions).
- [ ] **Step 5: Run** `cd apps/api-server && npx jest src/templates && npx tsc --noEmit -p .`. Expected: green, more than 402 tests.
- [ ] **Step 6: Commit**
```bash
git add -- apps/api-server/src/templates/dto/template-config.dto.ts apps/api-server/src/templates/utils/config-validator.ts apps/api-server/src/templates/template-blocks.spec.ts
git commit -m "feat(api): widgetStyle on studio widgets (Fase E2)"
```

---

### Task 2: Studio model, rules and clipboard

**Files:**
- Modify: `apps/web-admin/src/app/templates/utils/template-studio-model.ts` (`WidgetStyle` exported before `CanvasElement`; `widgetStyle?: WidgetStyle` after `widgetKey`)
- Create: `apps/web-admin/src/app/templates/utils/widget-style.ts`, `widget-style.test.ts`
- Modify: `apps/web-admin/src/app/templates/utils/studio-blocks.ts` (`validateBlocks`, after the `textStyleErrors` line), `studio-blocks.test.ts`
- Modify: `apps/web-admin/src/app/templates/utils/studio-clipboard.ts` (`revision1Target` branch of `preparePaste`), `studio-clipboard.test.ts`

**Interfaces:**
- Produces, in `widget-style.ts`:
  - `WIDGET_STYLE_LIMITS = { borderWidth: { min: 0, max: 20, step: 1 }, cornerRadius: { min: 0, max: 80, step: 1 } } as const`
  - `isStyleableWidget(el: Pick<CanvasElement, 'kind' | 'widgetKey'>): boolean`
  - `widgetStyleErrors(el: CanvasElement, revision: 1 | 2): string[]`
  - `patchWidgetStyle(current: WidgetStyle | undefined, patch: Partial<WidgetStyle>): WidgetStyle | undefined`. Merges into a new object, drops `undefined` keys, and returns `undefined` when nothing is left.

- [ ] **Step 1: Write failing tests.**
  - `isStyleableWidget`: true for the seven kinds and `rsvpQr`; false for gallery, text, and a widget without a key.
  - `widgetStyleErrors accepts bounds and absent`: `[]` at 0/0, at 20/80, and with no `widgetStyle`.
  - `widgetStyleErrors messages`, one each, exact text with label `RSVP`:
    - `Gaya widget pada "RSVP" hanya untuk template revisi 2`
    - `Elemen "RSVP" tidak bisa memakai gaya widget` (text or gallery)
    - `Gaya widget pada "RSVP" tidak valid` (null or array)
    - `Warna teks widget pada "RSVP" tidak valid`, and the same form for `Warna aksen`, `Warna latar`, `Warna garis` (8 digits on text and accent is an error)
    - `Tebal garis widget pada "RSVP" harus 0–20 px` (21, NaN)
    - `Sudut widget pada "RSVP" harus 0–80 px` (81)
    - `Font widget pada "RSVP" tidak valid`
  - `patchWidgetStyle`: merges without mutating `current`; `patchWidgetStyle({ textColor: '#112233' }, { textColor: undefined })` is `undefined`; keeps `borderWidthPx: 0`.
  - `studio-blocks.test.ts`: `validateBlocks reports widget style errors (Fase E2)` (borderWidthPx 99 gives one error); a config without the field gives the same result as before.
  - `studio-clipboard.test.ts`: `copy/paste keeps widgetStyle` (serialize, parse, prepare into a revision 2 config without that widget); `preparePaste into revision 1 drops widgetStyle`.
- [ ] **Step 2: Run** `cd apps/web-admin && npx tsx --test src/app/templates/utils/widget-style.test.ts src/app/templates/utils/studio-blocks.test.ts src/app/templates/utils/studio-clipboard.test.ts`. Expected: FAIL (the keep-on-copy test may already pass; it is a regression guard).
- [ ] **Step 3: Implement** per Interfaces. In `preparePaste`, `delete cloned.widgetStyle` beside the `TEXT_STYLE_FIELDS` loop.
- [ ] **Step 4: Run** `cd apps/web-admin && npm test && npx tsc --noEmit -p .`. Expected: green, more than 1105 tests.
- [ ] **Step 5: Commit** the seven files above by path: `feat(studio): widgetStyle model, rules and paste (Fase E2)`.

---

### Task 3: Normalizer, renderer and CSS

**Files:**
- Modify: `apps/web-invitation/src/utils/config-normalizer.ts` (types; helper beside `textStyleFields`; spread after `widgetKey` in `normalizeBlockElement`; the legacy normalizer stays unchanged)
- Modify: `apps/web-invitation/src/preview/preview-types.ts` (element type)
- Create: `apps/web-invitation/src/renderers/blocks/widget-style.ts`, `widget-style.test.ts`, `widget-style.css`
- Modify: `apps/web-invitation/src/renderers/themes/generic.tsx` (`GiftSection`, `renderCanvasNode`, `renderEventDetails`, `renderLocation`, `renderCountdown`, `renderGift`, `renderWidget`; import the CSS after `./generic-theme.css`)
- Modify: `apps/web-invitation/src/components/wishes/wishes-section.module.css`, `apps/web-invitation/src/components/qris/QrisGiftCard.module.css`
- Test: `apps/web-invitation/src/utils/config-normalizer.test.ts`, `apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts`
- Create (generated): `apps/web-invitation/src/renderers/blocks/__fixtures__/blocks-e2-widget-style-rev2-public.html`

**Interfaces:**
- Produces:
  - `NormalizedWidgetStyle` (same shape as `WidgetStyle`), exported from `config-normalizer.ts`; `NormalizedCanvasElement.widgetStyle?`, present only when at least one field survives.
  - In `widget-style.ts`: `WIDGET_STYLE_LIMITS` (min/max only, imported by the normalizer), `readableOn(hex: string): '#1A1A1A' | '#FFFFFF'` (dark when `0.299r + 0.587g + 0.114b >= 140`, the `isDarkColor` threshold), and `widgetStyleProps(ws: NormalizedWidgetStyle, fontClass: string): { className: string; style: React.CSSProperties }`.

`widgetStyleProps` output, only for fields that are set:

| Field | Class | Variables |
|---|---|---|
| any | `gt-ws` | |
| textColor | `gt-ws--text` | `--gt-ws-text` |
| accentColor | `gt-ws--accent` | `--gt-ws-accent`, `--gt-ws-on-accent` |
| backgroundColor | `gt-ws--bg` | `--gt-ws-bg` |
| borderColor | `gt-ws--border-color` | `--gt-ws-border-color` |
| borderWidthPx | `gt-ws--border-width` | `--gt-ws-border-width` (`<n>px`) |
| cornerRadiusPx | `gt-ws--radius` | `--gt-ws-radius` (`<n>px`) |
| fontFamily | `gt-ws--font` + `fontClass` | |

- [ ] **Step 1: Write failing tests.**
  - `config-normalizer.test.ts`: `keeps a valid widgetStyle at revision 2`; `clamps numbers` (99 → 20, -5 → 0, radius 500 → 80); `drops bad fields but keeps good ones`; `all bad or {} gives no widgetStyle key`; `dropped on gallery, text and revision 1`; `rsvpQr keeps it`.
  - `widget-style.test.ts`:
    - `widgetStyleProps maps each field` per the table, and only that field's class and variables.
    - `on-accent text stays readable`: `readableOn('#FFF3C4')` is `'#1A1A1A'`; `readableOn('#19382C')` is `'#FFFFFF'`.
    - `every variable read in the CSS modules has a fallback`: neither module CSS file matches `/var\(\s*--gt-ws-[a-z-]+\s*\)/`.
    - `QR surfaces are never styled`: `widget-style.css` contains none of `qr-box`, `qrFrame`, `modal`.
    - `every rule is scoped`: each selector in `widget-style.css`, comments stripped, starts with `.gt-ws`.
  - `BlocksRenderer.test.ts`, `describe('widget style (Fase E2)')`. Render as a guest: `mode: 'PERSONAL'`, `uniqueCode: 'abc123'`, the guest and rsvp objects of the `legacy-full-preview` test, `event: { ...baseEvent, qrCheckInEnabled: true }`, `previewFocus` unset.
    - `matchFixture('blocks-e2-widget-style-rev2-public', …)`: one block with all seven widgets, each with every field set (`#112233`, `#C9A84C`, `#FFFFFF80`, `#445566`, 3, 24, `LORA`).
    - `no widgetStyle, {} and invalid give identical HTML` (three renders compared).
    - `revision 1 ignores widgetStyle` (compared with a render without it).
    - `inline colours follow the style`: eventDetails title and date have `color:#C9A84C` and the description `color:#112233`; the map card has `border-color:#445566`.
    - `only the styled widget changes`: style countdown only; eventDetails in the same block has no `gt-ws` ancestor and keeps `color:#7a1f3d`.
    - `a styled widget with no content renders nothing`: styled rsvp in PUBLIC mode gives no `gt-ws` and no `data-element-id` for it.
- [ ] **Step 2: Run** `cd apps/web-invitation && npx tsx --test src/utils/config-normalizer.test.ts src/renderers/blocks/widget-style.test.ts src/renderers/blocks/BlocksRenderer.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the TypeScript.**
  - Move the font lookup in `renderCanvasNode` to a local `fontClassFor(family)` and use it for text too (same result).
  - `case 'widget'`: call `renderWidget(el)`. Return `null` unchanged; return the node unchanged when `config.renderRevision !== 2` or there is no `widgetStyle`; otherwise wrap it in a `<div>` with `widgetStyleProps`.
  - The four render functions take an optional `ws?: NormalizedWidgetStyle`. Legacy section calls pass nothing. Inline colours become `ws?.accentColor ?? primaryColor` (titles, date, map icon), `ws?.textColor ?? secondaryColor` (event description), `ws?.textColor ?? textColor` (map text), `` ws?.borderColor ?? `${primaryColor}22` `` (map card). `GiftSection` gets the resolved `primaryColor`.
- [ ] **Step 4: Implement `widget-style.css`.** Prefix colour rules `.gt-ws.gt-ws--<field>` so they beat the variant classes whatever the load order. Put accent rules after text rules.
  - **Text:** `color` on `.gt-ws` itself. On `.card` (RSVP): `--rsvp-text`, `--rsvp-heading`, `--rsvp-choice-active-text`, and `color` on `.card .notice`. On `.qr-container`: `--qr-text`, `--qr-heading`, `--qr-inst-text`, `--qr-badge-text`. On `#wishes`: `--w-text-title`, `--w-text-body`. `color` on `.gt-gift__copy-btn:not(.gt-gift__copy-btn--copied)`.
  - **Accent:** `opacity: 1` on `.gt-section-title` and `.gt-location__icon`, so the chosen colour is not faded. `color` on `.gt-countdown__value`. `color` and `border-color` on the copy button (same `:not`). On `.card`: `--rsvp-heading`, `--rsvp-choice-active-border`, `--rsvp-choice-active-bg`, `--rsvp-btn-bg` = accent; `--rsvp-choice-active-text`, `--rsvp-btn-text` = on-accent; `--rsvp-btn-shadow: none`. On `.qr-container`: `--qr-heading`, `--qr-badge-text`, `--qr-badge-border`. On `.qr-container .qr-download-btn`: accent background and border, on-accent text, no shadow. On `#wishes`: `--w-eyebrow`, `--w-badge-text`, `--w-badge-border`, `--w-input-focus`, `--w-avatar-border`, `--w-btn-bg` = accent; `--w-btn-text` = on-accent; `--w-btn-shadow: none`.
  - **Background:** `background` on `.gt-event-details`, `.gt-countdown__box`, `.gt-location__card`, `.gt-gift__card`; `--rsvp-card-bg` on `.card`; `--qr-bg` on `.qr-container`; `--w-card-bg` and `--w-feed-bg` on `#wishes`.
  - **Border colour:** `border-color` on the same four classes; `--rsvp-card-border`, `--qr-border`, `--w-card-border`, `--w-feed-border`.
  - **Border width:** `border-width` on the same four classes, `.card` and `.qr-container`. `.gt-event-details` also needs `border-style: solid`, because it has no side borders today.
  - **Radius:** `border-radius` on those same six classes.
  - **Padding:** `.gt-event-details` gets `padding-inline: 1.25rem` when `--bg` or `--border-width` is present, so text does not touch the edge.
  - **Font:** `.gt-ws--font * { font-family: inherit !important; }`. Not on `.gt-ws--font` itself, which carries the font class.
- [ ] **Step 5: Edit the two CSS modules.** Their class names are hashed, so read the variables there, always with today's value as the fallback.
  - Wishes: `.formCard`, `.feedCard`, `.emptyState`: `border: var(--gt-ws-border-width, 1px) solid …` (`dashed` stays on `.emptyState`) and `border-radius: var(--gt-ws-radius, <today>)`, including the `max-width: 640px` override. `.title`, `.feedTitle`: `var(--gt-ws-accent, var(--w-text-title))`. `.charCount`, `.timeAgo`, `.emptyState`: `var(--gt-ws-text, var(--w-text-muted))`; leave the input placeholder alone. Alert colours: `var(--gt-ws-text, <today>)`.
  - QRIS, `.qrisCard` and `.themeRoyalVelvet` rules only (the one theme GenericTheme uses): radius, background, border width and colour, `color: var(--gt-ws-text, #f4dfb0)`. `.badgeRow` and `.actionBtn` colour: `var(--gt-ws-accent, var(--gt-ws-text, #f4dfb0))`. `.actionBtn:hover`: background `var(--gt-ws-accent, <today>)`, colour `var(--gt-ws-on-accent, #1a080c)`.
- [ ] **Step 6: Prove the modules are unchanged without the variables.** With a throwaway script in the scratchpad, replace every `var(--gt-ws-X, FALLBACK)` with `FALLBACK` (balanced parentheses, repeat until none are left) in both files and compare with `git show HEAD:<path>`. Expected: identical after normalising line endings.
- [ ] **Step 7: Generate the fixture:** `UPDATE_FIXTURES=1 npx tsx --test --test-name-pattern "Fase E2" src/renderers/blocks/BlocksRenderer.test.ts`. Then `git status --short src/renderers/blocks/__fixtures__` shows only `?? …/blocks-e2-widget-style-rev2-public.html`. Open it and check there are seven `gt-ws` wrappers.
- [ ] **Step 8: Run** `cd apps/web-invitation && npm test && npx tsc --noEmit -p .`. Expected: green, more than 639 tests.
- [ ] **Step 9: Commit** the files above by path: `feat(invitation): render widgetStyle on data widgets (Fase E2)`.

---

### Task 4: Inspector section "Gaya widget"

**Files:**
- Create: `apps/web-admin/src/app/templates/components/studio/widget-style-fields.tsx`
- Modify: `apps/web-admin/src/app/templates/components/studio-element-inspector.tsx` (Gaya tab, after `GalleryFields`; condition on the "Warna Elemen / Teks" field)
- Test: `apps/web-admin/src/app/templates/components/studio-element-inspector.test.ts`

**Interfaces:**
- Consumes: Task 2 (`WIDGET_STYLE_LIMITS`, `isStyleableWidget`, `patchWidgetStyle`); `Field`, `Slider`, `ColorBox`, `Toggle`, `hexOr` from `inspector-controls.tsx`; `splitHexAlpha`, `joinHexAlpha` from `utils/text-style.ts`.
- Produces: `WidgetStyleFields({ element, theme, onPatch }: { element: CanvasElement; theme: ThemeColors; onPatch: PatchFn })`. Hook-free, like `TextStyleFields`. Every change calls `onPatch({ widgetStyle: patchWidgetStyle(element.widgetStyle, …) }, mergeKey?)`.

Controls, in order, under the heading `Gaya widget`. The unset state means "follow the theme":

| Label | Control | Value when switched on | mergeKey |
|---|---|---|---|
| `Warna teks` | Toggle, then ColorBox | `theme.textColor` | `ws-text-<id>` |
| `Warna aksen` | Toggle, then ColorBox | `theme.primaryColor` | `ws-accent-<id>` |
| `Warna latar` | Toggle, then ColorBox | `#FFFFFF` | `ws-bg-<id>` |
| `Kekuatan latar` | Slider 0–100 %, only while latar is on | | `ws-bg-alpha-<id>` |
| `Warna garis` | Toggle, then ColorBox (keeps an existing alpha) | `theme.primaryColor` | `ws-border-<id>` |
| `Tebal garis` | Slider 0–20 px, shows `Ikut tema` and sits at 1 when unset | | `ws-width-<id>` |
| `Sudut membulat` | Slider 0–80 px, shows `Ikut tema` and sits at 16 when unset | | `ws-radius-<id>` |
| `Font` | select: `Ikut tema` (empty value) plus the six options and labels of the text Font select | | none |
| `Kembalikan ke tema` | `sx-linkbtn` button, only while `widgetStyle` is set | | none |

- [ ] **Step 1: Write failing tests.** Add `WidgetStyleFields` to `findSliders`' expandable types. A widget helper passes `config: { renderRevision, theme }`.
  - `rev 2 rsvp shows Gaya widget and hides Warna Elemen / Teks`.
  - `no Gaya widget on revision 1, gallery, text or without config`, and `Warna Elemen / Teks` still shows there.
  - `toggles write the theme colour and clear back to undefined`: on with no style patches `{ widgetStyle: { textColor: theme.textColor } }`; off as the only field patches `{ widgetStyle: undefined }`. Neither passes a mergeKey.
  - `changing one field keeps the others`: `{ textColor, borderWidthPx: 2 }` plus radius 30 gives all three.
  - `background colour change keeps alpha`: `#00000080` then `#ff0000` gives `#FF000080`; 100 % strength writes 6 digits.
  - `sliders and colours pass the merge keys of the table`.
  - `unset sliders read Ikut tema`, and set to 0 reads `0 px`.
  - `reset`: button absent without a style; with one, a click patches `{ widgetStyle: undefined }` with no mergeKey.
- [ ] **Step 2: Run** `cd apps/web-admin && npx tsx --test src/app/templates/components/studio-element-inspector.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Move the six `<option>` entries of the text Font select into one exported constant `FONT_FAMILY_OPTIONS` in `widget-style-fields.tsx` and use it in both selects (same order, values and labels). Render the section when `interactionsEditable && isStyleableWidget(element)`; hide the generic colour field under the same condition.
- [ ] **Step 4: Run** `cd apps/web-admin && npm test && npx tsc --noEmit -p .`. Expected: green, more than Task 2's count.
- [ ] **Step 5: Commit** the three files by path: `feat(studio): Gaya widget section in the inspector (Fase E2)`.

---

### Task 5: Final regression and on-screen check

**Files:** none (a fix goes back to the owning task's files, in its own commit).

- [ ] **Step 1: Run all suites and type checks.**
  - `cd apps/api-server && npx jest src/templates && npx tsc --noEmit -p .` → more than 402.
  - `cd apps/web-admin && npm test && npx tsc --noEmit -p .` → more than 1105.
  - `cd apps/web-invitation && npm test && npx tsc --noEmit -p .` → more than 639.
  - `git diff --name-status origin/main..HEAD -- '*__fixtures__*'` → one line, `A …/blocks-e2-widget-style-rev2-public.html`.
  - `git status --short` → only `template-versions.service.spec.ts`, unstaged.
- [ ] **Step 2: Check on screen, with screenshots.** Tests do not load CSS, so this step is the only proof that the colours land. On a revision 2 template holding all seven widgets:
  - For each widget, set a dark background, light text, gold accent, 3 px border, radius 24 and Lora. Every card, title, button and font changes, all text is readable, and other widgets do not move.
  - RSVP: both the selected and unselected choice are readable. Guest QR and QRIS: the area behind the code stays white; scan one with a phone or a decoder.
  - Set only a pale accent: button labels turn dark.
  - Drag one slider, then Ctrl+Z once: the whole drag is undone. "Kembalikan ke tema" restores the look from before.
  - Save and reload the studio: the style is still there. Open the guest page (personal link): it matches the canvas at 390 px and desktop width, with no console errors.
  - Open a revision 1 template: no "Gaya widget" section. Open one hand-made template that uses the shared wishes and QRIS components (Royal Velvet): it looks as before.
