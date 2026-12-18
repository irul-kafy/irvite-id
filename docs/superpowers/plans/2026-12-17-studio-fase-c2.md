# Studio Fase C2: Pustaka Hiasan, Panel Lapisan, Simpan Otomatis — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyelesaikan Fase C rancangan studio: pustaka hiasan bawaan yang warnanya bisa diganti (C.8), panel lapisan (C.5), dan simpan otomatis draft (C.9).

**Architecture:**
- Hiasan pustaka adalah elemen `ornament` dengan field baru `libraryKey`. Renderer menggambarnya sebagai `<div>` dengan CSS mask dari SVG di `web-invitation/public/ornaments/library/`, dan warnanya dari `el.color`.
- Panel lapisan adalah tab baru di panel kanan. Isinya membaca dan menulis `block.elements` lewat reducer studio:
  - urutan tumpuk elemen Bebas memakai `zIndex`;
  - urutan elemen Ikut alur memakai urutan array.
- Simpan otomatis menjalankan langkah simpan draft yang sudah ada (`planStudioSave` tanpa publish), 2 detik setelah pengeditan berhenti, dan hanya di mode edit.

**Tech Stack:** Next 16 (web-admin, web-invitation), NestJS (validator DTO), `tsx --test`, Jest, Playwright visual tests.

**Spec:** `docs/superpowers/specs/2026-12-13-studio-kelompok-1-design.md` (§8 Fase C poin 5, 8, 9; §9; §11 poin 4 dan 10)

**Mulai dari:** branch `feat/studio-fase-c2`. Sebelum Task 2 dikerjakan, rebase ke `feat/studio-p0-fixes` setelah Fase C1 (PR dari `feat/studio-fase-c1`) di-merge. Task 2 dan Task 3 memakai hasil C1:
- `groupId`;
- `selectedLayerIds` di protokol pratinjau;
- `isOutOfBounds(rect, frameW, blockH)` di `apps/web-admin/src/app/templates/utils/snap-geometry.ts`;
- aksi pilih-banyak di `studio-reducer.ts`.
Task 1 boleh dikerjakan sebelum C1 masuk.

## Global Constraints
- Template lama dan versi PUBLISHED harus tampil identik. Field baru bersifat opsional, dan elemen `ornament` tanpa `libraryKey` tetap memakai aset `assetOrder` lewat `<img>` seperti sekarang.
- Field baru wajib divalidasi di keempat tempat: DTO API (`apps/api-server/src/templates/dto/template-config.dto.ts`), `config-validator.ts` API, model studio web-admin, dan `preview-types.ts` / `config-normalizer.ts` / `preview-protocol.ts` web-invitation.
- `libraryKey` harus ada di manifest. Kunci yang tidak dikenal diabaikan renderer (elemen tidak digambar) dan ditolak validator API.
- Pustaka hiasan hanya berisi SVG orisinal IRVITE di `apps/web-invitation/public/ornaments/library/` beserta `manifest.json` (`{ key, label, category, width, height }`), satu warna, tanpa width/height di root.
- Magnet, ratakan, dan pilih-banyak berbasis posisi hanya untuk elemen Bebas (§11.4). Elemen Ikut alur diurutkan lewat panel lapisan.
- Simpan otomatis hanya di mode edit dan hanya untuk config draft. Unggahan aset tetap memakai alurnya sendiri. Penanganan 409 sama dengan simpan manual (`VERSION_CONFLICT_MESSAGE`).
- Teks UI berbahasa Indonesia, tanpa `console.log`, TypeScript strict, tanpa dependensi baru, dan tanpa perubahan skema Prisma.

## Review Focus
1. **Simpan otomatis bentrok dengan simpan manual atau publish.** Tekan "Simpan draft" atau "Tayangkan" saat simpan otomatis sedang berjalan: tidak boleh ada dua PATCH paralel, dan tidak boleh muncul 409 palsu dari `expectedUpdatedAt` yang basi. (Task 4)
2. **Simpan otomatis saat konfigurasi tidak valid atau melebihi 256 KB.** Tidak ada request yang dikirim. Status menampilkan alasannya, dan simpan berikutnya jalan setelah masalahnya diperbaiki. (Task 4)
3. **Panel lapisan: seret urutan elemen Bebas dan Ikut alur di bagian yang sama.** Mengubah urutan Bebas hanya mengubah `zIndex`, mengubah urutan Ikut alur hanya mengubah urutan array, dan keduanya tidak saling merusak. (Task 3)
4. **Hiasan pustaka diputar, dibalik, diubah ukuran, dan diganti warna.** Rasio aspek mengikuti manifest, tidak terdistorsi, dan tampil sama di studio maupun undangan publik. (Task 1)
5. **Elemen tersembunyi atau terkunci.** Elemen yang disembunyikan lewat panel lapisan tidak tampil di undangan publik, tapi tetap bisa dipilih dari panel. Elemen terkunci tidak bisa digeser atau di-resize, tapi isi dan gayanya tetap bisa diubah. (Task 3)

---

### Task 1: Hiasan pustaka di renderer dan validator

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/ornament-library.ts` (+ `.test.ts`)
- Modify:
  - `apps/web-invitation/src/renderers/themes/generic.tsx` (case `'ornament'`)
  - `apps/web-invitation/src/preview/preview-types.ts`, `config-normalizer.ts`, `preview-protocol.ts`
  - `apps/api-server/src/templates/dto/template-config.dto.ts`, `apps/api-server/src/templates/utils/config-validator.ts`
  - `apps/web-admin/src/app/templates/utils/template-studio-model.ts`
- Test: `BlocksRenderer.test.ts`, `preview-protocol.test.ts`, `template-blocks.spec.ts`

**Interfaces:**
- Produces:
  - `CanvasElement.libraryKey?: string`, dengan pola `^[a-z0-9-]{1,60}$`.
  - `ORNAMENT_LIBRARY: readonly OrnamentLibraryItem[]`, dengan `type OrnamentLibraryItem = { key: string; label: string; category: 'bunga' | 'daun' | 'garis' | 'bingkai' | 'ikon'; width: number; height: number }`. Datanya diimpor dari `public/ornaments/library/manifest.json`, atau disalin dengan tes yang mencocokkan isinya dengan manifest.
  - `ornamentLibraryItem(key: string): OrnamentLibraryItem | undefined`
  - `ornamentMaskStyle(item: OrnamentLibraryItem, color: string): React.CSSProperties`, yang menghasilkan `maskImage` dan `WebkitMaskImage` berupa `url(/ornaments/library/<key>.svg)`, contain, center, no-repeat, `backgroundColor = color`, dan `aspectRatio = width / height`.
- API menerima `libraryKey` hanya untuk elemen `kind === 'ornament'` dan hanya kunci yang ada di daftar. Daftar kunci disalin ke API sebagai konstanta dengan tes yang mencocokkannya dengan manifest. Di luar itu, API menolak dengan 400.

- [ ] **Step 1:** Tulis tes yang gagal:
  - `ornamentLibraryItem('bunga-melati')` mengembalikan item manifest, dan kunci tak dikenal mengembalikan `undefined`;
  - renderer: elemen `ornament` dengan `libraryKey` dan `color: '#8a6d3b'` merender `div` dengan mask dan warna itu, bukan `<img>`;
  - elemen `ornament` tanpa `libraryKey` tetap merender `<img>` dari aset (perilaku lama);
  - kunci tak dikenal tidak merender apa pun;
  - normalizer dan protokol meneruskan `libraryKey` yang valid dan membuang yang tidak valid;
  - API menolak `libraryKey` di elemen `text` dan menolak kunci yang tidak ada.
- [ ] **Step 2:** Jalankan tesnya, pastikan gagal.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Semua suite lulus: api `npx jest`, `npm test -w web-admin`, `npm test -w web-invitation`, dan tsc ketiga app (api tetap 25 error lama).
- [ ] **Step 5:** Commit `feat(studio): render library ornaments as recolorable masks`.

### Task 2: Pemilih hiasan di panel Tambah

**Files:**
- Modify: `apps/web-admin/src/app/templates/components/studio/panel-add.tsx`, `apps/web-admin/src/app/templates/utils/element-presets.ts` (+ tes), `studio.css`

**Interfaces:**
- Consumes: `ORNAMENT_LIBRARY` dari Task 1. web-admin tidak bisa mengimpor dari web-invitation, jadi salin `manifest.json` lewat impor JSON relatif, atau baca dari `NEXT_PUBLIC_INVITATION_ORIGIN`. Pilih salah satu dan catat di laporan. Opsi yang disarankan: salinan konstanta, dengan tes yang mencocokkannya dengan file manifest.
- Produces: `createLibraryOrnamentElement(key: string, block): CanvasElement`. Hasilnya `kind: 'ornament'`, `libraryKey`, `positionMode: 'free'`, lebar 120, tinggi dari rasio manifest, berada di tengah bagian, `color` dari warna sekunder tema, dan `zIndex` = tertinggi + 1.

- [ ] **Step 1:** Tes yang gagal:
  - `createLibraryOrnamentElement('garis-swash', block)` menghasilkan elemen sesuai Interfaces;
  - tile Hiasan tidak lagi nonaktif walaupun template tidak punya aset hiasan.
- [ ] **Step 2–4:** Implementasi:
  - tile Hiasan membuka pemilih bergrid berisi tab kategori (Bunga, Daun, Garis, Bingkai, Ikon) dan bagian "Hiasan template" untuk aset unggahan lama;
  - pratinjau di grid memakai mask yang sama;
  - klik menambahkan elemen ke bagian terpilih.
  Lalu jalankan tes dan tsc.
- [ ] **Step 5:** Commit `feat(studio): pick built-in ornaments from the Add panel`.

### Task 3: Panel lapisan

**Files:**
- Create:
  - `apps/web-admin/src/app/templates/components/studio/panel-layers.tsx`
  - `apps/web-admin/src/app/templates/utils/layer-order.ts` (+ `.test.ts`)
- Modify: `studio-panels.tsx` (tab Bagian / Lapisan di panel kanan), `studio-reducer.ts` (+ tes), `studio.css`

**Interfaces:**
- Consumes (C1): `selectedLayerIds`, aksi pilih-banyak reducer, `groupId`, dan `isOutOfBounds`.
- Produces (fungsi murni di `layer-order.ts`):
  - `layerRows(block): LayerRow[]`, dengan `type LayerRow = { id; label; kind; mode: 'free' | 'flow' | 'sticky'; hidden; locked; groupId?; outOfBounds }`. Urutannya: elemen Bebas dari `zIndex` tertinggi (seri `zIndex` diurutkan menurut posisi array, yang lebih belakang di atas), lalu elemen Ikut alur dan Lengket (sticky) sesuai urutan array. Elemen Lengket digambar di wadah alur oleh `BlocksRenderer`, bukan di tumpukan bebas, jadi ia ikut bagian Ikut alur dan memakai tanda "Lengket".
  - `reorderFree(block, draggedId, targetId): CanvasElement[]`, yang menormalkan `zIndex` elemen Bebas ke 1..30 (batas DTO) dan menulis ulang posisi slot Bebas di `block.elements` dari bawah ke atas sesuai urutan baru, supaya seri `zIndex` (lebih dari 30 elemen) tetap berurutan menurut urutan DOM. Slot Ikut alur/Lengket tidak berubah.
  - `reorderFlow(block, draggedId, targetId): CanvasElement[]`, yang hanya memindahkan posisi array antar elemen Ikut alur dan Lengket. Elemen Bebas tidak berpindah relatif.
- Reducer mendapat aksi `setElementsOrder` (array elemen baru untuk satu bagian) dan `toggleHidden` / `toggleLocked` (id).

- [ ] **Step 1:** Tes yang gagal:
  - urutan baris campuran Bebas dan Ikut alur;
  - `reorderFree` menukar `zIndex` tanpa menyentuh urutan elemen Ikut alur;
  - `reorderFlow` tidak mengubah `zIndex`;
  - `outOfBounds` ditandai benar untuk elemen yang diputar 45° dan melewati tepi;
  - (Review Focus 5) `hidden` membuat elemen tidak dirender di `BlocksRenderer`, tapi barisnya tetap ada di panel, dan `locked` mencegah geser/resize lewat jembatan pratinjau.
- [ ] **Step 2–4:** Implementasi panel. Tiap baris berisi:
  - ikon jenis (atau gambar kecil untuk foto/hiasan pustaka), nama dari `label`/teks, dan tanda Bebas / Ikut alur;
  - tanda "Keluar batas";
  - tombol sembunyikan, kunci, dan hapus;
  - seret untuk mengubah urutan, dengan alternatif tombol ↑/↓ demi aksesibilitas;
  - klik memilih elemen dan Shift-klik menambah ke pilihan (sinkron dengan `selectedLayerIds`); anggota grup ditandai.
  Lalu jalankan tes, tsc, dan `npm run test:visual` (tambahkan satu tangkapan panel lapisan).
- [ ] **Step 5:** Commit `feat(studio): layers panel with hide, lock and stacking order`.

### Task 4: Simpan otomatis draft

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/autosave.ts` (+ `.test.ts`)
- Modify: `apps/web-admin/src/app/templates/components/studio/use-studio-persistence.ts`, `studio-top-bar.tsx`

**Interfaces:**
- Produces:
  - `createAutosaveScheduler(opts: { delayMs: number; run: () => Promise<void>; now?: () => number; setTimer?; clearTimer? }): { touch(): void; flush(): Promise<void>; cancel(): void; isRunning(): boolean }`. Debounce 2000 ms, tidak pernah menjalankan `run` paralel, dan perubahan yang masuk saat `run` berjalan menjadwalkan satu putaran lagi setelah selesai.
  - `type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'blocked' | 'error'`, dengan label top bar `Tersimpan otomatis`, `Menyimpan…`, `Belum tersimpan: <alasan>`, dan `Gagal menyimpan, coba lagi`.
- `useStudioPersistence` mendapat `autosave: { status: AutosaveStatus; message?: string }`:
  - `touch()` dipanggil saat `currentSnapshot` berubah dan berbeda dari `initialSnapshot`, hanya di mode edit dan bukan saat publish;
  - `run` menjalankan langkah `planStudioSave` tanpa publish dan tanpa unggah aset (hanya `createDraft`, `saveDraft`, dan `patchTemplateFields`);
  - validasi yang gagal atau ukuran > 256 KB menghasilkan status `blocked` tanpa request;
  - `handleSave` dan publish memanggil `flush()` dulu (atau `cancel()` lalu menyimpan sendiri), supaya tidak ada PATCH paralel.

- [ ] **Step 1:** Tes yang gagal:
  - tiga `touch()` dalam 1 detik menghasilkan satu `run` setelah 2 detik;
  - `touch()` saat `run` berjalan menghasilkan tepat satu `run` lagi setelah selesai, tidak paralel;
  - `flush()` langsung menjalankan yang tertunda;
  - `cancel()` membatalkannya;
  - (Review Focus 2) snapshot tidak valid menghasilkan status `blocked` tanpa `fetch`;
  - (Review Focus 1) simpan manual saat autosave berjalan menunggu autosave selesai, lalu memakai `updatedAt` terbaru.
- [ ] **Step 2–4:** Implementasi, lalu jalankan tes dan tsc.
  - Cek di layar: ubah teks, tunggu 2 detik, status berubah ke "Tersimpan otomatis", dan muat ulang memperlihatkan perubahan.
  - Uji 409: ubah di dua tab, lalu tab kedua menampilkan pesan konflik yang sama dengan simpan manual.
- [ ] **Step 5:** Commit `feat(studio): autosave the draft two seconds after editing stops`.

### Task 5: Verifikasi layar dan tes visual
- [ ] Jalankan studio lokal (MySQL XAMPP, port 3000–3002).
- [ ] Coba setiap Review Focus di browser, dan simpan tangkapan layar di `tmp/fase-c2/`.
- [ ] `npm run test:visual` lulus.
- [ ] Bandingkan satu template lama (sebelum dan sesudah disimpan) untuk memastikan tampilannya identik (§9.1).
