# Unggah & Putar Aset Template lewat Vercel Blob Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Di production, aset template sampai batas Fase B3 (foto 5 MB, video 30 MB, total 150 MB, 41 file) bisa diunggah dari studio dan diputar tamu, walau Vercel Functions membatasi request sekitar 4,5 MB.

**Architecture:** Alurnya tiket → unggah → daftar. API mengeluarkan tiket bertanda tangan dan token klien Blob per file. Browser mengunggah langsung ke Vercel Blob. API lalu mendaftarkan file lewat JSON kecil, setelah memeriksa ukuran dan tanda tangan isi file dari Blob. Penyajian aset memakai redirect 302 ke URL Blob. Tanpa `BLOB_READ_WRITE_TOKEN`, semua jalur tetap multipart seperti sekarang (mode direct).

**Tech Stack:** NestJS + Jest (api-server), Next 16 + `tsx --test` (web-admin, web-invitation), `@vercel/blob` ^2.9 (api-server sudah ada, web-admin baru), Prisma (tanpa migrasi).

**Spec:** `docs/superpowers/specs/2026-12-16-studio-blob-upload-design.md`

## Global Constraints

- Tidak ada tabel atau kolom baru. Format `storageKey` tetap `media/<uuid>.<ext>` (`MediaStorageService.generateKey`).
- Batas tidak berubah: `TEMPLATE_PACKAGE_LIMITS` (gambar 5 MB, video 30 MB, background video 8 MB, musik 10 MB, total 150 MB, 41 file, maksimal 3 video, order video 0–2).
- Peran yang boleh mengunggah: `SUPER_ADMIN` dan `TEMPLATE_EDITOR`, sama seperti `POST /templates/package` dan `POST /templates/:id/assets` sekarang.
- Rahasia baru `TEMPLATE_UPLOAD_TICKET_SECRET` dibaca dari env dan tidak pernah di-hardcode. Env opsional yang tidak rahasia: `BLOB_PUBLIC_BASE_URL`. Keduanya ditambahkan ke `.env.example` tanpa nilai.
- Tiket berlaku 1 jam. Token klien Blob dipatok ke `pathname = storageKey`, `allowedContentTypes: [contentType]`, `maximumSizeInBytes = batas slot`, `addRandomSuffix: false`, `access: 'public'`.
- Deteksi tipe membaca 64 byte pertama. `contentType` di tiket harus sama dengan `mimeType` hasil `detectTemplateAsset`. Kalau beda, file ditolak dan dihapus dari Blob.
- Redirect aset: `302` dengan `Cache-Control: public, max-age=86400` (tanpa `immutable`).
- Pesan error API memakai teks yang sudah dipetakan `friendlyPackageError` bila kasusnya sama. Untuk kasus baru, tambahkan pemetaan bahasa Indonesia.
- Mode direct (lokal) tetap lulus seluruh tes yang ada. Tidak ada `console.log`, TypeScript strict, dan teks UI berbahasa Indonesia.
- Commit diakhiri `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Jangan stage `apps/api-server/src/templates/template-versions.service.spec.ts`.

## Review Focus

1. **Tiket dipakai untuk template lain, atau tiket template dipakai untuk paket baru.** Harus ditolak. Tes ada di Task 2.
2. **Tiket kedaluwarsa atau tanda tangannya diubah sedikit.** Harus ditolak dengan pesan yang dipetakan. Tes ada di Task 1.
3. **File di Blob ternyata lebih besar dari yang dideklarasikan, atau isinya bukan tipe yang dideklarasikan.** Harus ditolak, dan **semua** kunci di request itu dihapus dari Blob. Tes ada di Task 2.
4. **Duplikat dari template yang asetnya dihapus di tengah jalan** (`sourceAssetId` tidak ada lagi). Harus menghasilkan 400 yang jelas, dan salinan yang sudah dibuat ikut dihapus. Tes ada di Task 2.
5. **Pendaftaran gagal setelah unggah ke Blob sukses** (jaringan putus, 409 kode template sudah dipakai). Studio harus menampilkan pesan Indonesia, dan simpan ulang tidak boleh mengunggah ulang file yang sudah sukses dalam penyimpanan yang sama. Tes ada di Task 5.

---

### Task 1: API — tiket unggah

**Files:**
- Create: `apps/api-server/src/templates/upload-tickets.ts`, `apps/api-server/src/templates/upload-tickets.spec.ts`, `apps/api-server/src/templates/dto/upload-tickets.dto.ts`
- Modify: `apps/api-server/src/media/media-storage.service.ts`, `apps/api-server/src/templates/templates.controller.ts`, `apps/api-server/src/templates/templates.service.ts`, `.env.example`

**Interfaces:**
- Produces:
  - `type UploadTicketClaims = { storageKey: string; slot: TemplateAssetSlot; order: number; templateId: string | null; contentType: string; exp: number }`
  - `signUploadTicket(claims: UploadTicketClaims, secret: string): string`, dengan format `base64url(json).base64url(hmacSha256)`.
  - `verifyUploadTicket(ticket: string, secret: string, now?: number): UploadTicketClaims`. Fungsi ini melempar `BadRequestException('upload ticket is invalid or expired')`.
  - `MediaStorageService`:
    - `get blobEnabled(): boolean`
    - `publicUrl(key: string): Promise<string>`: memakai `BLOB_PUBLIC_BASE_URL` bila ada, kalau tidak memakai `head(key).url` dengan cache `Map`.
    - `readFirstBytes(key: string, count: number): Promise<Buffer>`
    - `copyObject(fromKey: string, toKey: string): Promise<void>`
    - `createClientUploadToken(key: string, contentType: string, maxBytes: number): Promise<string>`
  - `TemplatesService.issueUploadTickets(dto: UploadTicketsDto): Promise<{ mode: 'direct' } | { mode: 'blob'; files: Array<{ storageKey: string; clientToken: string; ticket: string }> }>`
  - Route `POST /templates/uploads/tickets` dengan peran SUPER_ADMIN/TEMPLATE_EDITOR. Deklarasikan route ini **sebelum** route `:id` di controller.
- `UploadTicketsDto`:
  - `templateId?: uuid`
  - `files: Array<{ slot: TemplateAssetSlot; order: number; contentType: string; size: number }>` dengan 1–41 entri.

- [ ] **Step 1: Tulis tes gagal di `upload-tickets.spec.ts`**
  - `signUploadTicket` lalu `verifyUploadTicket` mengembalikan klaim yang sama.
  - Satu karakter tanda tangan diubah: verify melempar error.
  - `exp` sudah lewat: melempar error.
  - Secret beda: melempar error.
  - `issueUploadTickets`:
    - Mode direct (`blobEnabled=false`) mengembalikan `{ mode: 'direct' }`.
    - Mode blob dengan 1 video 30 MB mengembalikan 1 entri. `storageKey` cocok dengan `/^media\/[0-9a-f-]{36}\.mp4$/`, ticket bisa di-verify dengan klaim yang sama, dan `createClientUploadToken` dipanggil dengan `(key, 'video/mp4', 30*1024*1024)`.
    - Video 30 MB + 1 byte ditolak (`PayloadTooLargeException`).
    - 4 video ditolak.
    - Dengan `templateId`, total ditambah aset tersimpan > 150 MB ditolak. Pakai ulang `assertAssetBudget`, dengan aset di slot dan order yang sama dianggap terganti.
    - `contentType` `image/gif` di slot `image` ditolak.
    - `TEMPLATE_UPLOAD_TICKET_SECRET` kosong di mode blob: `ServiceUnavailableException`.
- [ ] **Step 2:** `npx jest src/templates/upload-tickets.spec.ts` gagal karena modul belum ada.
- [ ] **Step 3: Implementasi.**
  - Ekstensi dihitung dari `contentType`: `image/png→png`, `image/jpeg→jpg`, `image/webp→webp`, `audio/mpeg→mp3`, `video/mp4→mp4`, `video/webm→webm`.
  - Batas slot memakai `assetByteLimit(slot, contentType)`.
  - `createClientUploadToken` memakai `generateClientTokenFromReadWriteToken` dari `@vercel/blob/client`, dengan opsi persis seperti di Global Constraints dan `validUntil = now + 1 jam`.
  - Tambahkan `TEMPLATE_UPLOAD_TICKET_SECRET=` dan `BLOB_PUBLIC_BASE_URL=` ke `.env.example`.
- [ ] **Step 4:** Tes Task 1 lulus. `npx jest src/templates` dan `src/media` juga lulus.
- [ ] **Step 5:** Commit `feat(api): issue signed upload tickets for direct Blob uploads`.

### Task 2: API — daftarkan file dari tiket dan salin aset

**Files:**
- Create: `apps/api-server/src/templates/staged-assets.ts`, `apps/api-server/src/templates/staged-assets.spec.ts`
- Modify: `apps/api-server/src/templates/templates.service.ts`, `apps/api-server/src/templates/templates.controller.ts`, `apps/api-server/src/templates/template-package.ts`

**Interfaces:**
- Consumes: semua yang dihasilkan Task 1.
- Produces:
  - `type StagedAssetRef = { fieldName: string; slot: TemplateAssetSlot; order: number } & ({ ticket: string } | { sourceAssetId: string })`
  - `parseStagedAssetRefs(raw: string): StagedAssetRef[]`: batas 64 KB dan ≤ 41 entri. Setiap entri punya tepat satu dari `ticket` atau `sourceAssetId`. Posisi dan `fieldName` unik.
  - Tipe internal service `PreparedAsset = { id; slot; order; mimeType; storageKey; size; buffer?: Buffer }`. Entri yang tidak punya `buffer` sudah ada di Blob.
  - `TemplatesService.importPackageStaged(manifestJson: string, refsJson: string)`
  - `TemplatesService.replaceAssetsStaged(id: string, refsJson: string)`. `sourceAssetId` **tidak** diterima di sini, karena hanya untuk paket.
  - Controller `POST /templates/package` dan `POST /templates/:id/assets` bercabang berdasarkan `Content-Type`:
    - `application/json` → versi staged. Body JSON-nya `{ manifest: string, assets: string }` untuk paket, dan `{ assets: string }` untuk aset.
    - multipart → jalur lama.
    - `UploadSizeGuard` dan `AnyFilesInterceptor` hanya dijalankan untuk multipart. Pindahkan ke dalam handler multipart, atau buat guard yang melewatkan JSON. Pilih salah satu dan uji.

- [ ] **Step 1: Tulis tes gagal di `staged-assets.spec.ts`**, dengan `MediaStorageService` di-mock.
  - **Tiket valid** (video 0 + poster 0) didaftarkan. `templateAsset.createMany` menerima `storageKey` dari tiket dan `mimeType` dari deteksi. `writeFile` tidak dipanggil.
  - **Tiket untuk template lain** di `replaceAssetsStaged` → 400.
  - **Tiket paket** (`templateId: null`) di `replaceAssetsStaged` → 400.
  - **Tiket template** di `importPackageStaged` → 400.
  - **Ukuran tidak cocok:** `head` mengembalikan ukuran > batas slot → 413, dan `deleteFile` dipanggil untuk **setiap** kunci di request.
  - **Isi tidak cocok:** `readFirstBytes` mengembalikan PNG, padahal tiketnya `video/mp4` → 400 dan semua kunci dihapus.
  - **Objek tidak ada:** `head` melempar `BlobNotFoundError` → 400 `uploaded file was not found in storage`.
  - **Salin aset:** `sourceAssetId` di paket memanggil `copyObject(src.storageKey, newKey)` dan mendaftarkan `newKey`. Kunci sumber tidak pernah dipakai bersama.
  - **Sumber hilang:** `sourceAssetId` yang tidak ada → 400 `source asset not found`, dan salinan yang sudah dibuat dihapus.
  - **Anggaran:** total > 150 MB tetap ditolak lewat `assertAssetBudget`, untuk aset dan paket.
  - **Manifest:** urutan dan kecocokan `fieldName`/slot dengan manifest memakai aturan `importPackage` yang sudah ada. Ekstrak aturan itu ke helper bersama, jangan diduplikasi.
- [ ] **Step 2:** Tes gagal.
- [ ] **Step 3: Implementasi.**
  - Refactor `importPackage` dan `replaceAssets` supaya bagian "siapkan daftar `PreparedAsset`" terpisah dari bagian "tulis yang punya buffer, lalu transaksi DB, lalu bersihkan bila gagal". Jalur multipart dan staged memakai bagian kedua yang sama.
  - Saat gagal, hapus semua kunci staged dan salinan, bukan hanya yang ditulis di request ini.
- [ ] **Step 4:** Seluruh `npx jest` api-server lulus, termasuk `template-package-import.spec.ts` dan `template-video-assets.spec.ts` yang lama.
- [ ] **Step 5:** Commit `feat(api): register Blob-staged template assets and copy assets on duplicate`.

### Task 3: API — penyajian lewat redirect

**Files:**
- Modify: `apps/api-server/src/templates/templates.controller.ts`, `apps/api-server/src/templates/templates.service.ts`, `apps/api-server/src/templates/template-video-assets.spec.ts`

**Interfaces:**
- Consumes: `MediaStorageService.blobEnabled` dan `publicUrl` dari Task 1.
- Produces: `GET /templates/assets/:assetId/file` dalam mode blob membalas `302 Location: <publicUrl>` dengan `Cache-Control: public, max-age=86400`. Dalam mode direct, perilakunya tetap seperti sekarang. Aset yang tidak ada di DB → 404 dengan `no-store`, seperti sekarang.

- [ ] **Step 1: Tulis tes gagal.**
  - Mode blob: `response.redirect` atau status 302 dengan header `location` sama dengan URL dari `publicUrl` dan `cache-control: public, max-age=86400`. `createStream` dan `getFileStat` tidak dipanggil.
  - Mode direct: tes Range yang lama tetap lulus.
- [ ] **Step 2:** Tes gagal.
- [ ] **Step 3: Implementasi.** Header `@Header('Cache-Control', 'public, max-age=31536000, immutable')` yang lama hanya boleh berlaku di jalur stream. Set header secara manual di masing-masing cabang.
- [ ] **Step 4:** Seluruh tes api-server lulus.
- [ ] **Step 5:** Commit `feat(api): serve template assets by redirecting to Vercel Blob`.

### Task 4: web-admin BFF — tiket, pendaftaran JSON, redirect aset

**Files:**
- Create: `apps/web-admin/src/app/api/templates/uploads/tickets/route.ts`
- Modify:
  - `apps/web-admin/src/app/api/templates/package/route.ts`
  - `apps/web-admin/src/app/api/templates/[templateId]/assets/route.ts`
  - `apps/web-admin/src/app/api/template-assets/[assetId]/route.ts`
  - `apps/web-admin/src/proxy.ts` (cek matcher: `/api/templates/uploads/tickets` boleh lewat proxy biasa)
- Test: `apps/web-admin/src/app/api/templates/bff.test.ts` (tambah kasus)

**Interfaces:**
- Produces:
  - `POST /api/templates/uploads/tickets` meneruskan JSON ke API `POST /templates/uploads/tickets` dengan token cookie. Aturannya sama dengan BFF lain: 401 menghapus cookie, dan cek origin.
  - `/api/templates/package` dan `/api/templates/<id>/assets` dengan `Content-Type: application/json` meneruskan body apa adanya (≤ 512 KB, kalau lebih → 413) dengan timeout 60 s. Multipart tetap memakai jalur lama.
  - `/api/template-assets/<id>` memanggil API dengan `redirect: 'manual'`. Kalau API membalas 3xx, teruskan `302` dengan `Location` yang sama ke browser.

- [ ] **Step 1: Tulis tes gagal di `bff.test.ts`**, dengan pola tes BFF yang sudah ada.
  - Tiket diteruskan dengan header `Authorization: Bearer <cookie>`.
  - JSON ke `/package` tidak lewat parsing `formData`, dan body-nya sampai utuh ke API.
  - JSON > 512 KB → 413.
  - API membalas 302 → BFF aset membalas 302 dengan `Location` yang sama, tanpa membaca body.
- [ ] **Step 2:** Tes gagal.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** `npm test -w web-admin` dan `npx tsc --noEmit -p apps/web-admin` lulus.
- [ ] **Step 5:** Commit `feat(web-admin): BFF routes for upload tickets, staged registration and asset redirects`.

### Task 5: web-admin — modul unggah aset

**Files:**
- Create: `apps/web-admin/src/app/templates/utils/asset-upload.ts`, `apps/web-admin/src/app/templates/utils/asset-upload.test.ts`
- Modify: `apps/web-admin/package.json` (tambah `@vercel/blob` dengan versi yang sama dengan api-server), `apps/web-admin/src/app/templates/utils/package-assets.ts` (pemetaan pesan baru)

**Interfaces:**
- Consumes: route-route dari Task 4.
- Produces:
  - `type UploadItem = { fieldName: string; slot: PackageAssetSlot; order: number; blob: Blob; name?: string; sourceAssetId?: string }`
  - `type StagedResult = { mode: 'direct' } | { mode: 'blob'; refs: StagedRefJson[] }`. Di sini `StagedRefJson` sama dengan `StagedAssetRef` di Task 2.
  - `stageAssets(items: UploadItem[], opts: { templateId?: string; onProgress?: (done: number, total: number) => void; deps?: StageDeps }): Promise<StagedResult>`:
    - Item yang punya `sourceAssetId` tidak diberi tiket dan tidak diunggah.
    - Sisanya diminta tiket sekaligus, lalu diunggah dengan `put` dari `@vercel/blob/client` dengan `multipart: blob.size > 5 MB`, paling banyak 3 paralel.
    - `deps` adalah titik injeksi `fetch` dan `put` untuk tes.
  - `class AssetUploadError extends Error`, berisi pesan Indonesia yang siap tampil.
  - Pemetaan baru di `API_ERROR_MESSAGES`:
    - `/upload ticket is invalid or expired/` → `'Sesi unggah kedaluwarsa. Simpan lagi.'`
    - `/uploaded file was not found in storage/` → `'File belum sampai ke penyimpanan. Simpan lagi.'`
    - `/source asset not found/` → `'Aset template asal sudah tidak ada. Muat ulang lalu duplikat lagi.'`
  - Kegagalan `put` (jaringan, `BlobError`) → `AssetUploadError('Unggahan ke penyimpanan gagal. Periksa koneksi lalu simpan lagi.')`.

- [ ] **Step 1: Tulis tes gagal di `asset-upload.test.ts`**, dengan `fetch` dan `put` palsu.
  - Tiket `mode: 'direct'` → `stageAssets` mengembalikan `{ mode: 'direct' }` tanpa memanggil `put`.
  - Mode blob dengan 2 file → `put` dipanggil 2 kali dengan `token` dan `storageKey` dari tiket. `refs` berisi `{ fieldName, slot, order, ticket }` sesuai urutan masukan, dan `onProgress` dipanggil sampai `(2, 2)`.
  - Item dengan `sourceAssetId` muncul di `refs` sebagai `{ fieldName, slot, order, sourceAssetId }`, dan tidak ada tiket untuknya.
  - `put` gagal → `AssetUploadError` dengan pesan di atas.
  - Tiket 413 dengan teks total 150 MB → error yang pesannya `'Total aset template maksimal 150 MB.'`.
  - (Review Focus 5) Ada `cache?: Map<Blob, StagedRefJson>` di opsi: Blob yang sudah sukses di panggilan sebelumnya dipakai ulang `ref`-nya, dan tidak diunggah lagi. Tiket berlaku 1 jam, jadi cache ini hanya dipakai dalam satu sesi penyimpanan, dan dikosongkan setelah sukses.
- [ ] **Step 2:** Tes gagal.
- [ ] **Step 3:** Implementasi, lalu `npm install`.
- [ ] **Step 4:** Tes dan tsc web-admin lulus.
- [ ] **Step 5:** Commit `feat(web-admin): stage template assets directly to Vercel Blob`.

### Task 6: web-admin — semua jalur studio memakai `stageAssets`

**Files:**
- Modify:
  - `apps/web-admin/src/app/templates/components/studio/use-studio-persistence.ts`: create, duplicate, dan `uploadAssets`.
  - `apps/web-admin/src/app/templates/components/studio/use-video-assets.ts`
  - `apps/web-admin/src/app/templates/components/studio/use-image-assets.ts`
  - `apps/web-admin/src/app/templates/components/template-package-importer.tsx`
  - `apps/web-admin/src/app/templates/utils/package-assets.ts`: `buildPackageAssetDeclarations` membawa `id` aset tersimpan yang tidak dirty sebagai `sourceAssetId`.
  - Tombol unggah yang menampilkan progres.
- Test: `package-assets.test.ts` dan `asset-upload.test.ts` (tambah kasus)

**Interfaces:**
- Consumes: `stageAssets` dan `AssetUploadError` dari Task 5.
- Aturan tiap jalur:
  - **Create:** `stageAssets(orderedAssets)`. Kalau direct, pakai `buildTemplatePackageFormData` seperti sekarang. Kalau blob, `POST /api/templates/package` dengan JSON `{ manifest, assets: JSON.stringify(refs) }`.
  - **Duplicate:** sama dengan create, tapi aset tersimpan yang tidak dirty dikirim sebagai `sourceAssetId`. Penjaga "aset masih dimuat" dan "aset gagal dimuat" hanya berlaku di mode direct. Di mode blob, salin di server tidak butuh aset termuat. Karena mode baru diketahui setelah tiket, panggil tiket dulu.
  - **Simpan di mode edit (`uploadAssets`):** mode blob → satu `stageAssets` untuk semua yang dirty, lalu satu `POST` JSON. Mode direct → `planAssetUploads` seperti sekarang.
  - **Unggah video dan foto di mode edit:** sama, lewat `stageAssets` lalu JSON. Progres video ditampilkan sebagai persen di label tombol, misalnya `Mengunggah video… 40%`.
  - **Impor ZIP:** `stageAssets(pkg.assets)` lalu JSON. Di mode blob tidak ada batas 30 MB per request.

- [ ] **Step 1: Tulis tes gagal.**
  - `buildPackageAssetDeclarations` mengembalikan `sourceAssetId` untuk aset dengan `id` dan `dirty: false`, dan tidak mengembalikannya untuk aset dirty.
  - Helper baru `buildStagedPackageBody(manifestJson, refs)` menghasilkan `{ manifest, assets }` yang lolos `parseStagedAssetRefs` versi klien. Kalau perlu, buat mirror kecil di web-admin.
- [ ] **Step 2:** Tes gagal.
- [ ] **Step 3:** Implementasi semua jalur.
- [ ] **Step 4:**
  - `npm test -w web-admin`, tsc, dan `npm run test:visual` lulus.
  - Cek di studio lokal (mode direct): template baru dengan foto, simpan di mode edit, unggah dan hapus video, duplikat, serta impor ZIP tetap jalan seperti sebelumnya.
- [ ] **Step 5:** Commit `feat(studio): upload template assets through stageAssets`.

### Task 7: Verifikasi di preview Vercel (perlu user)

**Files:** tidak ada perubahan kode, kecuali ada temuan.

- [ ] **Step 1:** Minta user mengisi env di proyek Vercel `irvite-api`: `TEMPLATE_UPLOAD_TICKET_SECRET` (string acak ≥ 32 karakter) dan, opsional, `BLOB_PUBLIC_BASE_URL`. Pastikan `BLOB_READ_WRITE_TOKEN` sudah ada.
- [ ] **Step 2:** Push branch. Di preview `irvite-admin`:
  - unggah video 30 MB;
  - simpan template baru berisi 24 foto;
  - impor ZIP > 4,5 MB;
  - duplikat template berisi video.
  Semuanya harus sukses tanpa 413.
- [ ] **Step 3:** Di preview `irvite-id`, putar video di halaman tamu dan lompat ke tengah. Network harus menunjukkan 302 ke `*.blob.vercel-storage.com` lalu 206.
- [ ] **Step 4: CORS (spec §7.1).**
  - Muat ulang studio mode edit. Aset tersimpan harus tampil di pratinjau, dan console bebas error CORS.
  - **Kalau gagal:** tambah tugas cadangan. API mendapat `GET /templates/assets/:id/file?stream=1` yang selalu stream dengan Range ≤ 4 MB, dan `loadStoredAssets` mengambil aset dalam potongan lalu menyambungnya. Rencanakan sebagai tugas terpisah dengan tes sendiri.
- [ ] **Step 5:** Catat hasilnya di deskripsi PR.
