# Studio Fase D1 (Aksi klik dan gaya tekan) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any non-widget element in the studio can carry one click action and a press style; the published invitation runs them; old buttons behave exactly as before.

**Architecture:** One `interaction` object per element, validated in four places (API DTO + config-validator, web-admin model + validator, web-invitation normalizer + preview protocol), same as `groupId` and `libraryKey`. At runtime a generic wrapper in `BlocksRenderer` wraps any element that has an interaction; the action itself runs in `generic.tsx` (it owns event data, toast, cover and lightbox). The studio canvas stays inert except in a temporary "Coba" mode.

**Tech Stack:** NestJS + class-validator + Jest (api-server); Next 16 + React + `tsx --test` (web-admin, web-invitation). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-19-studio-fase-d1-design.md` (parent: `docs/superpowers/specs/2026-12-13-studio-kelompok-1-design.md`, section 8 Fase D).

## Global Constraints

- UI text is Indonesian. No `console.log` in production code. TypeScript strict. Prisma untouched (no migration in D1).
- Allowed actions: `openInvitation`, `jumpToBlock`, `openLink`, `whatsapp`, `maps`, `copyText`, `zoomPhoto`, `addToCalendar`. Press: `none|shrink|brighten|shadow`. Effect: `none|shake|pulse|spin|bounce`.
- Limits: `url` 500, `message` 500, `query` 200, `text` 500 (min 1), `phone` raw 6..25 chars of `[0-9+()\-\s]` (digits after normalizing 8..15), `blockId` matches `^[a-zA-Z0-9_-]{1,80}$`.
- `openLink` accepts only `https:`. Never `javascript:`, `data:`, `http:`, or protocol-relative.
- `zoomPhoto` only on `photoFrame`. No `interaction` on `widget` elements. No `interaction` on legacy `canvasElements` (blocks mode only).
- Phone starting `0` becomes `62...`. Invalid or unknown interaction in the normalizer is dropped silently (never throws). The API rejects invalid ones with `BadRequestException`.
- Template `renderRevision` 1 never gets new actions or press styles. `buttonAction` is still read; if an element has `interaction`, it wins.
- `prefers-reduced-motion`: `shake|pulse|spin|bounce|shrink` do not animate; `brighten` and `shadow` still apply.
- Never stage `apps/api-server/src/templates/template-versions.service.spec.ts` (user's uncommitted edits).
- Work branch: `feat/studio-fase-d1`. Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. `url` = `javascript:alert(1)`, `data:text/html,x`, `http://x.com`, `//evil.com`, `https://` + spaces: rejected by API, never run by the runtime. (Task 1, 2)
2. A revision 1 template and an old `buttonAction` button, opened and saved untouched: same markup and behaviour as today. (Task 2, 3)
3. Rotated 45°, flipped, grouped, or overlapped elements: the click lands on the topmost element and the press effect follows the element box. (Task 3)
4. `copyText` with emoji and newlines; `whatsapp` with `+62 812-3456`, `0812...`, or empty phone; `maps` with empty query. (Task 2)
5. 16 full blocks with many interactions stay under `maxConfigBytesBlocks` (262144) and over-limit gives a clear Indonesian message, not a silent fail. (Task 1, 4)

---

## File Structure

| File | Responsibility |
|---|---|
| `apps/api-server/src/templates/dto/template-config.dto.ts` | `ElementInteractionDto` + `interaction?` on the block element DTO |
| `apps/api-server/src/templates/utils/config-validator.ts` | cross-field rules (kind, params) |
| `apps/web-invitation/src/utils/config-normalizer.ts` | `NormalizedInteraction`, `normalizeInteraction` |
| `apps/web-invitation/src/renderers/blocks/interaction-actions.ts` (new) | pure helpers: URLs, phone, ICS, legacy mapping, press classes |
| `apps/web-invitation/src/renderers/blocks/InteractiveElement.tsx` (new) | the generic click/keyboard/press wrapper |
| `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx`, `blocks.css`, `themes/generic.tsx` | wire wrapper, action handlers, Coba mode |
| `apps/web-invitation/src/preview/preview-protocol.ts`, `preview-types.ts`, `app/preview/template/page.tsx` | `interactionsLive` flag |
| `apps/web-admin/src/app/templates/utils/template-studio-model.ts`, `studio-blocks.ts`, `studio-clipboard.ts`, `persiapan-checks.ts` | model, validator, paste strip, readiness warnings |
| `apps/web-admin/src/app/templates/components/studio/interaction-fields.tsx` (new), `studio-element-inspector.tsx`, `studio-top-bar.tsx`, `studio-shell.tsx`, `use-preview-bridge.ts`, `studio.css` | inspector section, Coba button |

Shared shape (identical in all four places):

```ts
type InteractionAction = 'openInvitation' | 'jumpToBlock' | 'openLink' | 'whatsapp' | 'maps' | 'copyText' | 'zoomPhoto' | 'addToCalendar';
type PressStyle = 'none' | 'shrink' | 'brighten' | 'shadow';
type PressEffect = 'none' | 'shake' | 'pulse' | 'spin' | 'bounce';
interface ElementInteraction { action: InteractionAction; blockId?: string; url?: string; phone?: string; message?: string; query?: string; text?: string; press?: PressStyle; pressEffect?: PressEffect; }
```

---

### Task 1: API accepts and validates `interaction`

**Files:**
- Modify: `apps/api-server/src/templates/dto/template-config.dto.ts` (element DTO near `libraryKey`, line ~499)
- Modify: `apps/api-server/src/templates/utils/config-validator.ts` (block element loop, near the `libraryKey` rule)
- Test: `apps/api-server/src/templates/template-blocks.spec.ts`

**Interfaces:**
- Produces: `ElementInteractionDto` (class-validator, nested via `@ValidateNested` + `@Type`) and `interaction?: ElementInteractionDto` on the block element DTO; `config-validator` throws `BadRequestException` with messages containing `Element <id> ` for every rule below.

- [ ] **Step 1: Write failing tests** in `template-blocks.spec.ts`, following that file's existing helpers. Each asserts `BadRequestException` unless noted:
  - accepts `{action:'openLink', url:'https://example.com/a?b=1', press:'shrink', pressEffect:'bounce'}` on a `text` element.
  - rejects `url` of `javascript:alert(1)`, `data:text/html,x`, `http://x.com`, `//evil.com`, `https://a b.com`, and an `openLink` without `url`.
  - rejects `copyText` with empty `text`, `jumpToBlock` without `blockId` or with `blockId` `'a b'`, `whatsapp` with phone `'abc'`, unknown `action: 'toggleElements'`.
  - rejects `zoomPhoto` on a `text` element; accepts it on `photoFrame`.
  - rejects any `interaction` on a `widget` element, and on legacy `canvasElements` (message contains `cannot use interaction`).
  - rejects `text` of 501 chars and `url` of 501 chars.
- [ ] **Step 2:** Run `npm test -w api-server -- template-blocks`. Expected: new tests FAIL.
- [ ] **Step 3:** Add `ElementInteractionDto` (fields and limits from Global Constraints; `@IsIn` for action/press/pressEffect; `@IsOptional` on params) and the `interaction` field. In `config-validator.ts` add the per-action rules (required param per action, `https:` check via `new URL`, kind rules, widget and legacy rejection).
- [ ] **Step 4:** Run `npm test -w api-server -- template-blocks` then `npm test -w api-server`. Expected: all PASS (baseline 899 plus new).
- [ ] **Step 5: Commit** `feat(api): validate element interaction (Fase D1)`.

---

### Task 2: Runtime logic and normalizer (web-invitation, pure)

**Files:**
- Modify: `apps/web-invitation/src/utils/config-normalizer.ts` (element type near `libraryKey` line ~178; element builder near line ~518)
- Create: `apps/web-invitation/src/renderers/blocks/interaction-actions.ts`
- Test: `apps/web-invitation/src/renderers/blocks/interaction-actions.test.ts`, `apps/web-invitation/src/utils/config-normalizer.test.ts`

**Interfaces:**
- Produces in `config-normalizer.ts`: `export type NormalizedInteraction = ElementInteraction` (shape above) and `interaction?: NormalizedInteraction` on `NormalizedBlockElement`; `export function normalizeInteraction(raw: unknown, kind: string): NormalizedInteraction | undefined`.
- Produces in `interaction-actions.ts`:
  - `safeHttpsUrl(raw: string): string | null`
  - `normalizeWhatsappPhone(raw: string): string | null` (digits only; leading `0` → `62`; length 8..15)
  - `buildWhatsappUrl(phone: string, message?: string): string | null`
  - `buildMapsUrl(query: string): string`
  - `buildIcs(ev: { title: string; startIso: string | null; endIso?: string | null; location?: string; description?: string }): string | null` (null when `startIso` is null/invalid)
  - `legacyInteraction(buttonAction: string | undefined): ElementInteraction | null` (`open-cover` → `openInvitation`; scroll actions → `null`, they keep the old path)
  - `effectiveInteraction(el: { interaction?: ElementInteraction; buttonAction?: string }, revision: 1 | 2): ElementInteraction | null` (revision 1 → only legacy; `interaction` wins on revision 2)
  - `pressClassNames(i: ElementInteraction): string` (e.g. `'gt-press gt-press--shrink gt-pressfx--bounce'`)

- [ ] **Step 1: Write failing tests.**
  - `safeHttpsUrl('https://a.com/x')` returns it; `javascript:alert(1)`, `data:x`, `http://a.com`, `//a.com`, `https://a b`, `''` return `null`.
  - `normalizeWhatsappPhone`: `'+62 812-3456-7890'` → `'6281234567890'`; `'0812 3456 7890'` → `'6281234567890'`; `'12'` and `''` → `null`.
  - `buildWhatsappUrl('0812345678','Halo & selamat')` → `https://wa.me/62812345678?text=Halo%20%26%20selamat`; empty message omits `?text=`.
  - `buildMapsUrl('Gedung A, Bandung')` → `https://www.google.com/maps/search/?api=1&query=Gedung%20A%2C%20Bandung`.
  - `buildIcs`: output starts `BEGIN:VCALENDAR`, ends `END:VCALENDAR`, contains `SUMMARY:`, `DTSTART:` in `YYYYMMDDTHHMMSSZ`, escapes `,` `;` `\` and newlines in text; invalid date returns `null`.
  - `effectiveInteraction`: revision 1 with `interaction` set ignores it; revision 2 `interaction` beats `buttonAction`; legacy `open-cover` maps; `none` and scroll return `null`.
  - `normalizeInteraction`: drops unknown action, drops `zoomPhoto` on `text`, drops `interaction` on `widget`, drops `openLink` with bad URL, truncates over-long strings, keeps valid press fields, returns `undefined` for non-objects.
- [ ] **Step 2:** `npm test -w web-invitation`. Expected: new tests FAIL.
- [ ] **Step 3:** Implement the signatures above. ICS uses `\r\n` line endings, `UID` from a timestamp-free stable string, `PRODID:-//IRVITE//ID`.
- [ ] **Step 4:** `npm test -w web-invitation` and `npx tsc --noEmit -p apps/web-invitation`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(invitation): interaction normalizer and action helpers (Fase D1)`.

---

### Task 3: Run interactions in the invitation (wrapper, handlers, Coba flag)

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/InteractiveElement.tsx`
- Modify: `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx` (wrap around `ElementMotion`, line ~301), `apps/web-invitation/src/renderers/blocks/blocks.css`, `apps/web-invitation/src/renderers/themes/generic.tsx` (`case 'button'` line ~1032, `BlocksRenderer` props line ~1505, `editing` line ~914)
- Modify: `apps/web-invitation/src/preview/preview-protocol.ts`, `apps/web-invitation/src/preview/preview-types.ts`, `apps/web-invitation/src/app/preview/template/page.tsx`
- Test: `apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts` (markup tests), `apps/web-invitation/src/preview/preview-protocol.test.ts`

**Interfaces:**
- Consumes: Task 2 helpers and types.
- Produces: `BlocksRenderer` props `interactionsLive?: boolean` and `onInteraction?: (el: NormalizedBlockElement, interaction: ElementInteraction) => void`; preview payload field `interactionsLive?: boolean` (boolean only, otherwise stripped). `InteractiveElement` props `{ interaction: ElementInteraction; live: boolean; label: string; onTrigger(): void; children }`.

- [ ] **Step 1: Write failing tests.**
  - Markup: an element with interaction on revision 2 renders a wrapper with `role="button"`, `tabindex="0"`, `aria-label`, class `gt-press--shrink` when `press:'shrink'`; an element without interaction renders byte-identical markup to before; revision 1 with `interaction` renders no wrapper; a `<button>` element with `interaction` renders no nested `role="button"`.
  - `live=false` (studio preview, Coba off): wrapper not interactive (no `role`, no `tabindex`) so clicks only select.
  - Protocol: `parsePreviewMessage` keeps `interactionsLive: true`, strips `interactionsLive: 'yes'`.
  - Handler test (pure, in `interaction-actions.test.ts` or a new `invitation-actions.test.ts`): `jumpToBlock` with unknown id does nothing and does not throw.
- [ ] **Step 2:** `npm test -w web-invitation`. Expected: new tests FAIL.
- [ ] **Step 3:** Implement `InteractiveElement` (click, Enter/Space, `:focus-visible` outline, `pressEffect` runs once by adding a temporary class and removing it on `animationend`, honour reduced motion in CSS). In `BlocksRenderer` wrap only when `effectiveInteraction(el, renderRevision)` is non-null and the element is not a `widget`; `live = !isPreview || interactionsLive`. In `generic.tsx` implement `handleInteraction(el, interaction)` for all eight actions using: `onOpenCover`, `showToast`-equivalent for the invitation page (reuse the existing toast used by music), `GalleryLightbox` with one photo for `zoomPhoto` (resolve the element's image src as `case 'photoFrame'` does), event data for `addToCalendar` (title = couple title, start = first ceremony `startDateTime` else `event.eventDate`, location = venue + address) and for `maps` with empty query (venue + address). `copyText`: `navigator.clipboard.writeText` with `execCommand('copy')` fallback, toast `Tersalin` / `Tidak dapat menyalin`. `addToCalendar` without a date: toast `Tanggal acara belum diisi`. In `case 'button'`, skip the inner `onClick` when the element has `interaction` (the wrapper handles it). In Coba mode (`isPreview && interactionsLive`) pass `renderFreeElement` as `undefined` and `editing` false so nothing is selectable or draggable. Add `interactionsLive` to protocol sanitize, types, and `page.tsx` state (same pattern as `layoutLocked`). CSS: `.gt-press` (cursor pointer, `transition`), `.gt-press--shrink:active{transform:scale(.95)}`, `--brighten:active{filter:brightness(1.15)}`, `--shadow:active{box-shadow:...}`, `@keyframes` for the four effects, and a `@media (prefers-reduced-motion: reduce)` block as in Global Constraints.
- [ ] **Step 4:** `npm test -w web-invitation`, `npx tsc --noEmit -p apps/web-invitation`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(invitation): run element interactions and press styles (Fase D1)`.

---

### Task 4: web-admin model, validator, paste, readiness

**Files:**
- Modify: `apps/web-admin/src/app/templates/utils/template-studio-model.ts` (type near `libraryKey` line ~168), `studio-blocks.ts` (validator near line ~584), `studio-clipboard.ts` (`preparePaste`), `persiapan-checks.ts`, `apps/web-admin/src/app/templates/components/studio-persiapan-panel.tsx`
- Test: `template-studio-model` neighbours: `studio-blocks.test.ts`, `studio-clipboard.test.ts`, `persiapan-checks.test.ts`

**Interfaces:**
- Produces: `CanvasElement.interaction?: ElementInteraction` (shape above, exported type `ElementInteraction`); `validateBlocks` error strings in Indonesian for each invalid interaction (e.g. `Tautan "https://" tidak valid pada elemen "<label>"`); `interactionWarnings(config: TemplateConfigV1): string[]`.
- `preparePaste` result gains `skippedLinks: number` (count of removed `jumpToBlock` interactions when `crossTemplate`).

- [ ] **Step 1: Write failing tests.**
  - `studio-blocks.test.ts`: the same accept/reject matrix as Task 1 (javascript:, http:, `zoomPhoto` on text, interaction on widget, too long `text`) yields errors; duplicate-section keeps `jumpToBlock` pointing at the original block id.
  - `studio-clipboard.test.ts`: cross-template paste removes `interaction` when `action === 'jumpToBlock'` (element kept, `skippedLinks` = 1); same-template paste keeps it.
  - `persiapan-checks.test.ts`: `interactionWarnings` returns `Ada elemen yang menuju bagian yang sudah dihapus` when `jumpToBlock.blockId` matches no block; `Ada tautan WhatsApp tanpa nomor` for empty/invalid phone; `Ada tautan tanpa alamat` for empty `openLink` url; no warnings for a clean config.
- [ ] **Step 2:** `npm test -w web-admin`. Expected: new tests FAIL.
- [ ] **Step 3:** Implement. Show `interactionWarnings` in `studio-persiapan-panel.tsx` as warning rows (same visual style as the existing not-done items, but they do not block publishing).
- [ ] **Step 4:** `npm test -w web-admin`, `npx tsc --noEmit -p apps/web-admin`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(admin): interaction model, validation, paste and readiness (Fase D1)`.

---

### Task 5: Studio UI (inspector section and Coba mode)

**Files:**
- Create: `apps/web-admin/src/app/templates/components/studio/interaction-fields.tsx`
- Modify: `apps/web-admin/src/app/templates/components/studio-element-inspector.tsx` (replace the legacy `buttonAction` select at line ~350; add the section at the bottom of the "Gerak" tab), `components/studio/studio-top-bar.tsx`, `components/studio/studio-shell.tsx`, `components/studio/use-preview-bridge.ts`, `components/studio/studio.css`
- Test: `components/studio/interaction-fields.test.ts` (pure helpers), `components/studio/use-preview-bridge.test.ts`

**Interfaces:**
- Consumes: `ElementInteraction`, `interactionWarnings`, Task 3 payload field `interactionsLive`.
- Produces: `interactionPatch(current: ElementInteraction | undefined, change: Partial<ElementInteraction>): ElementInteraction | undefined` (setting action `'none'` returns `undefined`, clears params not used by the new action); `legacyButtonToInteraction(config: TemplateConfigV1, el: CanvasElement): ElementInteraction | undefined` (`open-cover` → `openInvitation`; `scroll-rsvp` / `scroll-map` → `jumpToBlock` with the first matching block id, same rule as `findScrollTargetBlockId`).

- [ ] **Step 1: Write failing tests.**
  - `interactionPatch`: switching `openLink` → `copyText` drops `url`, keeps `press`; `'none'` → `undefined`; press-only changes keep the action.
  - `legacyButtonToInteraction`: all three legacy values, and `none`/undefined → `undefined`.
  - Bridge: the message payload includes `interactionsLive: true` only while Coba is on.
- [ ] **Step 2:** `npm test -w web-admin`. Expected: FAIL.
- [ ] **Step 3:** Implement `interaction-fields.tsx`: action select (Indonesian labels: `Tidak ada aksi`, `Buka undangan`, `Lompat ke bagian`, `Buka tautan`, `Chat WhatsApp`, `Buka peta`, `Salin teks`, `Perbesar foto` (only for photo), `Tambah ke kalender`), params per action (`jumpToBlock` is a select of block labels), "Saat ditekan" select, "Efek" select, helper text per action. Button elements show `legacyButtonToInteraction` as their starting value and, on first edit, write `interaction` and clear `buttonAction`. Add the Coba toggle (`aria-pressed`) to the top bar; in `studio-shell.tsx` hold `tryMode` state, send it as `interactionsLive`, and while on show the hint `Mode coba: klik elemen untuk menjalankan aksinya.`; turning Coba off restores selection. Selecting nothing changes saved data in Coba mode.
- [ ] **Step 4:** `npm test -w web-admin`, `npx tsc --noEmit -p apps/web-admin`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(admin): interaction inspector section and Coba mode (Fase D1)`.

---

### Task 6: Verification (controller, not an implementer)

- [ ] Run full suites: `npm test -w api-server`, `npm test -w web-admin`, `npm test -w web-invitation`, `tsc --noEmit` for web-admin and web-invitation. Expected: all green, counts at or above baseline (api 899, web-admin 965, web-invitation 503).
- [ ] On screen (local studio, local API with `TEMPLATE_STUDIO_V2=true`): add a Teks, give it each action in turn, press Coba, click it; open the preview page and click again; check press styles, keyboard (Tab, Enter), a rotated element, a grouped element, a legacy button template unchanged, `javascript:` rejected with an Indonesian message on save.
- [ ] Independent whole-branch review (fresh reviewer, most capable model), then fix wave, then PR (base decided with the user).
