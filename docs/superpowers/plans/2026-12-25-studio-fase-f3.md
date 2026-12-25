# Studio Fase F3 (kosong, ganti desain, reset) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin bisa mengganti desain satu undangan dengan template studio lain atau mulai dari kosong, melihat bagian mana yang sudah berbeda dari asalnya, dan mengembalikannya, tanpa menyentuh data acara dan tanpa mengubah yang dilihat tamu sebelum ditayangkan.

**Architecture:** `POST /design/draft` menerima tiga sumber baru (`template`, `blank`, `origin`). Ganti desain menulis salinan awal yang tidak pernah diedit ditambah draf; saat draf tayang, `events.template_id` ikut pindah. Reset terjadi di studio (bisa di-undo) dengan membandingkan desain yang dibuka dengan salinan awal dari `GET /design`. Acara tanpa template tetapi punya desain sendiri dianggap acara studio di semua tempat yang memeriksa isi.

**Tech Stack:** NestJS, Prisma, MySQL/TiDB, Jest; Next.js 16, React, `node:test` lewat `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-25-studio-fase-f-design.md` (bagian 6, 7, 8, 9)

## Global Constraints
- Tidak ada migrasi, dependensi baru, atau folder baru di akar repo.
- Teks layar berbahasa Indonesia. Nama berkas `kebab-case`. TypeScript strict. Tidak ada `console.log`.
- Baca panduan terkait di `node_modules/next/dist/docs/` sebelum menulis kode web.
- Ganti desain hanya mengganti draf. Data acara, foto acara, tamu, RSVP, dan ucapan tidak disentuh.
- Acara dengan template kode tidak bisa memakai Ganti desain. Acara `ARCHIVED` hanya bisa dibaca. `TEMPLATE_STUDIO_V2` menjaga rute tulis.
- Urutan kunci: baris template (kalau dua, urut id), baris acara, baris desain. Bacaan yang menentukan keputusan memakai `FOR UPDATE`.
- Konflik: `VERSION_CONFLICT` (409). Draf yang ada hanya ditimpa dengan `expectedUpdatedAt` yang cocok.
- Pesan persis: "Tayangkan desain undangan dulu."
- Desain dari kosong dikirim ke tamu dengan `themeCode: "GENERIC"`. Enam template kode tidak mendapat query tambahan.
- Studio template dan enam template kode tidak berubah perilakunya.
- Perintah berat satu per satu, paling banyak 3 worker. Commit lokal per task, tanpa push.

## Keputusan
- **Konfigurasi kosong** dikirim web-admin (`createBlankStudioConfig()`), lalu divalidasi server dengan validator yang sama. Jadi hanya ada satu definisi "kosong".
- **Asal** dikirim sebagai `originDesign: { config, assets } | null` di `GET /design`, dari `originVersionId` milik draf, atau milik versi tayang kalau tidak ada draf.
- **Asal berformat lama** diubah ke format bagian dengan cara yang sama seperti saat studio membuka desain. Karena id hasil ubahan acak, bagian dan elemennya dipasangkan ke desain yang dibuka: bagian menurut jenis, elemen menurut id, lalu label dan jenis.
- **"Bagian" untuk reset:** tiap blok (Sampul termasuk efek bukanya), Gaya (warna dan huruf), Lagu (berkas dan putar otomatis), dan blok asal yang dihapus. Urutan dan sisanya kembali lewat reset seluruh desain.
- **Berkas saat reset:** berkas asal kembali ke posisinya. Foto tambahan tetap di Aset. Kalau posisi itu sekarang dipakai bagian lain dengan berkas berbeda, reset per bagian ditolak dengan penjelasan.
- **Undo** mengembalikan konfigurasi dan berkas yang ditukar reset.
- **Definisi isi acara tanpa template:** `GET /design/definition`.

## Review Focus
1. Desain diganti dan ditayangkan saat acara sudah tayang dan isinya terisi: isi, foto, tamu, dan ucapan tetap ada dan tetap tampil (Task 2, 3).
2. Template asal dihapus sebelum draf ditayangkan: tetap tayang, `template_id` kosong (Task 2).
3. Ganti ke template yang sama dua kali, atau kembali ke template lama: berkas yang sudah dimiliki acara dipakai lagi, tidak gagal karena baris ganda (Task 1).
4. Video atau lagu dihapus lalu bagiannya dikembalikan, lalu undo: berkas dan tata letak sama-sama kembali (Task 5).
5. Kembalikan bagian yang widget-nya sudah dipasang di bagian lain: ditolak dengan alasan, bukan membuat desain yang tidak bisa disimpan (Task 5).

---

### Task 1: Server: draf dari template, kosong, atau asal

**Files:**
- Create: `apps/api-server/src/event-designs/template-first-copy.ts`
- Modify: `dto/event-design.dto.ts`, `event-design-drafts.service.ts`, `design-access.ts`, `design-cleanup.ts`, `design-db.fake-spec.ts` (semua di `event-designs/`)
- Test: `event-design-drafts.service.spec.ts`, `design-cleanup.spec.ts`

**Interfaces:**
- Produces: `CreateDesignDraftDto.from: 'current' | 'origin' | 'version' | 'template' | 'blank'`, `templateId?`, `config?`.
- Produces: `addTemplateFirstCopy(tx, { eventId, templateId, versionNo, createdBy }): Promise<DesignSource & { config }>`: membuat baris `ARCHIVED` dengan `publishedAt` null dan `originVersionId` dirinya sendiri; memakai lagi baris aset dengan `storageKey` yang sama; melempar 400 "Template ini tidak tersedia." kalau bukan `GENERIC` atau bukan `AVAILABLE`.
- `DesignLock` tidak lagi punya `NO_TEMPLATE`.

- [ ] Tes gagal dulu: ganti template membuat salinan awal dan draf, versi tayang tidak berubah; aset dipakai lagi; sampleData dibuang; memakai versi template terbaru yang tayang; kosong tanpa asal dan sumber; asal mengembalikan salinan awal; draf yang ada butuh token; template kode, diarsipkan, dan draf template ditolak; acara tanpa template bisa mulai dari kosong dan dari template; acara lama mendapat salinan tayang dulu; kunci template sebelum acara; salinan awal lama yang tidak dirujuk ikut dibersihkan; log `EVENT_DESIGN_CHANGE`.
- [ ] Jalankan, lihat gagal. Terapkan. Jalankan `npx jest event-designs --maxWorkers=2`, lulus. Commit.

### Task 2: Server: tayangkan, tampilan, dan aturan tanpa template

**Files:**
- Create: `apps/api-server/src/event-designs/own-design.ts`
- Modify: `event-design-publish.service.ts`, `event-designs.service.ts`, `event-designs.controller.ts`, `design-view.ts`, `active-design.ts`, `events/events.service.ts`, `invitations/invitations.service.ts`, `media/media.service.ts`, `orders/orders.service.ts`
- Test: spec masing-masing

**Interfaces:**
- Produces: `OWN_DESIGN_TEMPLATE: TemplateRef`; `contentTemplate(prisma, { id, template }): Promise<TemplateRef | null>`; `assertEventPublishable(prisma, eventId, templateId): Promise<void>`.
- Produces: `EventDesignView.origin: DesignSourceView`, `draft.source: DesignSourceView`, `originDesign`, dengan `DesignSourceView = { kind: 'template' | 'blank' | 'none'; templateId; templateName }`.
- Produces: `GET /design/definition` dengan bentuk yang sama seperti `GET /templates/:id/definition`; `usesOwnDesign: boolean` di `GET /events/:id`.

- [ ] Tes gagal dulu: tayang memindahkan `template_id` dan `template_version_id`; kosong membuatnya null; template yang sudah dihapus menjadi null; kunci template sebelum acara; halaman tamu tanpa template memakai desain dengan `GENERIC` dan isi yang tervalidasi, tanpa desain tetap seperti dulu; isi dan media acara kosong diterima; publikasi acara ditolak dengan pesan persis di formulir acara dan di pesanan; pindah dari desain kosong ke template kode menghapus desain lamanya.
- [ ] Terapkan. Jalankan seluruh tes api. Commit.

### Task 3: Admin: Ganti desain di tab Desain

**Files:**
- Create: `apps/web-admin/src/app/events/[eventId]/components/event-design-change.tsx`, `apps/web-admin/src/app/api/events/[eventId]/design/definition/route.ts`
- Modify: `event-design-tab.tsx`, `events/utils/event-design.ts`, `open-event-design.ts`, `template-content-editor.tsx`, `media-manager.tsx`, `event-data-panel.tsx`, `events/[eventId]/page.tsx`, `load-event-preview-data.ts`
- Test: `event-design.test.ts`, `open-event-design.test.ts`

**Interfaces:**
- Produces: `changeDesign(eventId, choice: { kind: 'blank' } | { kind: 'template'; id; name }, draft, api): Promise<{ ok; message }>`; `studioTemplates(rows): StudioTemplateChoice[]`; `contentDefinitionUrl(eventId, templateId, usesOwnDesign): string | null`.

- [ ] Tes gagal dulu: badan permintaan untuk kedua pilihan, token draf ikut dikirim, konflik dan penolakan dalam bahasa Indonesia, hanya template studio yang tersedia yang ditawarkan, ringkasan asal untuk kosong, template terhapus, dan draf dari template lain; studio menolak acara tanpa desain dengan petunjuk.
- [ ] Terapkan. Jalankan tes, tsc, eslint. Commit.

### Task 4: Studio: membandingkan dengan asal

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/origin-diff.ts`
- Test: `origin-diff.test.ts`

**Interfaces:**
- Produces: `buildOrigin(stored: { config; assets }, opened: TemplateConfigV1): OriginDesign`; `originChanges(config, files: ReadonlyMap<string, string>, origin): OriginChanges` = `{ blocks: ReadonlySet<string>; removed: StudioBlock[]; style: boolean; music: boolean; any: boolean }`; `planReset(config, files, origin, part: ResetPart): ResetPlan` = `{ ok: true; config; files: FileChange[] } | { ok: false; message }`, dengan `ResetPart = { kind: 'all' | 'style' | 'music' } | { kind: 'block'; id: string }` dan `FileChange = { slot; order; asset: StudioAssetItem | null }`.

- [ ] Tes gagal dulu: desain yang baru dibuka tidak punya tanda, juga untuk format lama yang diubah; satu elemen digeser menandai bloknya saja; sembunyi lalu tampil tidak menandai; foto dan video yang berbeda berkas menandai; blok terhapus kembali ke tempatnya; reset gaya tidak menyentuh blok; reset semua menghilangkan semua tanda; posisi berkas yang dipakai bagian lain, widget ganda, dan batas bagian ditolak dengan alasan.
- [ ] Terapkan. Jalankan. Commit.

### Task 5: Studio: tanda "Diubah", tombol Kembalikan, undo berkas

**Files:**
- Create: `apps/web-admin/src/app/templates/components/studio/use-origin-reset.ts`, `origin-changes.tsx`, `apps/web-admin/src/app/templates/utils/file-steps.ts`
- Modify: `studio-shell.tsx`, `panel-blocks.tsx`, `studio.css`, `use-studio-persistence.ts`, `use-event-design-persistence.ts`
- Test: `file-steps.test.ts`, `panel-blocks.test.ts`, `origin-changes.test.ts`

- [ ] Tes gagal dulu: langkah berkas ikut undo dan redo hanya untuk perpindahan yang tepat; baris blok menampilkan "Diubah" dan tombolnya hanya saat berbeda; tanpa asal tidak ada tombol.
- [ ] Terapkan. Jalankan seluruh tes admin, tsc, eslint. Commit.

### Task 6: Pemeriksaan akhir

- [ ] Seluruh tes tiga aplikasi, tsc, eslint, dan build tiga aplikasi.
- [ ] Layar 1280x800 dan 390x844 di server terpisah: ganti template, tamu tetap melihat desain lama, tayangkan, tamu melihat desain baru dengan isi yang sama; mulai kosong; tanda Diubah; reset per bagian, reset semua, undo; publikasi acara ditolak; enam template kode tetap sama.
- [ ] Review akhir, perbaiki temuan, siapkan teks PR di `tmp/`.
