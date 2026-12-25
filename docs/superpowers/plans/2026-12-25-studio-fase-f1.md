# Studio Fase F1 (data dan foto aman) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pesanan dari template studio menyimpan nama dan foto, dan perubahan aset template tidak pernah mengubah undangan yang sudah dibuat.

**Architecture:** Dua tabel baru menyimpan salinan desain milik acara (konfigurasi + daftar aset). Salinan dibuat saat acara dibuat, atau tepat sebelum aset template induknya berubah. Berkas fisik dipakai bersama dan hanya dihapus bila tidak ada baris yang merujuknya. Logika salinan berupa fungsi yang menerima `tx`, seperti `guests/utils/guest-quota-lock.ts`, sehingga konstruktor service tidak berubah.

**Tech Stack:** NestJS, Prisma (MySQL/TiDB), Jest, Next.js 16, `node:test` lewat `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-25-studio-fase-f-design.md`

## Global Constraints

- Migrasi hanya dijalankan di database lokal. Production dijalankan user, **sebelum** merge.
- Migrasi hanya menambah tabel. Tidak ada kolom atau data lama yang diubah.
- Enam template kode (`renderer = CODED`) tidak mendapat query tambahan dan tidak berubah tampilannya.
- Salinan hanya untuk `renderer = GENERIC`. Desain dari kosong (acara tanpa template) menyusul di F3.
- `sampleData` dan slot `thumbnail` tidak ikut disalin.
- **Pembacaan yang menentukan salinan memakai `SELECT ... FOR UPDATE`.** Di TiDB, `SELECT` biasa setelah kunci tetap membaca data saat transaksi dimulai, jadi salinan bisa merujuk aset yang baru dihapus. MySQL lokal tidak menunjukkan masalah ini.
- Urutan kunci selalu: baris template, lalu baris acara. Kunci template diambil sebelum `event.create`.
- Berkas hanya dihapus kalau tidak ada baris di `template_assets` dan `event_design_assets` yang memakainya. Bila pengecekan gagal, berkas dipertahankan.
- Nama berkas `kebab-case`, tabel dan kolom `snake_case` lewat `@map`, tanpa `console.log`, teks UI bahasa Indonesia.
- `apps/api-server/src/templates/utils/config-validator.ts` tidak disentuh (bukan UTF-8).
- Pertahankan akhir baris berkas yang ada (banyak yang CRLF).
- Sebelum mengubah `web-invitation`: baca panduan terkait di `node_modules/next/dist/docs`.
- Perintah berat dijalankan satu per satu lewat `light.cjs`. Commit lokal per tugas, tidak ada push.

## Review Focus

1. **Aset template diganti saat ada acara lama tanpa salinan:** undangan lama tetap memakai foto lama (Task 5).
2. **Dua permintaan bersamaan (pesanan masuk saat foto template dihapus):** tidak ada salinan yang merujuk berkas terhapus (Task 4, 5, dan 6, lewat kunci baris template).
3. **Tabel baru belum ada di database:** halaman tamu tetap tampil dengan cara lama (Task 7).
4. **UUID aset milik acara yang belum dipublikasikan atau sudah kedaluwarsa:** 404 (Task 7).
5. **Acara dihapus permanen saat fotonya masih dipakai template atau acara lain:** berkas tetap ada (Task 8).

---

### Task 1: Tabel desain acara

**Files:**
- Modify: `packages/database/prisma/schema.prisma`
- Create: `packages/database/prisma/migrations/20261225000000_event_designs/migration.sql`

**Interfaces:**
- Produces: `prisma.eventDesignVersion`, `prisma.eventDesignAsset`, relasi `Event.designVersions` dan `Event.designAssets`.

- [ ] **Step 1: Tambah model** ke `schema.prisma`, plus `designVersions EventDesignVersion[]` dan `designAssets EventDesignAsset[]` pada model `Event`:

```prisma
model EventDesignVersion {
  id                      String                @id @default(uuid())
  eventId                 String                @map("event_id")
  versionNo               Int                   @map("version_no")
  status                  TemplateVersionStatus @default(DRAFT)
  config                  Json
  // [{ slot, order, assetId }]: aset milik versi ini
  assets                  Json
  // Salinan awal dari template (tidak pernah diedit); kosong bila mulai dari kosong
  originVersionId         String?               @map("origin_version_id")
  sourceTemplateId        String?               @map("source_template_id")
  sourceTemplateVersionId String?               @map("source_template_version_id")
  createdBy               String?               @map("created_by")
  changelog               String?               @db.Text
  createdAt               DateTime              @default(now()) @map("created_at")
  updatedAt               DateTime              @updatedAt @map("updated_at")
  publishedAt             DateTime?             @map("published_at")

  event Event @relation(fields: [eventId], references: [id], onDelete: Cascade)

  @@unique([eventId, versionNo])
  @@index([eventId, status])
  @@map("event_design_versions")
}

model EventDesignAsset {
  id         String   @id @default(uuid())
  eventId    String   @map("event_id")
  slot       String   @db.VarChar(50)
  storageKey String   @map("storage_key")
  mimeType   String   @map("mime_type") @db.VarChar(100)
  createdAt  DateTime @default(now()) @map("created_at")

  event Event @relation(fields: [eventId], references: [id], onDelete: Cascade)

  @@unique([eventId, storageKey])
  @@index([storageKey])
  @@map("event_design_assets")
}
```

- [ ] **Step 2: Buat SQL** dengan `prisma migrate diff` dari skema `origin/main` ke skema baru. Hasilnya hanya boleh berisi `CREATE TABLE` dan `ADD CONSTRAINT` untuk dua tabel itu.
- [ ] **Step 3:** Hentikan server API lokal (mengunci mesin Prisma di Windows). Jalankan migrasi di database lokal setelah memastikan host `localhost`, lalu `prisma generate`.
- [ ] **Step 4:** `prisma migrate status` → "Database schema is up to date", `prisma migrate diff` skema ke database → kosong, dan `tsc` API → lulus.
- [ ] **Step 5: Commit** `feat(db): tables for per-event invitation designs`.

---

### Task 2: Data mempelai untuk template studio

**Files:**
- Modify: `apps/api-server/src/templates/definitions/template-definition.registry.ts`
- Modify: `apps/api-server/src/templates/definitions/template-content.validator.ts`
- Modify: `apps/api-server/src/events/events.service.ts`, `apps/api-server/src/invitations/invitations.service.ts`, `apps/api-server/src/media/media.service.ts`, `apps/api-server/src/templates/templates.service.ts`
- Test: `apps/api-server/src/templates/definitions/generic.definition.spec.ts` (baru), `apps/api-server/src/events/events.service.spec.ts`, `apps/api-server/src/invitations/invitations.service.spec.ts`
- Test: `apps/web-invitation/src/customizer/template-customizer.test.ts`

**Interfaces:**
- Produces:
  - `type TemplateRef = { themeCode: string; renderer?: string | null }`
  - `resolveTemplateDefinition(template: TemplateRef | string | null | undefined): TemplateDefinition | undefined` di registry. `renderer === 'GENERIC'` selalu menghasilkan `GENERIC_TEMPLATE_DEFINITION`, selain itu berdasarkan `themeCode`.
  - `validateEventContent(content: unknown, template: TemplateRef | string | null | undefined)`

- [ ] **Step 1: Tulis tes yang gagal** di `generic.definition.spec.ts`:

```ts
const studio = { themeCode: 'SENJA_DANAU', renderer: 'GENERIC' };

it('menyimpan data mempelai untuk template studio', () => {
  const content = { partnerOneName: 'Amira', partnerTwoName: 'Reza', openingText: 'Halo' };
  expect(validateEventContent(content, studio)).toMatchObject(content);
});

it('zona waktu tidak wajib', () => {
  expect(() => validateEventContent({ partnerOneName: 'Amira', partnerTwoName: 'Reza' }, studio)).not.toThrow();
});

it('tetap menolak field yang tidak dikenal', () => {
  expect(() => validateEventContent({ hack: 1 }, studio)).toThrow('Undeclared content field: hack');
});

it('template kode tetap memakai definisinya sendiri', () => {
  expect(resolveTemplateDefinition({ themeCode: 'AETHERIA', renderer: 'CODED' })).toBe(AETHERIA_DEFINITION);
});

it('slot foto studio', () => {
  const slots = GENERIC_TEMPLATE_DEFINITION.mediaSlots.map((s) => [s.key, s.mediaType, s.maxItems]);
  expect(slots).toEqual([
    ['hero', 'PHOTO', 1],
    ['gallery', 'PHOTO', 24],
    ['qris', 'PHOTO', 1],
    ['bg-music', 'AUDIO', 1],
  ]);
});
```

- [ ] **Step 2:** `npx jest src/templates/definitions/generic.definition.spec.ts` → FAIL.
- [ ] **Step 3: Isi definisi.** `contentFields` = field Aetheria (`partnerOneName`, `partnerTwoName`, `partnerOneFullName`, `partnerTwoFullName`, `partnerOneFamily`, `partnerTwoFamily`, `timeZone`, `openingText`, `statement`, `prayer`, `prayerSource`, `closingMessage`, `ceremonies`, `story`, `giftAccounts`) dengan batas yang sama, disalin sebagai data baru supaya Aetheria tidak ikut berubah. `timeZone` tanpa `required`.
- [ ] **Step 4: Pakai di semua pemanggil.** Tambahkan `renderer: true` pada setiap `select` template yang isinya divalidasi:
  - `events.service.ts`: `verifyTemplateExists`, `create`, `update`, `resolvePublic`, `createPublicDraft`, `sanitizeClientDraftContent(rawContent, template: TemplateRef)`, dan penyimpanan foto pesanan.
  - `invitations.service.ts`: kedua `select` (utama dan cadangan) serta `validateEventContent`.
  - `media.service.ts` dan `templates.service.getDefinition`: ganti pemilihan manual dengan `resolveTemplateDefinition`.
- [ ] **Step 5: Tes alur pesanan** di `events.service.spec.ts`: `createPublicDraft` dengan template `{ themeCode: 'SENJA_DANAU', renderer: 'GENERIC' }`, isi Amira dan Reza, foto `hero` dan `gallery` → `event.create` menerima `content.partnerOneName = 'Amira'`, slug diawali `amira-reza-`, judul memuat `Amira & Reza`, dan `media.create` dipanggil untuk kedua slot. Tes `invitations.service.spec.ts`: `resolvePublic` mengembalikan `content.partnerOneName` untuk template studio.
- [ ] **Step 6: Tes formulir pelanggan** di `template-customizer.test.ts`: `getTemplatePhotoSlotsConfig('SENJA_DANAU')` menghasilkan tepat slot `hero` dan `gallery` (maks 6). Perbaiki nilai cadangannya bila berbeda.
- [ ] **Step 7:** Jalankan tes `src/templates src/events src/invitations src/media` (API) dan tes customizer (web) → PASS.
- [ ] **Step 8: Commit** `fix(api): keep couple data and photos for studio templates`.

---

### Task 3: Rekening dan galeri di desain studio

**Files:**
- Create: `apps/web-invitation/src/renderers/blocks/gift-accounts.ts`
- Test: `apps/web-invitation/src/renderers/blocks/gift-accounts.test.ts`
- Modify: `apps/web-invitation/src/renderers/blocks/gallery-model.ts` dan `gallery-model.test.ts`
- Modify: `apps/web-invitation/src/renderers/themes/generic.tsx` (rekening sekitar baris 854–863, `renderGallery` sekitar baris 1414)

**Interfaces:**
- Produces: `readGiftAccounts(value: unknown): Array<{ bankName: string; accountNumber: string; accountName: string }>`
- Produces: `defaultGalleryMedia<T extends MediaItem>(media: readonly T[] | undefined): T[]` di `gallery-model.ts`: foto dan video, tanpa slot `hero` dan `qris`.

- [ ] **Step 1: Tulis tes yang gagal:**

```ts
test('membaca accountHolder, lalu data lama', () => {
  const base = { bankName: 'BCA', accountNumber: '123' };
  const names = readGiftAccounts([
    { ...base, accountHolder: 'Amira' },
    { ...base, accountName: 'Reza' },
    { ...base, owner: 'Ibu Ratna' },
    { ...base, accountHolder: '  ' },
    { bankName: 'BCA' },
  ]).map((a) => a.accountName);
  assert.deepStrictEqual(names, ['Amira', 'Reza', 'Ibu Ratna', 'Nama Pemilik']);
});
```

```ts
test('galeri bawaan tidak menampilkan foto utama dan QRIS', () => {
  const item = (slot: string, type: 'PHOTO' | 'VIDEO' | 'AUDIO') => ({ slot, type, src: `/${slot}` });
  const media = [
    item('hero', 'PHOTO'), item('qris', 'PHOTO'), item('gallery', 'PHOTO'),
    item('gallery', 'VIDEO'), item('bg-music', 'AUDIO'),
  ];
  assert.deepStrictEqual(defaultGalleryMedia(media).map((m) => [m.slot, m.type]), [
    ['gallery', 'PHOTO'], ['gallery', 'VIDEO'],
  ]);
});
```

- [ ] **Step 2:** `npx tsx --test src/renderers/blocks/gift-accounts.test.ts src/renderers/blocks/gallery-model.test.ts` → FAIL.
- [ ] **Step 3:** Pindahkan logika dari `generic.tsx` ke fungsi itu, dengan urutan `accountHolder`, `accountName`, `owner`. `renderGallery` memakai `defaultGalleryMedia`. Keduanya dipanggil dari `generic.tsx`.
- [ ] **Step 4:** Tes → PASS. **Commit** `fix(web): correct account holder and default gallery in studio designs`.

---

### Task 4: Salinan desain acara

**Files:**
- Create: `apps/api-server/src/event-designs/event-design-copy.ts`
- Test: `apps/api-server/src/event-designs/event-design-copy.spec.ts`

**Interfaces:**
- Consumes: model dari Task 1.
- Produces:

```ts
export interface DesignAssetRef { slot: string; order: number; assetId: string }
export const DESIGN_COPY_TX_OPTIONS = { timeout: 30000, maxWait: 5000 } as const;

export function lockTemplateRow(tx: Prisma.TransactionClient, templateId: string): Promise<void>;

/** false bila template bukan GENERIC atau acara sudah punya desain. Pemanggil sudah memegang kunci template. */
export function copyTemplateDesignToEvent(
  tx: Prisma.TransactionClient,
  input: { eventId: string; templateId: string; templateVersionId: string | null; createdBy?: string | null },
): Promise<boolean>;

/** Salinan untuk setiap acara template ini yang belum punya desain; hasilnya jumlah acara yang disalin. */
export function copyDesignForUncopiedEvents(tx: Prisma.TransactionClient, templateId: string): Promise<number>;

/** Menghapus desain acara; hasilnya storage key yang perlu diperiksa setelah commit. */
export function removeEventDesign(tx: Prisma.TransactionClient, eventId: string): Promise<string[]>;

export function parseDesignAssets(value: unknown): DesignAssetRef[];
```

- [ ] **Step 1: Tulis tes yang gagal** dengan `tx` tiruan:
  - Template GENERIC dengan versi v1 dan aset `image:0`, `music:0`, `thumbnail:0` → satu `eventDesignVersion.create` dengan `versionNo: 1`, `status: 'PUBLISHED'`, `publishedAt` terisi, `originVersionId === id`, konfigurasi v1 **tanpa** `sampleData`, dan `assets` berisi dua rujukan ke baris `eventDesignAsset` baru dengan `storageKey` yang sama. `thumbnail` tidak ikut.
  - Tanpa `templateVersionId` → memakai `template.config`. Bila keduanya kosong → `{ version: 1 }`.
  - `renderer: 'CODED'` → `false` dan tidak ada penulisan.
  - Acara sudah punya versi → `false` dan tidak ada penulisan.
  - `copyDesignForUncopiedEvents` dengan dua acara yang mengunci versi berbeda → masing-masing memakai konfigurasi versinya sendiri.
  - `lockTemplateRow` menjalankan `SELECT id FROM templates WHERE id = ? FOR UPDATE` dengan parameter terikat.
  - Aset template, daftar acara, dan desain yang sudah ada dibaca lewat `$queryRaw` dengan `FOR UPDATE`; `tx.templateAsset.findMany` tidak dipanggil.
  - `parseDesignAssets` membuang entri rusak dan mengembalikan `[]` untuk nilai bukan array.
- [ ] **Step 2:** `npx jest src/event-designs` → FAIL.
- [ ] **Step 3: Implementasi.** ID versi dan aset dibuat dengan `randomUUID()` supaya `originVersionId` dan `assets` bisa diisi dalam satu penulisan. Aset template dibaca satu kali untuk banyak acara.
- [ ] **Step 4:** Tes → PASS. Tambahkan tes web di `config-normalizer.test.ts`: `normalizeConfig(null)` sama persis dengan `normalizeConfig({ version: 1 })`, jadi acara tanpa konfigurasi tidak berubah tampilannya.
- [ ] **Step 5: Commit** `feat(api): copy a studio design into the event`.

---

### Task 5: Berkas bersama tidak pernah terhapus saat masih dipakai

**Files:**
- Create: `apps/api-server/src/event-designs/shared-files.ts`
- Test: `apps/api-server/src/event-designs/shared-files.spec.ts`
- Modify: `apps/api-server/src/templates/templates.service.ts` (`findRegisteredKeys`, `deleteAsset`, `persistReplacedAssets`, `permanentDelete`)
- Test: `apps/api-server/src/templates/template-shared-files.spec.ts` (baru), serta tiruan `tx` di `staged-assets.spec.ts`, `template-video-assets.spec.ts`, `template-blocks.spec.ts`, `templates.service.spec.ts`

**Interfaces:**
- Consumes: `lockTemplateRow`, `copyDesignForUncopiedEvents` (Task 4).
- Produces:

```ts
export function findReferencedKeys(prisma: Prisma.TransactionClient, keys: string[]): Promise<Set<string>>;

/** Dipanggil setelah commit. Bila pengecekan gagal, tidak ada berkas yang dihapus. */
export function deleteUnreferencedFiles(
  prisma: Prisma.TransactionClient,
  storage: { deleteFile(key: string): Promise<void> },
  keys: string[],
  logger: { warn(message: string): void },
): Promise<void>;
```

- [ ] **Step 1: Tulis tes yang gagal:**
  - `deleteUnreferencedFiles(['a','b','c'])` dengan `a` dipakai template dan `b` dipakai acara → hanya `c` dihapus.
  - Pengecekan melempar error → tidak ada yang dihapus dan `warn` dipanggil.
  - `deleteAsset`: urutannya kunci template → salin acara yang belum punya desain → hapus baris, lalu berkas dipertahankan bila ada acara yang memakainya.
  - `replaceAssets`: acara lama mendapat salinan dengan `storageKey` lama sebelum barisnya diganti.
  - `permanentDelete` template: berkas yang masih dipakai desain acara tidak dihapus.
- [ ] **Step 2:** `npx jest src/event-designs src/templates` → FAIL.
- [ ] **Step 3: Implementasi.** `deleteAsset` dan `persistReplacedAssets` berjalan dalam transaksi dengan `DESIGN_COPY_TX_OPTIONS`. `findRegisteredKeys` memakai `findReferencedKeys`. Semua penghapusan berkas aset yang sudah tersimpan melewati `deleteUnreferencedFiles`. Penghapusan `writtenKeys` (berkas baru dari permintaan yang gagal) tetap seperti sekarang.
- [ ] **Step 4:** Tes → PASS. **Commit** `fix(api): keep template files that invitations still use`.

---

### Task 6: Salin saat acara dibuat

**Files:**
- Modify: `apps/api-server/src/events/events.service.ts` (`create`, `update`, `createPublicDraft`)
- Test: `apps/api-server/src/events/events.service.spec.ts`, `apps/api-server/src/events/event-version-pinning.spec.ts`

**Interfaces:**
- Consumes: `lockTemplateRow`, `copyTemplateDesignToEvent`, `removeEventDesign`, `DESIGN_COPY_TX_OPTIONS` (Task 4), `deleteUnreferencedFiles` (Task 5).

- [ ] **Step 1: Tulis tes yang gagal:**
  - `create` dengan template studio: urutannya kunci template → `event.create` → salinan, dalam satu `$transaction`.
  - `create` dengan template kode: `$transaction` tidak dipanggil dan tidak ada query desain.
  - `createPublicDraft` dengan template studio: salinan dibuat dalam transaksi pesanan. Bila penyalinan gagal, pesanan ikut batal.
  - `update` yang mengganti template studio A ke studio B: desain A dihapus, desain B dibuat. Ganti ke template kode: desain A dihapus, tidak ada salinan baru. Berkas A yang tidak dipakai lagi dihapus setelah commit.
- [ ] **Step 2:** Jalankan kedua berkas tes → FAIL.
- [ ] **Step 3: Implementasi.** Jalur template kode tetap memakai panggilan lama tanpa transaksi. Tambahkan model tiruan `eventDesignVersion`, `eventDesignAsset`, dan `$queryRaw` ke `event-version-pinning.spec.ts`; semua pernyataan lamanya tetap harus lulus.
- [ ] **Step 4:** Tes → PASS. **Commit** `feat(api): give new studio events their own design copy`.

---

### Task 7: Halaman tamu memakai salinan

**Files:**
- Create: `apps/api-server/src/event-designs/active-design.ts`, `active-design.spec.ts`
- Create: `apps/api-server/src/event-designs/public-design-assets.controller.ts`, `public-design-assets.service.ts`, `public-design-assets.spec.ts`, `event-designs.module.ts`
- Create: `apps/api-server/src/media/stored-asset-file.ts` (dipindah dari `TemplatesService.getAssetFile` dan `TemplatesController.getAssetFile`)
- Modify: `apps/api-server/src/app.module.ts`, `templates.service.ts`, `templates.controller.ts`, `events.service.ts` (`resolvePublic`), `invitations.service.ts` (`resolvePublic`)
- Modify: `apps/web-invitation/src/renderers/blocks/template-asset-src.ts` dan tesnya

**Interfaces:**
- Consumes: `parseDesignAssets` (Task 4).
- Produces:

```ts
export interface PublicTemplate {
  themeCode: string;
  config: unknown;
  assets?: Array<{ slot: string; mimeType: string; order: number; src: string }>;
}
export function resolvePublicTemplate(
  prisma: PrismaService,
  logger: { warn(message: string): void },
  event: {
    id: string;
    templateVersionId?: string | null;
    templateVersion?: { config: unknown } | null;
    template: { themeCode: string; renderer?: string | null; config: unknown;
      assets?: Array<{ id: string; slot: string; mimeType: string; order: number }> } | null;
  },
): Promise<PublicTemplate | null>;

export function openStoredAsset(storage: MediaStorageService, asset: { storageKey: string; mimeType: string }, notFoundMessage: string): Promise<StoredAssetFile>;
export function sendStoredAsset(response: Response, file: StoredAssetFile, rangeHeader: string | undefined): unknown;
```

- [ ] **Step 1: Tulis tes yang gagal** untuk `resolvePublicTemplate`:
  - Template studio dengan desain tayang → konfigurasi dan aset dari salinan, `src` = `/events/public/design-assets/<assetId>/file`, urut `slot` lalu `order`.
  - Template studio tanpa desain → hasil sama persis dengan respons lama.
  - Template kode → tidak ada query ke `eventDesignVersion`.
  - Query gagal dengan `P2021` → hasil lama dan `warn` dipanggil. Error lain tetap dilempar.
- [ ] **Step 2: Tulis tes yang gagal** untuk rute aset: acara `PUBLISHED` → berkas terkirim; acara `DRAFT`, `ARCHIVED`, atau kedaluwarsa → 404; aset yang hanya ada di versi yang belum pernah tayang → 404; aset versi arsip yang pernah tayang → terkirim; `Range` tidak valid → 416; 404 memakai `Cache-Control: no-store`.
- [ ] **Step 3: Tulis tes yang gagal** di `template-asset-src.test.ts`: `/events/public/design-assets/<uuid>/file` → diawali `/api-proxy`; UUID tidak valid dan `/events/public/lain/<uuid>/file` → `undefined`.
- [ ] **Step 4:** Jalankan ketiganya → FAIL.
- [ ] **Step 5: Implementasi.** Kontroler memakai `@Public()`, `@SkipThrottle()`, `@Controller(['api/v1/events/public', 'events/public'])`, `@Get('design-assets/:assetId/file')`, `ParseUUIDPipe`, dan `X-Content-Type-Options: nosniff`. `PublicTemplate` dipakai oleh kedua `resolvePublic`.
- [ ] **Step 6:** `npx jest src/event-designs src/events src/invitations src/templates src/media` dan tes web terkait → PASS, termasuk tes rute aset template yang lama tanpa perubahan.
- [ ] **Step 7: Commit** `feat: render invitations from their own design copy`.

---

### Task 8: Hapus acara permanen

**Files:**
- Modify: `apps/api-server/src/events/events.service.ts` (`permanentDelete`)
- Test: `apps/api-server/src/events/events-permanent-delete.spec.ts`

**Interfaces:**
- Consumes: `removeEventDesign` (Task 4), `deleteUnreferencedFiles` (Task 5).

- [ ] **Step 1: Tulis tes yang gagal:** desain dan asetnya dihapus sebelum `event.delete` dalam transaksi yang sama; berkas yang hanya dipakai acara itu dihapus setelah commit; berkas yang masih dipakai template tetap ada; bila transaksi gagal, tidak ada berkas yang dihapus.
- [ ] **Step 2:** `npx jest src/events/events-permanent-delete.spec.ts` → FAIL.
- [ ] **Step 3:** Implementasi → PASS. **Commit** `fix(api): clean up design copies when an event is deleted`.

---

### Task 9: Pembuktian menyeluruh

- [ ] **Step 1:** Semua tes API, web-invitation, dan web-admin, `tsc`, `eslint` pada berkas yang berubah, dan build web-invitation → lulus, angkanya dicatat.
- [ ] **Step 2: Pembanding tampilan.** Di database lokal, buat acara studio tanpa salinan. Ambil tangkapan layar `/e/:slug` pada 390×844 dan 1280×800, ganti foto templatenya lewat studio, lalu ambil lagi. Kedua pasang gambar harus identik.
- [ ] **Step 3: Alur pesanan di layar.** Pesan dari template studio di lokal dengan nama, rekening, dan foto. Cek tab Konten dan Media di admin, publikasikan, lalu buka undangannya: nama, foto galeri, dan nama pemilik rekening tampil benar.
- [ ] **Step 4:** Buka satu undangan dari template kode sebelum dan sesudah perubahan: tampilan identik.
- [ ] **Step 5: Bersamaan.** Jalankan pembuatan pesanan dan penghapusan foto template pada saat yang sama 20 kali di lokal. Setiap salinan harus merujuk berkas yang ada. Ini membuktikan urutan kunci di MySQL; perilaku TiDB dijaga oleh tes `FOR UPDATE` di Task 4.
- [ ] **Step 6:** Hapus data uji yang dibuat di langkah ini setelah mendaftarnya.
- [ ] **Step 7:** Satu peninjau independen membaca seluruh perubahan. Temuannya diverifikasi dan diperbaiki, lalu tes terkait diulang.
- [ ] **Step 8:** Tulis panduan migrasi production dan teks PR di `tmp/`. Urutannya: cadangkan, migrasi, cek `migrate status`, baru merge.

## Batas yang diterima
- Acara lama yang templatenya **belum pernah punya versi tayang** masih mengikuti konfigurasi template, seperti sekarang. Pengecekan 2026-12-19 menunjukkan tidak ada acara seperti itu di production.
- Saat rilis, API dan web undangan dibangun bersamaan. Selama beberapa menit, foto undangan studio yang **baru dibuat saat itu** bisa belum tampil. Undangan lama tidak terpengaruh.
