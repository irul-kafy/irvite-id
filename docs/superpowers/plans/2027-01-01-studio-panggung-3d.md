# Panggung 3D di Studio: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Satu bagian Studio bisa menjadi panggung 3D: tamu menggulir, kamera terbang melewati lapisan gambar.

**Architecture:** Hitungan kamera dan aturan data berada di `packages/studio/src/utils/scene.ts` (murni, tanpa DOM) dan dipakai Studio serta `web-invitation`. API punya validator sendiri karena tidak bisa mengimpor paket Studio. Halaman tamu membungkus tiap elemen dengan `SceneLayer`, dan `SceneStage` menulis transform langsung dari posisi gulir.

**Tech Stack:** TypeScript strict, React 19, Next 16, NestJS + class-validator, `tsx --test`, Jest.

**Spec:** `docs/superpowers/specs/2027-01-01-studio-panggung-3d-design.md`

## Global Constraints

- Hanya `layoutMode: 'blocks'` + `renderRevision: 2`. Tanpa kolom baru, HTML lama harus sama persis.
- `block.scene`: bukan `cover`/`popup`, `height.mode: 'screen'`, maksimal 3. `screens` bulat 2..12 (5), `horizonPct` 20..80 (50), `tilt` 0..100 (40), `holds` maksimal 6, urut, tidak bertumpuk.
- `element.scene`: hanya elemen `free`, bukan menu/tombol musik yang menempel. `at` 0..100, `passAt` > `at` dan ≤ 1000, `from` 0..100, `to` > `from` dan ≤ 100, `open {side left|right|up, from, to}`.
- Jarak kamera minimal 1: `(passAt - at) - (lama berhenti di antaranya) >= 1`.
- Hanya `transform` dan `opacity` yang dianimasikan. Tanpa paket baru, tanpa migrasi, tanpa `console.log`. Teks UI bahasa Indonesia.
- `config-validator.ts` latin1: ubah tanpa menyentuh byte lain.

## Review Focus

- Bilah alamat HP muncul/hilang di tengah panggung: posisi kamera tidak boleh melompat.
- Layar lebih pendek atau lebih tinggi dari 390×844: pintu istana dan gerbang tetap bertemu.
- Gambar depan yang menutupi tombol: tombol tetap bisa diketuk.
- Elemen dipindah, disalin, atau bagiannya digandakan ke tempat tanpa panggung: tetap bisa disimpan.
- Mode tanpa animasi: semua teks tetap pernah tampil.

---

### Task 1: Hitungan dan aturan (`packages/studio`)

**Files:** Create `src/utils/scene.ts`, `src/utils/scene.test.ts`. Modify `src/utils/template-studio-model.ts`, `src/utils/studio-blocks.ts`, `src/utils/studio-reducer.ts`, `src/utils/persiapan-checks.ts`, `src/components/studio-persiapan-panel.tsx`.

**Produces:**
```ts
export interface SceneHold { from: number; to: number }
export interface BlockScene { screens: number; horizonPct: number; tilt: number; holds?: SceneHold[] }
export interface ElementSceneOpen { side: 'left' | 'right' | 'up'; from: number; to: number }
export interface ElementScene { at: number; passAt?: number; from?: number; to?: number; open?: ElementSceneOpen }
export const SCENE_LIMITS;
export function createCamera(holds?: readonly SceneHold[]): (s: number) => number;
export function layerState(el: ElementScene | undefined, cam: (s: number) => number, s: number): { scale: number; opacity: number; visible: boolean; near: number; open: number };
export function layerTransform(a: { width: number; height: number; scale: number; horizonPct: number; k: number; shiftX?: number; shiftY?: number }): { x: number; y: number; k: number };
export function sceneCoverScale(heightPx: number, scale: number): number;
export function reducedStops(scene: BlockScene, elements: readonly { scene?: ElementScene }[]): number[];
export function editPoint(el: ElementScene | undefined, current: number): number;
export function normalizeBlockScene(raw: unknown): BlockScene | undefined;
export function normalizeElementScene(raw: unknown, holds?: readonly SceneHold[]): ElementScene | undefined;
export function enableScene(block: StudioBlock): StudioBlock;      // kedalaman otomatis dari zIndex
export function disableScene(block: StudioBlock): StudioBlock;
export function normalizeScenes(config: TemplateConfigV1): TemplateConfigV1;  // buang kolom yang tidak berlaku
export function sceneErrors(config: TemplateConfigV1): string[];
export function sceneWarnings(config: TemplateConfigV1): string[];
```

- [ ] Uji gagal dulu: kamera tidak pernah mundur, diam di titik berhenti, lanjut lurus setelah 100; skala 1 di `at`; dua lapisan ber-`passAt` sama serempak (rasio tetap); angka istana (46 / 63,5) memberi skala 8,7–8,9; lapisan lewat memudar lalu hilang; `from`/`to` memudar; pintu 0→1; layar 667 dan 932 px menjaga pintu tetap bertemu (selisih < 1 px); setiap elemen tampil di salah satu `reducedStops`; aturan batas; `normalizeScenes` membuang kolom saat elemen pindah, bagian digandakan melewati batas, atau tinggi bukan 1 layar.
- [ ] Implementasi, jalankan `npm test --workspace packages/studio`, commit.

### Task 2: API

**Files:** Modify `apps/api-server/src/templates/dto/template-config.dto.ts`, `utils/config-validator.ts`. Create `dto/scene.dto.spec.ts`.

- [ ] Uji gagal dulu lewat `ValidationPipe`-setara (`plainToInstance` + `validate` dengan `whitelist`/`forbidNonWhitelisted`, pola `enter-motion.dto.spec.ts`) dan `validateTemplateConfig`: data sah lolos; tiap aturan Global Constraints ditolak; `standUp` diterima.
- [ ] Implementasi, jalankan spec templates, commit.

### Task 3: Halaman tamu

**Files:** Create `apps/web-invitation/src/renderers/blocks/SceneStage.tsx`, `SceneLayer.tsx`, `scene-motion.ts`, `scene.css`, `scene.test.ts`. Modify `BlocksRenderer.tsx`, `ElementMotion.tsx`, `InteractiveBlockElementBox.tsx`, `blocks.css`, `config-normalizer.ts`, `preview-types.ts`, `preview-protocol.ts`, `app/preview/template/page.tsx`, `themes/generic.tsx`.

**Produces:** pesan pratinjau `scenePoint?: { blockId: string; at: number }`; `SceneStage` props `{ block, heightPx, scale, editAt?: number, live, children }`; `SceneLayerVisible` context; `requestTiltPermission()` dipanggil di klik buka sampul.

- [ ] Uji gagal dulu: HTML panggung di posisi 0, kolom tak berlaku dibuang normalizer, HTML acuan lama sama persis, pesan `scenePoint` disaring, `standUp` punya keyframe.
- [ ] Tinggi bagian = tinggi panggung + `screens` × tinggi layar stabil (tidak ikut berubah saat bilah alamat bergerak).
- [ ] Implementasi, jalankan uji web-invitation, commit.

### Task 4: Kontrol Studio

**Files:** Create `packages/studio/src/components/studio/scene-fields.tsx`, `scene-timeline.tsx`. Modify `block-inspector.tsx`, `studio-element-inspector.tsx`, `studio-stage.tsx`, `studio-shell.tsx`, `use-preview-bridge.ts`, `enter-motion-model.ts`, `motion-preview.tsx`, `studio.css`.

- [ ] Uji gagal dulu untuk penyaringan pesan, label efek baru, dan posisi bawaan elemen baru (`sceneForNewElement(element, block, at)`).
- [ ] Tab Gerak bagian: sakelar, panjang, garis pandang, gerak miring, daftar berhenti. Tab Gerak elemen: mode, pas, dilewati, muncul, hilang, pintu. Garis waktu di bawah kanvas, ikut ke titik elemen saat dipilih.
- [ ] Implementasi, jalankan uji studio + typecheck ketiga aplikasi, commit.

### Task 5: Uji akhir dengan istana kertas

- [ ] Susun ulang istana kertas menjadi ZIP di `tmp/` (tidak di-commit), impor ke server lokal terpisah (`BLOB_READ_WRITE_TOKEN=""`, `MEDIA_STORAGE_PATH` di scratchpad), edit di Studio, ekspor, impor lagi, bandingkan config.
- [ ] Uji layar 360/390/480/laptop, maju-mundur, tombol, menu, popup, tanpa animasi, dan ukur kelancaran.
- [ ] Jalankan seluruh uji, lint, typecheck, dan build. Tinjau diff penuh, perbaiki, siapkan PR.
