# Studio Fase F4 (data lengkap) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Semua isian pasangan bisa tampil di desain studio, dan data yang kosong tidak pernah tampil ke tamu.

**Architecture:** Isian baru dibaca oleh fungsi murni di web-invitation (`bindings.ts`, `event-lists.ts`), lalu dipakai `generic.tsx`. Dua widget baru memakai pembungkus gaya widget Fase E2 yang sudah ada. API dan web-admin hanya menambah kunci yang diizinkan, ubin, dan pilihan. Tidak ada kolom, rute, atau migrasi baru.

**Tech Stack:** NestJS, class-validator, Jest; Next.js 16, React, `node:test` lewat `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-25-studio-fase-f-design.md` (bagian 9 dan 10, baris F4)

## Global Constraints
- Teks terikat baru: nama lengkap dan keluarga kedua mempelai, kutipan, doa, serta nama, waktu, tempat, dan alamat acara kedua.
- Widget baru: **Cerita** dan **Susunan acara**, dengan pengaturan gaya yang sama seperti widget lain.
- Elemen dengan data kosong tidak tampil di undangan. Di studio tampil keterangan "Belum diisi".
- Tidak ada migrasi, dependensi baru, atau folder baru di akar repo. Enam template kode tidak berubah.
- Teks layar berbahasa Indonesia. Berkas `kebab-case` (komponen React mengikuti pola folder: `PascalCase.tsx`). TypeScript strict. Tidak ada `console.log`.
- Kunci yang sama ada di tiga aplikasi dan harus identik.
- Paling banyak 3 worker. Commit lokal per task, tanpa push.

## Keputusan
- **Kunci teks:** `partnerOneFullName`, `partnerTwoFullName`, `partnerOneFamily`, `partnerTwoFamily`, `statement`, `prayer`, `prayerSource`, `secondEventName`, `secondEventTime`, `secondEventVenue`, `secondEventAddress`. `prayerSource` ditambahkan karena sumber ayat juga isian pasangan.
- **Kunci widget:** `story` (Cerita) dan `schedule` (Susunan acara), satu kali per desain seperti widget lain.
- **Waktu acara kedua:** jam mulai, sama seperti `eventTime`. Kalau harinya beda dari tanggal acara, tanggalnya ikut ditulis supaya tamu tidak salah hari.
- **Kosong:** teks terikat yang hasilnya kosong (termasuk teks cadangannya) dan widget `map`, `gift`, `story`, `schedule` tanpa data. "Belum diisi" hanya saat menyunting; mode Coba sama seperti undangan.
- **Bagian yang isinya hanya data kosong** (tinggi Ikut isi) menjadi setinggi 0 di undangan. Tempatnya tetap ada supaya menu tidak putus.
- **Hadiah dan Ucapan** mendapat ubin di Tambah. Sebelumnya desain dari kosong tidak bisa memasangnya, jadi rekening pasangan tidak bisa tampil.
- **Rekening contoh** ("Bank Central Asia 1234567890") dihapus: undangan yang hanya punya QRIS menampilkannya ke tamu.
- **Studio template** memakai data contoh untuk isian baru, dengan nama dari "Data contoh".

## Review Focus
1. Data acara tidak rapi (daftar bukan array, isi `null`, teks hanya spasi): halaman tamu tetap terbuka, bagian itu tidak tampil (Task 1).
2. Acara kedua di hari lain, atau selesai lewat tengah malam: tanggal yang benar tampil (Task 1).
3. Tautan peta `javascript:` atau `http:`: tidak pernah menjadi tautan (Task 1, 2).
4. Hanya QRIS tanpa rekening, atau rekening tanpa QRIS: tidak ada data contoh (Task 2).
5. Teks sangat panjang tanpa spasi di kartu 390 px: tidak keluar dari layar (Task 2 dan cek layar).

---

### Task 1: Halaman tamu: membaca isian baru

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/event-lists.ts`, `event-lists.test.ts`, `bindings.test.ts`
- Modify: `renderers/blocks/bindings.ts`, `utils/config-normalizer.ts`, `preview/preview-types.ts`

**Interfaces:**
- `interface StoryItem { year: string; title: string; description: string }`, `readStory(value: unknown): StoryItem[]` (paling banyak 6)
- `interface ScheduleItem { title: string; date: string; time: string; venue: string; address: string; mapsUrl: string | null }`, `readSchedule(value: unknown, timeZone: string | null): ScheduleItem[]` (paling banyak 4)
- `interface ContentBindings` berisi sebelas kunci baru, semuanya `string`; `contentBindings(content: Record<string, unknown>, timeZone: string | null, eventDate: string): ContentBindings`
- `BindingContext extends ContentBindings`; `MULTILINE_BINDINGS: ReadonlySet<CanvasBindingKey>`

- [ ] Tes gagal dulu: isian lengkap terbaca dan dirapikan; bukan array, `null`, dan item kosong dibuang; cerita tanpa tahun tetap tampil; tanggal dan rentang jam dengan zona WITA; acara lewat tengah malam menulis tanggalnya sekali; `mapsUrl` hanya `https`; acara kedua di hari yang sama menulis jam saja, di hari lain menulis tanggal; teks cadangan dipakai saat kosong; normalizer menerima kunci baru dan menerima `widgetStyle` pada dua widget baru.
- [ ] `npx tsx --test src/renderers/blocks/event-lists.test.ts src/renderers/blocks/bindings.test.ts` gagal, terapkan, lulus. Commit.

### Task 2: Halaman tamu: menampilkan dan menyembunyikan

**Files:**
- Create: `renderers/blocks/EventLists.tsx`, `renderers/blocks/event-lists.css`, `renderers/blocks/event-data.test.ts`
- Modify: `renderers/themes/generic.tsx`, `renderers/blocks/BlocksRenderer.tsx`, `renderers/blocks/blocks.css`, `renderers/blocks/widget-style.css`

**Interfaces:**
- Consumes: Task 1.
- `StoryList({ items, colors, headingFontClass })`, `ScheduleList({ items, colors, headingFontClass, linksLive })`, `EmptyWidget({ title, headingFontClass, color })` dengan `colors: { heading: string; ink: string; text: string; border: string }`

- [ ] Tes gagal dulu (render server): tiap kunci baru tampil; tamu tidak melihat elemen teks, `map`, `gift`, `story`, `schedule` yang kosong; studio melihat "Belum diisi" dan elemennya bisa dipilih; Coba sama seperti tamu; bagian yang isinya hanya data kosong setinggi 0, bagian dengan hiasan tidak; hanya QRIS tidak memunculkan rekening contoh; dua widget baru dibungkus `gt-ws`; tautan peta tidak aktif saat menyunting; `javascript:` tidak menjadi tautan; HTML di isian ditampilkan sebagai teks.
- [ ] Gagal, terapkan, lulus. Semua fixture lama tetap sama. Commit.

### Task 3: API menerima kunci baru

**Files:** Modify `apps/api-server/src/templates/dto/template-config.dto.ts`; Test `templates/template-blocks.spec.ts`

- [ ] Tes gagal dulu: sebelas kunci teks dan dua widget diterima, `story` dua kali ditolak, `widgetStyle` pada keduanya diterima, kunci asing tetap ditolak. Terapkan, `npx jest template-blocks --maxWorkers=2` lulus. Commit.

### Task 4: Studio: ubin, pilihan, dan data contoh

**Files:**
- Modify (web-admin `app/templates/`): `utils/template-studio-model.ts`, `utils/element-presets.ts`, `utils/studio-blocks.ts`, `components/studio-element-inspector.tsx`, `components/studio/panel-add.tsx`
- Modify (web-invitation): `preview/preview-sample-data.ts`, `app/preview/template/page.tsx`
- Test: `utils/element-presets.test.ts`, tes inspektur, `preview/preview-sample-data.test.ts`

**Interfaces:**
- `ElementPresetKind` bertambah `'story' | 'schedule' | 'gift' | 'wishes'`.
- `sampleContent(sample?: { partnerOneName?: string; partnerTwoName?: string; locationLabel?: string }): Record<string, unknown>`

- [ ] Tes gagal dulu: empat ubin baru membuat widget yang benar dan menolak yang kedua; semua kunci teks punya label dan ada di pilihan, dikelompokkan; kunci di admin sama dengan di halaman tamu dan API; data contoh memakai nama dari "Data contoh" dan tidak dipakai saat membuka desain acara.
- [ ] Gagal, terapkan, lulus. Commit.

### Task 5: Pemeriksaan akhir

- [ ] Semua tes tiga aplikasi, `tsc`, eslint berkas yang berubah, build tiga aplikasi.
- [ ] Di layar, server terpisah: acara dengan isian lengkap dan acara kosong, desain dari kosong, pasang teks dan widget baru, atur gaya, Coba, tayangkan, buka sebagai tamu (390×844), hapus isian lalu cek hilang; studio template memakai data contoh; satu template kode tetap sama.
- [ ] Hapus data uji. Review akhir. Teks PR di `tmp/pr-f4.md`.
