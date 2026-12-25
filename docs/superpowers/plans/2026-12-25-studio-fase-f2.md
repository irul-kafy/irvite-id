# Studio Fase F2 (edit desain per undangan) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin bisa mengedit desain satu undangan di studio, menayangkannya, dan mengembalikan versi lama, tanpa mengubah template atau undangan lain.

**Architecture:** API baru `/api/v1/events/:eventId/design` membaca dan menulis tabel `event_design_versions` dan `event_design_assets` dari F1. Studio yang sama dipakai untuk template dan acara. Yang berbeda hanya hook penyimpanan dan alamat unggah. Pratinjau menerima data acara asli lewat pesan yang sudah ada, dengan satu bagian opsional baru.

**Tech Stack:** NestJS, Prisma, MySQL/TiDB, Jest; Next.js 16, React, `node:test` lewat `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-25-studio-fase-f-design.md` (bagian 6, 7, 8, 11, 12)

## Global Constraints
- Tidak ada migrasi, dependensi baru, atau folder baru di akar repo.
- Teks layar berbahasa Indonesia. Nama berkas `kebab-case`. TypeScript strict. Tidak ada `console.log`.
- Sebelum menulis kode di `web-admin` atau `web-invitation`, baca panduan terkait di `node_modules/next/dist/docs/`.
- SUPER_ADMIN boleh untuk semua acara, ADMIN hanya acaranya sendiri, peran lain ditolak. Acara milik orang lain dijawab 404 `Event not found`.
- Acara `ARCHIVED` hanya bisa dibaca. `TEMPLATE_STUDIO_V2` menjaga rute tulis, bukan rute baca dan bukan halaman tamu.
- Kode konflik: `VERSION_CONFLICT` (409).
- Batas: konfigurasi 256 KB, aset draf 150 MB, 3 video, tanpa slot `thumbnail`. Riwayat 5 versi yang pernah tayang. Aset tanpa pemakai dibersihkan setelah 24 jam.
- Urutan kunci: baris template, baris acara, baris desain. Di dalam transaksi, baris yang menentukan keputusan dibaca dengan `FOR UPDATE`, karena `SELECT` biasa di TiDB membaca keadaan saat transaksi dimulai.
- `isTrustedOrigin` tidak diubah. Pesan pratinjau tidak boleh berisi token, `clientKey`, HTML, atau URL luar.
- Studio template dan enam template kode tidak berubah perilakunya. Tes lama mereka harus lulus tanpa diubah.
- Tes unggah dan hapus berkas hanya di server terpisah dengan `BLOB_READ_WRITE_TOKEN=""` dan `MEDIA_STORAGE_PATH` di folder sementara.
- Perintah berat dijalankan satu per satu, paling banyak 2 worker. Commit lokal per task, tanpa push.

## Review Focus
1. Foto diganti di draf, belum ditayangkan: tamu tetap melihat foto lama, dan foto barunya 404 lewat alamat publik (Task 4).
2. Dua tab menyimpan, menayangkan, atau mengembalikan versi bersamaan: yang terlambat ditolak, tidak menimpa (Task 3, 4).
3. Tiket unggah acara dipakai di acara lain atau di template, dan sebaliknya: ditolak (Task 1, 5).
4. Data diketik di panel Data lalu pindah panel sebelum disimpan: ketikan tetap ada (Task 10).
5. Aset dilepas dari draf, lalu dikembalikan dengan undo pada hari yang sama: asetnya masih ada (Task 4).

---

### Task 1: Alat unggah yang bisa dipakai template dan acara

**Files:**
- Create: `apps/api-server/src/templates/staged-asset-upload.ts`
- Modify: `apps/api-server/src/templates/upload-tickets.ts`, `apps/api-server/src/templates/templates.service.ts`
- Test: `apps/api-server/src/templates/upload-tickets.spec.ts`, `apps/api-server/src/templates/staged-assets.spec.ts`

**Interfaces:**
- Produces:

```ts
// UploadTicketClaims mendapat eventId: string | null. Tiket lama tanpa field ini dibaca sebagai null.
export type AssetOwner = { templateId: string | null; eventId: string | null };
export function issueStagedTickets(storage: MediaStorageService, secret: string, owner: AssetOwner, files: UploadTicketFileDto[]):
  Promise<{ mode: 'direct' } | { mode: 'blob'; files: Array<{ storageKey: string; clientToken: string; ticket: string }> }>;
export function verifyStoredBlobAsset(storage: MediaStorageService, storageKey: string, slot: TemplateAssetSlot): Promise<{ mimeType: string; size: number }>;
export function detectTemplateAsset(buffer: Buffer, slot: TemplateAssetSlot): { mimeType: string; extension: string };
export function assertTicketOwner(claims: UploadTicketClaims, owner: AssetOwner): void;
```

- [ ] **Step 1: Tulis tes yang gagal:** tiket dengan `eventId` A ditolak untuk acara B, untuk template, dan untuk paket template baru (`templateId: null`); tiket template ditolak untuk acara; tiket lama tanpa `eventId` tetap sah untuk templatenya. Semua penolakan memakai `UPLOAD_TICKET_ERROR`.
- [ ] **Step 2:** `npx jest src/templates/upload-tickets.spec.ts src/templates/staged-assets.spec.ts --maxWorkers=2` → FAIL.
- [ ] **Step 3:** Pindahkan fungsi dari `templates.service.ts` tanpa mengubah aturannya. `TemplatesService` memanggil fungsi yang dipindahkan.
- [ ] **Step 4:** `npx jest src/templates --maxWorkers=2` → PASS. Selain tambahan di dua berkas tes itu, tidak ada tes lama yang diubah.
- [ ] **Step 5: Commit** `refactor(api): share staged asset uploads and bind tickets to an owner`.

---

### Task 2: Baca desain acara

**Files:**
- Create: `apps/api-server/src/event-designs/event-designs.controller.ts`, `event-designs.service.ts`, `design-access.ts`, `design-view.ts`
- Modify: `apps/api-server/src/event-designs/event-designs.module.ts`, `apps/api-server/src/media/stored-asset-file.ts`
- Test: `apps/api-server/src/event-designs/event-designs.service.spec.ts`, `event-designs.controller.spec.ts`

**Interfaces:**
- Produces:

```ts
export type DesignLock = 'ARCHIVED' | 'CODED_TEMPLATE' | 'NO_TEMPLATE';
export interface DesignAssetView { id: string; slot: string; order: number; mimeType: string }
export interface DesignVersionView { id: string; versionNo: number; updatedAt: string; publishedAt: string | null;
  config: unknown; assets: DesignAssetView[] }
export interface EventDesignView {
  eventStatus: string;
  lock: DesignLock | null;                       // null = bisa diedit
  origin: { templateId: string | null; templateName: string | null };
  published: DesignVersionView | null;
  draft: (DesignVersionView & { changed: boolean }) | null;
  /** Tampilan yang dilihat tamu saat acara lama belum punya salinan. */
  legacy: { config: unknown; assets: DesignAssetView[] } | null;
}
export function findAccessibleEvent(prisma, eventId: string, user: AuthenticatedUser): Promise<DesignEvent>;
export function assertDesignEditable(event: DesignEvent): void;
export function sameDesign(a: DesignContent, b: DesignContent): boolean;   // urutan kunci JSON diabaikan
// sendStoredAsset(response, asset, rangeHeader, visibility: 'public' | 'private' = 'public')
```

- Rute: `GET /`, `GET /versions` → `Array<{ id, versionNo, status, publishedAt, createdBy }>`, `GET /assets/:assetId/file`. Kontroler `['api/v1/events/:eventId/design', 'events/:eventId/design']`, `@Roles(SUPER_ADMIN, ADMIN)`, `ParseUUIDPipe`.

- [ ] **Step 1: Tulis tes yang gagal:**
  - ADMIN membuka acara admin lain → 404. SUPER_ADMIN → berhasil. Rute tidak menerima STAFF dan TEMPLATE_EDITOR.
  - Template kode → `lock: 'CODED_TEMPLATE'`. Acara diarsipkan → `lock: 'ARCHIVED'`, isinya tetap terbaca.
  - Acara studio tanpa salinan → `published: null` dan `legacy` berisi versi template yang dikunci. Tidak ada penulisan.
  - Draf sama dengan versi tayang, hanya urutan kunci JSON berbeda → `changed: false`. Satu aset berbeda → `changed: true`.
  - `/versions` hanya berisi versi dengan `publishedAt`, terbaru dulu.
  - Berkas: aset acara lain → 404; aset yang hanya ada di draf → terkirim dengan `Cache-Control` diawali `private`; `Range` tetap berfungsi.
- [ ] **Step 2:** `npx jest src/event-designs --maxWorkers=2` → FAIL.
- [ ] **Step 3:** Implementasi → PASS, termasuk `npx jest src/media --maxWorkers=2`.
- [ ] **Step 4: Commit** `feat(api): read an event's own design`.

---

### Task 3: Buat dan simpan draf

**Files:**
- Create: `apps/api-server/src/event-designs/dto/event-design.dto.ts`, `design-rows.ts`, `event-design-drafts.service.ts`
- Modify: `apps/api-server/src/event-designs/event-designs.controller.ts`, `event-designs.module.ts`; `apps/api-server/src/templates/template-versions.service.ts` (validasi konfigurasi dipindah ke fungsi bersama)
- Test: `apps/api-server/src/event-designs/event-design-drafts.service.spec.ts`

**Interfaces:**
- Consumes: `lockTemplateRow`, `copyTemplateDesignToEvent`, `DESIGN_COPY_TX_OPTIONS`, `parseDesignAssets` (F1); Task 2.
- Produces:

```ts
export class CreateDesignDraftDto { from!: 'current' | 'version'; versionId?: string; expectedUpdatedAt?: string }
export class SaveDesignDraftDto { config!: TemplateConfigDto; assets!: Array<{ slot: string; order: number; assetId: string }>; expectedUpdatedAt!: string }
export function lockEventRow(tx: Prisma.TransactionClient, eventId: string): Promise<void>;
/** Semua versi acara, dibaca dengan FOR UPDATE; kolom JSON sudah diurai. */
export function lockDesignVersions(tx: Prisma.TransactionClient, eventId: string): Promise<DesignRow[]>;
// POST /draft dan PATCH /draft mengembalikan DesignVersionView
```

- [ ] **Step 1: Tulis tes yang gagal untuk `POST /draft`:**
  - `current` dengan versi tayang → draf bernomor tertinggi + 1, isi dan `originVersionId` sama.
  - `current` pada acara lama → kunci template, kunci acara, salinan versi 1, lalu draf. Kalau `template_id` acara berubah setelah dibaca → 409.
  - `current` saat draf sudah ada → 409 `VERSION_CONFLICT`.
  - `version` → isi versi itu masuk ke draf. Kalau draf sudah ada, `expectedUpdatedAt` wajib cocok dan baris draf yang sama diganti isinya. Versi yang belum pernah tayang atau milik acara lain → 404.
  - `origin`, `template`, dan `blank` → 400 (menyusul di F3). Acara terkunci → 409. Penanda studio mati → 404.
- [ ] **Step 2: Tulis tes yang gagal untuk `PATCH /draft`:**
  - `expectedUpdatedAt` lama → 409 dengan `currentUpdatedAt`. Draf sudah tidak ada → 409.
  - `assetId` acara lain, slot yang berbeda dari barisnya, posisi ganda, slot `thumbnail`, atau urutan di luar batas → 400.
  - Lebih dari 3 video atau total di atas 150 MB → 400. Ukuran berkas hanya diperiksa saat daftar aset berubah, supaya simpan otomatis tetap ringan.
  - `sampleData` dibuang sebelum disimpan. `updatedAt` hasilnya berbeda dari yang lama.
- [ ] **Step 3:** `npx jest src/event-designs --maxWorkers=2` → FAIL, implementasi, → PASS, termasuk `src/templates`.
- [ ] **Step 4:** Catat `EVENT_DESIGN_DRAFT_CREATE` dan `EVENT_DESIGN_RESTORE` di `activity_logs` (`entityType: 'event_design'`, `eventId` terisi). Tes: simpan otomatis tidak membuat catatan.
- [ ] **Step 5: Commit** `feat(api): create and save event design drafts`.

---

### Task 4: Tayangkan, riwayat, dan bersih-bersih

**Files:**
- Create: `apps/api-server/src/event-designs/config-asset-refs.ts`, `design-cleanup.ts`, `event-design-publish.service.ts`
- Modify: `event-designs.controller.ts`, `event-designs.module.ts`, `event-design-drafts.service.ts`
- Test: `config-asset-refs.spec.ts`, `design-cleanup.spec.ts`, `event-design-publish.service.spec.ts`

**Interfaces:**
- Consumes: `lockEventRow`, `lockDesignVersions` (Task 3); `deleteUnreferencedFiles` (F1).
- Produces:

```ts
/** Posisi aset yang ditampilkan ke tamu. sampleImageOrders tidak ikut karena hanya contoh. */
export function configAssetRefs(config: unknown): Array<{ slot: 'image' | 'ornament' | 'video'; order: number }>;
export const DESIGN_HISTORY_LIMIT = 5;
export function versionsToPrune(rows: DesignRow[]): string[];
/** Menghapus baris aset tanpa pemakai; hasilnya storage key untuk diperiksa setelah commit. */
export function removeUnusedAssets(tx: Prisma.TransactionClient, eventId: string, rowsBefore: DesignRow[], now: Date): Promise<string[]>;
// POST /draft/publish { expectedUpdatedAt } → DesignVersionView & { eventStatus: string }
```

- [ ] **Step 1: Tulis tes yang gagal untuk tayang:** versi lama menjadi `ARCHIVED` dan draf menjadi `PUBLISHED` dengan `publishedAt` dalam satu transaksi; `expectedUpdatedAt` lama → 409 dan tidak ada yang berubah; konfigurasi merujuk foto, ornamen, atau video yang tidak ada di daftar → 400 dengan pesan yang menyebut jenis dan nomornya; ADMIN pemilik acara boleh menayangkan; dicatat sebagai `EVENT_DESIGN_PUBLISH`.
- [ ] **Step 2: Tulis tes yang gagal untuk riwayat:** 7 versi pernah tayang → 5 terbaru tetap ada; salinan awal yang masih dirujuk tetap ada walau lebih tua; draf tidak pernah dipangkas.
- [ ] **Step 3: Tulis tes yang gagal untuk bersih-bersih.** Aset dihapus hanya kalau tiga syarat ini terpenuhi: tidak ada versi yang memakainya, umurnya lebih dari 24 jam, dan semua versi di `rowsBefore` terakhir berubah lebih dari 24 jam lalu. Syarat ketiga membuktikan aset itu sudah menganggur selama 24 jam. Kasus: aset lama dilepas dari draf satu jam lalu → tetap ada. Berkas yang masih dipakai template → tidak dihapus.
- [ ] **Step 4: Tes tamu** di `public-design-assets.spec.ts`: aset baru di draf → 404 sebelum tayang dan terkirim sesudahnya; aset versi sebelumnya tetap terkirim setelah versi baru tayang.
- [ ] **Step 5:** Tes → FAIL, implementasi, → PASS. Bersih-bersih dijalankan di dalam `POST /draft` dan `POST /draft/publish`. Berkas dihapus setelah commit, dan kegagalannya tidak menggagalkan permintaan.
- [ ] **Step 6: Commit** `feat(api): publish event designs and keep five versions`.

---

### Task 5: Unggah aset acara

**Files:**
- Create: `apps/api-server/src/event-designs/event-design-uploads.service.ts`
- Modify: `event-designs.controller.ts`, `event-designs.module.ts`
- Test: `event-design-uploads.service.spec.ts`

**Interfaces:**
- Consumes: Task 1, `findAccessibleEvent`, `assertDesignEditable`, `parseStagedAssetRefs`, `UploadSizeGuard`.
- Produces: `POST /uploads/tickets` dengan `{ files }`; `POST /assets` (JSON `{ assets }` untuk Blob, multipart untuk lokal) → `{ assets: DesignAssetView[] }`.

- [ ] **Step 1: Tulis tes yang gagal:**
  - Unggah selalu membuat baris baru, dan tidak mengubah versi mana pun.
  - Tiket acara lain, tiket template, tiket yang sudah dipakai, slot `thumbnail`, dan `sourceAssetId` → 400.
  - Isi berkas tidak cocok dengan slotnya → 400 dan berkasnya dihapus.
  - Penulisan database gagal → berkas yang baru diunggah dihapus, kecuali yang sudah dirujuk pihak lain.
  - Acara terkunci atau bukan miliknya → ditolak sebelum ada berkas yang disimpan.
- [ ] **Step 2:** Tes → FAIL, implementasi, → PASS. Baris dibuat dalam transaksi yang mengunci baris acara.
- [ ] **Step 3: Commit** `feat(api): upload assets for an event design`.

---

### Task 6: Jalur admin ke API desain

**Files:**
- Create di `apps/web-admin/src/app/api/events/[eventId]/design/`: `design-proxy.ts`, `route.ts`, `versions/route.ts`, `draft/route.ts`, `draft/publish/route.ts`, `uploads/tickets/route.ts`, `assets/route.ts`, `assets/[assetId]/file/route.ts`
- Test: `apps/web-admin/src/app/api/events/[eventId]/design/design-proxy.test.ts`

**Interfaces:**
- Produces: `/api/events/:eventId/design/...` dengan bentuk dan status yang sama dengan API, termasuk `code`.

- [ ] **Step 1: Tulis tes yang gagal:** permintaan tulis dari asal lain → 403; tanpa `auth_token` → 401; ID bukan UUID → 400; 409 beserta `code` diteruskan utuh; rute berkas mengirim token, meneruskan `Range`, dan meneruskan 302.
- [ ] **Step 2:** Implementasi mengikuti `versions-proxy.ts` dan `templates/[templateId]/assets/route.ts`, dengan batas ukuran dan waktu yang sama → PASS.
- [ ] **Step 3: Commit** `feat(admin): proxy routes for event designs`.

---

### Task 7: Pratinjau dengan data acara asli

**Files:**
- Create: `apps/web-invitation/src/preview/preview-event-data.ts`
- Modify: `apps/web-invitation/src/preview/preview-protocol.ts`, `apps/web-invitation/src/app/preview/template/page.tsx`, `apps/web-invitation/src/renderers/themes/generic.tsx`, `apps/web-invitation/src/renderers/blocks/gallery-model.ts`, `apps/web-invitation/src/components/media-gallery.tsx`
- Test: `preview-event-data.test.ts`, `preview-protocol.test.ts`, `gallery-model.test.ts`

**Interfaces:**
- Produces:

```ts
// PreviewMessagePayload.event?: PreviewEventData
export interface PreviewEventData {
  title: string; description: string | null; eventDate: string; locationDetails: string | null;
  content: Record<string, unknown>;
  media: Array<{ type: 'PHOTO' | 'VIDEO' | 'AUDIO'; slot: string; order: number; blob: Blob; rev?: string }>;
}
export function applyPreviewEvent(sample: PublicInvitationResponse, event: PreviewEventData, mediaUrls: string[]): PublicInvitationResponse;
// GenericTheme mendapat prop realData?: boolean (bawaan false)
```

- [ ] **Step 1: Tulis tes yang gagal:**
  - Pesan tanpa `event` → hasil sama persis dengan sekarang.
  - `event` dengan tanggal tidak sah → bagian `event` dibuang, desain tetap tampil. Satu foto tidak sah → hanya foto itu yang dibuang.
  - `content` hanya berisi 15 field definisi studio; `clientKey`, `integrations`, dan field lain dibuang.
  - Nama, tanggal, lokasi, foto utama, galeri, QRIS, dan musik acara tampil menggantikan contoh Reza & Amira. Acara tanpa foto tidak menampilkan foto contoh.
  - `galleryPhotosFor` dengan `realData` memakai foto acara dan membiarkan `blob:` tanpa awalan `/api-proxy`. Tamu asli tetap mendapat `/api-proxy`.
- [ ] **Step 2:** `npx tsx --test` untuk ketiga berkas → FAIL, implementasi, → PASS. URL blob foto acara dipakai ulang dan dilepas dengan cara yang sama seperti aset desain.
- [ ] **Step 3: Commit** `feat(web): preview a design with the event's own data`.

---

### Task 8: Studio yang bisa dipakai untuk template dan acara

**Files:**
- Create di `apps/web-admin/src/app/templates/`: `utils/studio-target.ts`, `components/studio/use-studio-assets.ts`, `components/studio/use-draft-autosave.ts`
- Modify: `components/studio/use-studio-persistence.ts`, `use-image-assets.ts`, `use-video-assets.ts`, `studio-shell.tsx`, `utils/asset-upload.ts`, `utils/load-stored-assets.ts`
- Test: `utils/studio-target.test.ts`, `utils/asset-upload.test.ts`, `utils/load-stored-assets.test.ts`

**Interfaces:**
- Produces:

```ts
export type StudioTarget = { kind: 'template'; templateId?: string } | { kind: 'event'; eventId: string };
export interface StudioEndpoints { tickets: string; assets: string | null; assetFile(id: string): string; scope: string }
export function studioEndpoints(target: StudioTarget): StudioEndpoints;
// stageAssets(items, { endpoints, ... }); loadStoredAssets(assets, fetch, signal, assetFile)
// useStudioAssets: previewAssets, upsertLocalAsset, upsertSavedAsset, dropAsset, status muat
// StudioShell: prop usePersistence, konstanta tingkat modul (bawaan useStudioPersistence)
```

- [ ] **Step 1: Tulis tes yang gagal:** alamat template sama persis dengan yang dipakai sekarang; alamat acara mengarah ke `/api/events/:id/design/...`; tiket yang disimpan untuk template tidak dipakai ulang untuk acara.
- [ ] **Step 2:** Pindahkan keadaan aset dan pengatur simpan otomatis ke dua hook bersama. `useStudioPersistence` tetap mengembalikan bentuk `StudioPersistence` yang sama.
- [ ] **Step 3:** Semua tes `src/app/templates` → PASS tanpa mengubah harapan tes lama, lalu `npx tsc --noEmit`.
- [ ] **Step 4: Cek di layar:** studio template di lokal, server terpisah: buka, unggah foto, tunggu simpan otomatis, simpan manual, tayangkan → sama seperti sebelumnya.
- [ ] **Step 5: Commit** `refactor(admin): separate studio storage from the studio itself`.

---

### Task 9: Studio untuk acara

**Files:**
- Create: `apps/web-admin/src/app/events/[eventId]/design/page.tsx`, `use-event-design-persistence.ts`, `apps/web-admin/src/app/events/utils/event-design.ts`, `load-event-preview-data.ts`
- Modify: `apps/web-admin/src/app/templates/utils/studio-layout.ts` (`isStudioRoute`), `components/studio/studio-shell.tsx`, `studio-top-bar.tsx`, `use-preview-bridge.ts`, `components/studio-persiapan-panel.tsx`
- Test: `apps/web-admin/src/app/events/utils/event-design.test.ts`, `load-event-preview-data.test.ts`, `studio-layout.test.ts`, `use-preview-bridge.test.ts`

**Interfaces:**
- Consumes: Task 6, 7, 8.
- Produces:

```ts
export type DesignSaveStep = 'uploadAssets' | 'createDraft' | 'saveDraft' | 'publish';
export function planDesignSave(a: { hasDraft: boolean; hasDirtyAssets: boolean; publish: boolean }): DesignSaveStep[];
export function draftAssetList(assets: readonly LocalAssetBlob[]): Array<{ slot: string; order: number; assetId: string }>;
export function assetListChanged(saved: readonly DesignAssetRef[], current: readonly DesignAssetRef[]): boolean;
export function publishedMessage(versionNo: number, eventStatus: string): string;
export function buildPreviewEvent(event: EventDetail, media: LoadedEventMedia[]): PreviewEventData;
```

- [ ] **Step 1: Tulis tes yang gagal:**
  - Urutan simpan: unggah, buat draf, simpan draf, tayangkan. Unggah lebih dulu supaya daftar aset sudah punya ID.
  - Mengganti musik atau menghapus video saja sudah dihitung sebagai perubahan. Aset yang belum terunggah menahan simpan otomatis.
  - Aset yang gagal dimuat tetap ada di daftar yang dikirim, jadi gangguan jaringan tidak menghapusnya dari desain.
  - Pesan tayang: acara `PUBLISHED` → "Desain ditayangkan (versi N). Tamu melihatnya saat membuka undangan." Selain itu → "Desain siap. Tamu baru bisa membukanya setelah acara dipublikasikan."
  - `buildPreviewEvent` membuang `clientKey` dan field di luar definisi studio.
  - `/events/<id>/design` dan `/events/<id>/design/` adalah rute studio; `/events/<id>` bukan.
- [ ] **Step 2: Implementasi hook** `useEventDesignPersistence(options): StudioPersistence`. Melepas aset hanya mengubah daftar draf dan tidak memanggil `DELETE`. Konflik 409 menghentikan simpan otomatis dan menampilkan `VERSION_CONFLICT_MESSAGE`.
- [ ] **Step 3: Implementasi halaman.** Acara tanpa salinan memanggil `POST /draft { from: 'current' }` saat dibuka. Acara dengan salinan tidak menulis apa pun sampai ada perubahan. Terkunci atau penanda studio mati → pesan dan tombol kembali.
- [ ] **Step 4: Sesuaikan studio untuk acara.** Tombol "Simpan draf" dan "Tayangkan desain" untuk ADMIN dan SUPER_ADMIN. Nama tampil sebagai judul acara dan tidak bisa diubah di sini. Kode template, thumbnail, kategori, duplikat, impor, dan pemeriksaan khusus katalog tidak tampil. Tombol kembali menuju `/events/:id?tab=design`.
- [ ] **Step 5:** Tes → PASS, `npx tsc --noEmit`. **Commit** `feat(admin): edit one invitation in the studio`.

---

### Task 10: Panel Data berisi data acara

**Files:**
- Create: `apps/web-admin/src/app/events/[eventId]/design/event-data-panel.tsx`
- Modify: `apps/web-admin/src/app/events/[eventId]/components/template-content-editor.tsx`, `components/studio/studio-shell.tsx`, `design/page.tsx`
- Test: `apps/web-admin/src/app/events/utils/event-data-panel.test.ts`

**Interfaces:**
- Consumes: `TemplateContentEditor` (prop baru opsional `saveLabel`, `onDirtyChange`), `buildPreviewEvent` (Task 9).
- Produces: prop `StudioShell.dataPanel?: React.ReactNode`, menggantikan panel data contoh pada acara.

- [ ] **Step 1: Tulis tes yang gagal:** panel memuat tombol "Simpan data" dan keterangan "Data acara langsung terlihat tamu setelah disimpan."; tab Konten yang lama tetap memakai label lamanya; panel tetap terpasang (hanya disembunyikan) saat panel lain dibuka.
- [ ] **Step 2:** Implementasi. Judul, tanggal, dan lokasi ditampilkan dengan tautan "Ubah tanggal dan lokasi" ke `/events/:id/edit` di tab baru, supaya aturan zona waktu tetap di satu formulir. Data dan foto acara dimuat ulang saat tab studio aktif lagi, kecuali data yang sedang diketik.
- [ ] **Step 3:** Menyimpan data memperbarui pratinjau tanpa mengubah draf desain. Data yang belum disimpan memunculkan peringatan saat halaman ditutup.
- [ ] **Step 4:** Tes → PASS. **Commit** `feat(admin): edit the event's data inside the studio`.

---

### Task 11: Tab Desain dan Riwayat

**Files:**
- Create: `apps/web-admin/src/app/events/[eventId]/components/event-design-tab.tsx`, `event-design-history.tsx`
- Modify: `apps/web-admin/src/app/events/[eventId]/page.tsx`, `apps/web-admin/src/app/activity-logs/page.tsx`
- Test: `apps/web-admin/src/app/events/utils/event-design.test.ts`, `apps/web-admin/src/app/activity-logs/activity-logs-ui.test.ts`

**Interfaces:**
- Consumes: Task 6, `DraftPreviewFrame`, `buildPreviewEvent`.
- Produces: `designSummary(view: EventDesignView): { origin: string; live: string; draft: string | null; canEdit: boolean; notice: string | null }`.

- [ ] **Step 1: Tulis tes yang gagal untuk `designSummary`:** "Asal: Senja Danau (template studio)"; "Tayang: versi 3 · 25 Des 2026, 14.10" (zona Asia/Jakarta); "Draf: ada perubahan yang belum ditayangkan" hanya saat `changed`; template kode → "Template ini tidak bisa diedit di studio." dan `canEdit: false`; template asal sudah dihapus → "Asal: template sudah dihapus".
- [ ] **Step 2:** Implementasi tab `design` berlabel "Desain", hanya untuk ADMIN dan SUPER_ADMIN. Pratinjau HP memakai desain yang sedang tayang dan data acara asli. Tombol "Edit desain" dan "Riwayat". "Ganti desain" belum ditampilkan karena menyusul di F3.
- [ ] **Step 3: Riwayat:** daftar versi tayang dengan "Kembalikan". Konfirmasi hanya muncul kalau draf berisi perubahan. Setelah berhasil: "Versi N disalin ke draf. Periksa di studio, lalu tayangkan." Konflik → muat ulang keadaan dan tampilkan pesan konflik.
- [ ] **Step 4:** Log aktivitas `EVENT_DESIGN_*` diberi label "Desain Undangan". Tes → PASS, `npx tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(admin): design tab and version history for an event`.

---

### Task 12: Pembuktian menyeluruh

- [ ] **Step 1:** Semua tes API, web-invitation, dan web-admin, `tsc`, `eslint` pada berkas yang berubah, dan build ketiga aplikasi → lulus, angkanya dicatat.
- [ ] **Step 2: Alur utama di layar** (server terpisah, 1280×800 dan 390×844). Dua acara, A dan B, dari template studio yang sama. Di A: ubah teks dan ganti foto → tamu A masih melihat desain lama. Tayangkan → tamu A melihat desain baru. Tangkapan layar B dan template sebelum dan sesudahnya identik.
- [ ] **Step 3: Kembalikan** versi 1 di A → tamu belum berubah, draf berisi versi 1. Tayangkan → tampilan kembali seperti semula.
- [ ] **Step 4: Dua tab** membuka studio A. Simpan di tab pertama, lalu di tab kedua → tab kedua mendapat pesan konflik dan isi tab pertama tidak tertimpa.
- [ ] **Step 5: Acara lama** tanpa salinan: buka tab Desain (tidak ada baris baru), tekan Edit desain → salinan dibuat, tampilan tamu identik.
- [ ] **Step 6: Hak akses:** ADMIN membuka desain acara admin lain lewat alamat langsung → ditolak. Acara diarsipkan dan template kode tidak bisa diedit.
- [ ] **Step 7: Panel Data:** ubah nama, pindah panel, kembali (ketikan masih ada), simpan → pratinjau dan halaman tamu memuat nama baru.
- [ ] **Step 8: Bersamaan:** 20 kali simpan dan tayang pada saat yang sama lewat API lokal → selalu tepat satu versi tayang dan paling banyak satu draf.
- [ ] **Step 9:** Daftar data uji yang dibuat di langkah ini, lalu hapus.
- [ ] **Step 10:** Satu peninjau independen membaca seluruh perubahan. Temuannya diverifikasi dan diperbaiki, lalu tes terkait diulang.
- [ ] **Step 11:** Tulis judul dan deskripsi PR di `tmp/pr-f2.md`. Tidak ada langkah database untuk rilis ini.

## Batas yang diterima
- Bersih-bersih berjalan saat draf dibuat atau desain ditayangkan. Kalau sebuah undangan tidak pernah diedit lagi, aset terakhir yang tidak terpakai tetap tersimpan.
- Tamu yang sudah membuka halaman melihat desain baru setelah memuat ulang.
- Judul, tanggal, dan lokasi acara diubah lewat formulir acara, bukan langsung di panel Data.
