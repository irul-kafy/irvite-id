# Fase C1 Template Studio — Kerapian & Kenyamanan Implementation Plan

> **For agentic workers:** Kerjakan tugas berurutan 1 → 7 dengan TDD (tulis tes gagal → pastikan gagal → implementasi → jalankan suite penuh app yang tersentuh → review diff → commit). Semua pekerjaan hanya di worktree `irvite-fase-c1` pada branch `feat/studio-fase-c1`.

**Goal:** Menghadirkan alat kerapian dan kenyamanan editing di Template Studio (Fase C1): garis bantu & magnet 6 px (C1.1), pilih banyak (C1.2), ratakan & sebar (C1.3), grup satu tingkat via `groupId` (C1.4), salin-tempel antar bagian/template & duplikat bagian (C1.6), peringatan keluar batas di kotak seleksi (C1.7), dan kunci tampilan global (C1.10).

**Architecture:** Logika geometri (magnet, AABB rotasi/flip, keluar batas, marquee, ratakan, sebar) dan clipboard ditulis sebagai fungsi murni teruji di `apps/web-admin/src/app/templates/utils/` dan `apps/web-invitation/src/renderers/blocks/`. Field `groupId` disinkronkan di ketiga skema (API DTO/validator, `web-admin` model, `web-invitation` normalizer/preview-protocol). Interaksi langsung di kanvas HP (garis bantu, marquee, klik/dobel-klik grup, geser bersama, tanda keluar batas, kunci tampilan) berjalan di iframe `web-invitation` dan berkomunikasi lewat `postMessage` tervalidasi dengan `web-admin`.

**Tech Stack:** NestJS + Jest (`api-server`), Next.js 16 + `tsx --test` (`web-admin`, `web-invitation`), Playwright (`npm run test:visual`), tanpa dependensi baru dan tanpa perubahan skema Prisma.

**Spec:** `docs/superpowers/specs/2026-12-13-studio-kelompok-1-design.md` (§8 Fase C, §9 poin 3, §11 poin 4).

## Global Constraints

- **Ruang lingkup ketat C1:** hanya C1.1, C1.2, C1.3, C1.4, C1.6, C1.7 (tanda di kotak seleksi saja), dan C1.10. **Jangan sentuh** C.5 (panel lapisan), C.8 (pustaka hiasan), dan C.9 (simpan otomatis).
- **Elemen Ikut alur (`positionMode === 'flow'`):** magnet, garis bantu, ratakan, sebar, pilih-banyak berbasis posisi, dan grup **hanya untuk elemen Bebas (`free`)**. Elemen Ikut alur tidak ikut.
- **Template lama tanpa `groupId`:** harus tetap valid di semua validator dan tampil identik tanpa migrasi database.
- **Grup satu tingkat saja:** `groupId?: string` (pola `/^[a-zA-Z0-9_-]{1,80}$/`). Mengelompokkan ulang mengganti `groupId` menjadi satu ID datar (tidak ada grup bersarang).
- **File terlarang (PR #26 — JANGAN UBAH):**
  - `apps/web-admin/src/app/templates/utils/asset-upload.ts`
  - `apps/web-admin/src/app/templates/components/studio/use-studio-persistence.ts`
  - `apps/web-admin/src/app/templates/components/studio/use-video-assets.ts`
  - `apps/web-admin/src/app/templates/components/studio/use-image-assets.ts`
  - `apps/web-admin/src/app/templates/components/template-package-importer.tsx`
  - semua file di `apps/web-admin/src/app/api/templates/` dan `apps/web-admin/src/app/api/template-assets/`
  - di `apps/api-server`: `templates.service.ts`, `templates.controller.ts`, `staged-assets.*`, `upload-tickets.*`, `guards/upload-size.guard.ts`, `src/media/media-storage.service.ts`.
- Tidak ada dependensi baru, tidak ada perubahan Prisma, tidak ada `console.log` di kode produksi, TypeScript strict, dan semua teks UI berbahasa Indonesia.
- Jangan push/PR/merge tanpa izin user. Setiap commit diakhiri `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Elemen diputar (45° / 90°) dan dibalik (`flipX` / `flipY`):** magnet 6 px saat geser & resize, garis bantu, kotak seleksi marquee, ratakan, sebar, serta peringatan keluar batas wajib dihitung terhadap kotak pembatas visual (rotated AABB), bukan hanya `(x, y, width, height)` tanpa rotasi.
2. **Elemen Ikut alur (`flow`):** tidak pernah ikut terseleksi oleh seret kotak, tidak menjadi target magnet, tidak ikut diratakan/disebar, dan tidak ikut digrup.
3. **Template lama tanpa `groupId`:** lulus semua validator (API, web-admin, web-invitation, `preview-protocol.ts`) dan dirender identik.
4. **Kunci tampilan (`layoutLocked`):** mematikan geser, resize, putar, dan nudge panah untuk semua elemen, sementara pemilihan elemen serta edit isi/warna/gaya di panel kanan dan toolbar tetap bekerja.
5. **Duplikat bagian & salin-tempel lintas template:** widget singleton (`eventDetails`, `rsvp`, `guestQr`, `gift`, `wishes`, `map`, `countdown`, `gallery`) tidak pernah terduplikasi melanggar aturan unik; `groupId` di-remap ke ID baru sehingga salinan tidak tertaut ke grup lama.

---

### Task 1: Skema `groupId` & validator lintas 3 paket + protokol preview (C1.4)

**Files:**
- Modify:
  - `apps/api-server/src/templates/dto/template-config.dto.ts`
  - `apps/api-server/src/templates/utils/config-validator.ts`
  - `apps/api-server/src/templates/template-blocks.spec.ts`
  - `apps/web-admin/src/app/templates/utils/template-studio-model.ts`
  - `apps/web-admin/src/app/templates/utils/studio-blocks.test.ts`
  - `apps/web-invitation/src/preview/preview-types.ts`
  - `apps/web-invitation/src/utils/config-normalizer.ts`
  - `apps/web-invitation/src/preview/preview-protocol.ts`
  - `apps/web-invitation/src/preview/preview-protocol.test.ts`

**Interfaces:**
- `CanvasElement` / `NormalizedBlockElement` / `CanvasElementDto` menambah `groupId?: string` (opsional, pola `/^[a-zA-Z0-9_-]{1,80}$/`).
- `PreviewMessagePayload` di `preview-protocol.ts` menambah:
  - `selectedLayerIds?: string[]` (maks 40 ID valid)
  - `layoutLocked?: boolean`
- `parsePreviewMessage` memvalidasi `selectedLayerIds` (array ID valid maks 40) dan `layoutLocked` (boolean).

- [ ] **Step 1:** Tulis tes gagal di `template-blocks.spec.ts` (API menerima `groupId` valid, menolak `groupId` terlalu panjang / karakter tidak aman, menerima elemen lama tanpa `groupId`), `studio-blocks.test.ts`, dan `preview-protocol.test.ts` (`selectedLayerIds`, `layoutLocked`, `groupId` pada normalizer).
- [ ] **Step 2:** Jalankan tes dan pastikan gagal.
- [ ] **Step 3:** Implementasi perubahan skema & validator di 3 paket.
- [ ] **Step 4:** Jalankan `npx jest` (`api-server`), `npm test -w web-admin`, `npm test -w web-invitation`, serta `tsc --noEmit` masing-masing app.
- [ ] **Step 5:** Commit `feat(studio): validate element groupId across schemas and preview protocol`.

---

### Task 2: Geometri murni — magnet 6 px, garis bantu, AABB rotasi/flip, & peringatan keluar batas (C1.1, C1.7)

**Files:**
- Create:
  - `apps/web-admin/src/app/templates/utils/snap-geometry.ts`
  - `apps/web-admin/src/app/templates/utils/snap-geometry.test.ts`
  - `apps/web-invitation/src/renderers/blocks/snap-math.ts`
  - `apps/web-invitation/src/renderers/blocks/snap-math.test.ts`

**Interfaces:**
- `SNAP_THRESHOLD_PX = 6`
- `type BoxRect = { x: number; y: number; width: number; height: number; rotation?: number }`
- `type Aabb = { left: number; right: number; top: number; bottom: number; centerX: number; centerY: number; width: number; height: number }`
- `type SnapGuide = { axis: 'x' | 'y'; pos: number; start: number; end: number }`
- `rotatedBounds(rect: BoxRect): Aabb` — menghitung AABB presisi dari 4 sudut elemen yang diputar (`rotation` derajat; flip tidak mengubah AABB kotak).
- `snapMoveRect(rect: BoxRect, siblings: readonly BoxRect[], frame: { width: number; height: number | null }, opts?: { disabled?: boolean; threshold?: number }): { x: number; y: number; guides: SnapGuide[] }`
  - Target magnet: tepi & tengah bagian (`0`, `frame.width / 2`, `frame.width`, dan bila `frame.height !== null`: `0`, `frame.height / 2`, `frame.height`) serta tepi & tengah AABB elemen bebas lain (`siblings`).
  - Saat `opts.disabled` (tahan Alt), kembalikan posisi asli dengan `guides: []`.
- `snapResizeRect(base: BoxRect, next: BoxRect, handle: HandleId, siblings: readonly BoxRect[], frame: { width: number; height: number | null }, opts?: { disabled?: boolean; threshold?: number }): { rect: BoxRect; guides: SnapGuide[] }`
  - Memperhitungkan `rotation` (45°/90°) agar sisi AABB yang bergerak menempel ≤ 6 px ke target dan menampilkan garis bantu.
- `isOutOfBounds(rect: BoxRect, frameW: number, blockH: number | null): boolean`
  - `true` jika AABB rotasi melewati `left < 0`, `right > frameW`, `top < 0`, atau (`blockH !== null && bottom > blockH`).

- [ ] **Step 1:** Tulis tes gagal untuk rotasi 0°, 45°, 90°, snap ke tepi/tengah bagian & elemen lain (≤ 6 px menempel, 7 px tidak), Alt mematikan magnet, resize snap saat 0° & 45°/90°, dan `isOutOfBounds` saat elemen diputar 45° menyentuh tepi.
- [ ] **Step 2:** Jalankan tes dan pastikan gagal.
- [ ] **Step 3:** Implementasi `snap-geometry.ts` dan `snap-math.ts`.
- [ ] **Step 4:** Jalankan `npm test -w web-admin`, `npm test -w web-invitation`, dan `tsc`.
- [ ] **Step 5:** Commit `feat(studio): add rotation-aware snap guides and out-of-bounds geometry`.

---

### Task 3: Geometri murni — pilih banyak (marquee), ratakan, dan sebar merata (C1.2, C1.3)

**Files:**
- Create:
  - `apps/web-admin/src/app/templates/utils/multi-geometry.ts`
  - `apps/web-admin/src/app/templates/utils/multi-geometry.test.ts`

**Interfaces:**
- `type AlignKind = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom'`
- `type DistributeAxis = 'horizontal' | 'vertical'`
- `elementsInMarquee(elements: readonly CanvasElement[], marquee: { x: number; y: number; width: number; height: number }, heights?: ReadonlyMap<string, number>): string[]`
  - Hanya elemen `positionMode === 'free'` dan `!hidden`, berdasarkan interseksi AABB rotasi.
- `alignElements(elements: readonly CanvasElement[], kind: AlignKind, frame: { width: number; height: number | null }, heights?: ReadonlyMap<string, number>): Array<{ id: string; patch: Partial<CanvasElement> }>`
  - Hanya elemen `free` dan `!locked`.
  - Jika 1 elemen → ratakan ke frame bagian; jika ≥ 2 elemen → ratakan ke kotak gabungan AABB seleksi.
  - Pergeseran `dx`/`dy` dihitung dari AABB rotasi lalu diterapkan ke `el.x`/`el.y` (sehingga elemen diputar 45°/90° tetap sejajar rapi di tepi visualnya).
- `distributeElements(elements: readonly CanvasElement[], axis: DistributeAxis, heights?: ReadonlyMap<string, number>): Array<{ id: string; patch: Partial<CanvasElement> }>`
  - Minimal 3 elemen `free` dan `!locked`; urutkan menurut pusat AABB rotasi dan sebar jarak antar-AABB secara merata.

- [ ] **Step 1:** Tulis tes gagal untuk marquee (elemen `free`, elemen `flow` diabaikan, elemen rotasi 45°), semua 6 arah `alignElements` (1 elemen ke frame, 2+ elemen ke bounds, rotasi 45°/90°, `flow`/`locked` diabaikan), dan `distributeElements` horizontal & vertikal (3+ elemen, < 3 no-op).
- [ ] **Step 2:** Jalankan tes dan pastikan gagal.
- [ ] **Step 3:** Implementasi `multi-geometry.ts`.
- [ ] **Step 4:** Jalankan `npm test -w web-admin` dan `tsc --noEmit -p apps/web-admin`.
- [ ] **Step 5:** Commit `feat(studio): add marquee selection, align, and distribute geometry`.

---

### Task 4: Reducer studio, grup, clipboard lintas template, duplikat bagian, shortcut, & kunci tampilan (C1.2, C1.4, C1.6, C1.10)

**Files:**
- Create:
  - `apps/web-admin/src/app/templates/utils/studio-clipboard.ts`
  - `apps/web-admin/src/app/templates/utils/studio-clipboard.test.ts`
- Modify:
  - `apps/web-admin/src/app/templates/utils/studio-blocks.ts`
  - `apps/web-admin/src/app/templates/utils/studio-blocks.test.ts`
  - `apps/web-admin/src/app/templates/utils/studio-reducer.ts`
  - `apps/web-admin/src/app/templates/utils/studio-reducer.test.ts`
  - `apps/web-admin/src/app/templates/utils/studio-shortcuts.ts`
  - `apps/web-admin/src/app/templates/utils/studio-shortcuts.test.ts`

**Interfaces:**
- `studio-blocks.ts`: `duplicateBlock(config: TemplateConfigV1, blockId: string): { config: TemplateConfigV1; blockId: string | null }` — duplikat bagian utuh tepat di bawah bagian asal, remap semua `id` elemen & `groupId` baru, lewati widget singleton yang sudah dipakai, dan tolak jika melebihi `maxBlocks` atau `kind === 'cover'`.
- `studio-clipboard.ts`:
  - `CLIPBOARD_STORAGE_KEY = 'irvite_studio_clipboard_v1'`
  - `serializeClipboardElements(elements: readonly CanvasElement[]): string`
  - `parseClipboardElements(raw: string | null): CanvasElement[]`
  - `copyElementsToSession(elements: readonly CanvasElement[], storage?: Storage): number`
  - `readElementsFromSession(storage?: Storage): CanvasElement[]`
  - `preparePastedElements(source: readonly CanvasElement[], existingConfig: TemplateConfigV1, offsetPx?: number): CanvasElement[]`
- `StudioState` menambah:
  - `selectedElementIds: string[]` (selalu sinkron dengan `selectedElementId = selectedElementIds[0] ?? null`)
  - `layoutLocked: boolean`
- `StudioAction` menambah:
  - `{ type: 'selectElements'; blockId: string; elementIds: string[] }`
  - `{ type: 'toggleSelectElement'; blockId: string; elementId: string; memberOnly?: boolean }`
  - `{ type: 'updateElements'; blockId: string; patches: Array<{ elementId: string; patch: Partial<CanvasElement> }>; mergeKey?: string }`
  - `{ type: 'groupSelection' }`
  - `{ type: 'ungroupSelection' }`
  - `{ type: 'pasteElements'; elements: CanvasElement[]; blockId?: string }`
  - `{ type: 'duplicateBlock'; blockId: string }`
  - `{ type: 'toggleLayoutLock'; locked?: boolean }`
- `studio-shortcuts.ts` menambah pemetaan: `Ctrl+G` → `groupSelection`, `Ctrl+Shift+G` → `ungroupSelection`, plus helper `shortcutToClipboardIntent(e)` (`'copy' | 'paste' | null`) untuk `Ctrl+C` dan `Ctrl+V`.

- [ ] **Step 1:** Tulis tes gagal di `studio-clipboard.test.ts`, `studio-blocks.test.ts`, `studio-reducer.test.ts`, dan `studio-shortcuts.test.ts`.
- [ ] **Step 2:** Jalankan tes dan pastikan gagal.
- [ ] **Step 3:** Implementasi `studio-clipboard.ts`, `duplicateBlock`, reducer, dan shortcuts.
- [ ] **Step 4:** Jalankan `npm test -w web-admin` dan `tsc --noEmit -p apps/web-admin`.
- [ ] **Step 5:** Commit `feat(studio): support multi-selection, groups, clipboard, block duplication and layout lock in state`.

---

### Task 5: Kanvas iframe (`web-invitation`) — garis bantu, marquee, grup klik/dobel-klik, geser bersama, tanda keluar batas, & kunci tampilan (C1.1, C1.2, C1.4, C1.7, C1.10)

**Files:**
- Modify:
  - `apps/web-invitation/src/renderers/blocks/InteractiveBlockElementBox.tsx`
  - `apps/web-invitation/src/renderers/blocks/BlocksRenderer.tsx`
  - `apps/web-invitation/src/renderers/blocks/blocks.css`
  - `apps/web-invitation/src/app/preview/template/page.tsx`
  - `apps/web-invitation/src/renderers/blocks/BlocksRenderer.test.ts`

**Interfaces:**
- Pesan baru dari iframe → studio:
  - `PREVIEW_LAYER_SELECTED`: `{ type: 'PREVIEW_LAYER_SELECTED', version: 1, layerId: string | null, shiftKey?: boolean, memberOnly?: boolean }`
  - `PREVIEW_MULTI_SELECT`: `{ type: 'PREVIEW_MULTI_SELECT', version: 1, blockId: string, elementIds: string[] }`
  - `PREVIEW_ELEMENTS_TRANSFORM`: `{ type: 'PREVIEW_ELEMENTS_TRANSFORM', version: 1, blockId: string, transforms: Array<{ elementId: string; patch: ElementTransformPatch }> }`
- Perilaku di kanvas preview:
  - Garis bantu magnet (`gt-snap-guide--x` / `gt-snap-guide--y`) dirender selama drag/resize (dimatikan jika `ev.altKey`).
  - Saat multi-selection aktif, menyeret salah satu elemen terpilih menggeser seluruh elemen terpilih secara serempak dan mengirim `PREVIEW_ELEMENTS_TRANSFORM`.
  - Seret kotak (marquee) pada area kosong bagian menggambar kotak seleksi (`.gt-marquee`) dan memilih elemen `free` yang tersentuh.
  - Dobel-klik anggota grup mengirim `memberOnly: true` agar anggota tunggal bisa dipilih (foto tetap mendukung crop setelah anggota terpilih).
  - Kotak seleksi menampilkan tanda kecil `Keluar batas` (`.gt-oob-badge`) saat `isOutOfBounds(...)` bernilai `true`.
  - Saat `layoutLocked === true`, drag/resize/rotate dimatikan dan pegangan resize disembunyikan, namun klik memilih elemen tetap bekerja.

- [ ] **Step 1:** Tulis tes gagal di `BlocksRenderer.test.ts` untuk `selectedLayerIds`, `layoutLocked`, dan badge keluar batas.
- [ ] **Step 2:** Jalankan tes dan pastikan gagal.
- [ ] **Step 3:** Implementasi di `InteractiveBlockElementBox.tsx`, `BlocksRenderer.tsx`, `blocks.css`, dan `preview/template/page.tsx`.
- [ ] **Step 4:** Jalankan `npm test -w web-invitation` dan `tsc --noEmit -p apps/web-invitation`.
- [ ] **Step 5:** Commit `feat(preview): render snap guides, marquee select, group pick, OOB badge and layout lock`.

---

### Task 6: UI Studio (`web-admin`) — bridge, toolbar pilih-banyak/ratakan/sebar/grup, kunci tampilan, duplikat bagian, & shortcut (C1.2, C1.3, C1.4, C1.6, C1.10)

**Files:**
- Modify:
  - `apps/web-admin/src/app/templates/components/studio/use-preview-bridge.ts`
  - `apps/web-admin/src/app/templates/components/studio/use-preview-bridge.test.ts`
  - `apps/web-admin/src/app/templates/components/studio/selection-toolbar.tsx`
  - `apps/web-admin/src/app/templates/components/studio/studio-top-bar.tsx`
  - `apps/web-admin/src/app/templates/components/studio/panel-blocks.tsx`
  - `apps/web-admin/src/app/templates/components/studio/block-list-rail.tsx`
  - `apps/web-admin/src/app/templates/components/studio/studio-shell.tsx`
  - `apps/web-admin/src/app/templates/components/studio/studio-shell.css` (atau CSS studio terkait)

**Interfaces:**
- `usePreviewBridge` mengirim `selectedLayerIds` & `layoutLocked`, dan meneruskan `onMultiSelect`, `onElementsTransform`, serta opsi `{ shiftKey, memberOnly }` pada `onLayerSelected`.
- `SelectionToolbar`:
  - Mendukung mode single dan multi-selection (`elements: CanvasElement[]`).
  - Menyediakan tombol: **Ratakan** (kiri, tengah H, kanan, atas, tengah V, bawah), **Sebar** (horizontal/vertikal saat ≥ 3 elemen), **Grup / Pisah grup**, **Ubah warna bersama**, **Duplikat**, dan **Hapus**.
- `StudioTopBar`: tombol **Kunci tampilan** (`layoutLocked`, toggle dengan label jelas Bahasa Indonesia).
- `PanelBlocks` / `BlockListRail`: tombol **Duplikat bagian** pada tiap bagian non-cover.
- `StudioShell`: menangani `Ctrl+C`, `Ctrl+V` (melalui `studio-clipboard.ts` + toast Bahasa Indonesia), `Ctrl+G`, `Ctrl+Shift+G`, `Ctrl+D`, dan mengunci interaksi layout saat `layoutLocked`.

- [ ] **Step 1:** Tulis tes gagal di `use-preview-bridge.test.ts` (sanitasi `PREVIEW_MULTI_SELECT`, `PREVIEW_ELEMENTS_TRANSFORM`, `shiftKey`/`memberOnly`, dan pengiriman `selectedLayerIds`/`layoutLocked`).
- [ ] **Step 2:** Jalankan tes dan pastikan gagal.
- [ ] **Step 3:** Implementasi semua komponen UI studio.
- [ ] **Step 4:** Jalankan `npm test -w web-admin`, `npx tsc --noEmit -p apps/web-admin`, `npm test -w web-invitation`, `npx jest` (`api-server`).
- [ ] **Step 5:** Commit `feat(studio): wire multi-select toolbar, align/distribute, groups, clipboard, block duplicate and layout lock`.

---

### Task 7: Verifikasi penuh & cek langsung di browser (wajib)

- [ ] **Step 1:** Jalankan semua suite unit test & typecheck (`web-admin`, `web-invitation`, `api-server`).
- [ ] **Step 2:** **Tanya user dulu sebelum memakai port 3000/3001/3002** (untuk memastikan tidak bentrok dengan sesi Claude).
- [ ] **Step 3:** Jalankan studio lokal dan uji semua fitur C1 langsung di browser menggunakan akun lokal `editor.local@irvite.test` (tanpa menampilkan password):
  - garis bantu & magnet 6 px (termasuk tahan Alt, elemen diputar 45°/90°, dan dibalik);
  - pilih banyak (Shift-klik & seret kotak), geser/warna/duplikat/hapus bersama, verifikasi elemen Ikut alur tidak ikut;
  - ratakan 6 arah & sebar merata;
  - grup (`Ctrl+G` / `Ctrl+Shift+G`), klik pilih grup, dobel-klik pilih anggota;
  - salin-tempel (`Ctrl+C`/`Ctrl+V`/`Ctrl+D`) antar bagian & antar template, plus Duplikat bagian;
  - tanda `Keluar batas` di kotak seleksi;
  - tombol Kunci tampilan (geser/resize terkunci, isi & warna tetap bisa diedit).
- [ ] **Step 4:** Simpan tangkapan layar bukti di `tmp/fase-c1/` di worktree `irvite-fase-c1`.
- [ ] **Step 5:** Jalankan `npm run test:visual` (dan tambah tes visual Playwright untuk garis bantu & pilih-banyak bila binary Playwright tersedia).
