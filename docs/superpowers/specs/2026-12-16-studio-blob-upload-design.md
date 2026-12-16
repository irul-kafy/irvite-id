# Rancangan: Unggah dan putar aset template besar lewat Vercel Blob

Tanggal: 2026-12-16 · Status: draf, menunggu persetujuan user

## 1. Tujuan dan alasan

Di production, web-admin, web-invitation, dan API sama-sama berjalan sebagai Vercel Functions. Setiap request ke function dibatasi sekitar 4,5 MB. Studio template sekarang mengirim file lewat function itu:

- Unggah: browser → web-admin `/api/templates/package` atau `/api/templates/<id>/assets` → API `POST /templates/package` atau `POST /templates/:id/assets` (multer) → `MediaStorageService.writeFile` → Vercel Blob.
- Putar: halaman tamu → `/api-proxy/templates/assets/<id>/file` (web-invitation) → API `getAssetFile` (salin dari Blob ke `/tmp`, lalu stream) → browser. Studio memuat aset tersimpan lewat web-admin `/api/template-assets/<id>` → API, dengan cara yang sama.

Akibatnya di production gagal:

- video 30 MB;
- simpan template baru atau duplikat dengan banyak foto (satu request bisa sampai 151 MB);
- unggah foto di mode edit (batch sampai 30 MB);
- impor ZIP.

Tamu yang memutar video juga berisiko kena batas di sisi respons, dan setiap server dingin harus mengunduh ulang file ke `/tmp`.

**Tujuan:** semua batas Fase B3 tetap berlaku di production. Batasnya: foto 5 MB, video 30 MB, total 150 MB, 41 file. Video untuk tamu diputar langsung dari CDN Blob, dengan Range normal.

## 2. Sasaran, bukan sasaran, anti-sasaran

**Sasaran**
- Semua jalur unggah aset template dari studio (template baru, simpan di mode edit, unggah video, duplikat, impor ZIP) bekerja di production untuk file sampai batasnya.
- Aset template (foto, video, sampul, musik, hiasan, thumbnail) disajikan dari URL Blob, baik di halaman tamu maupun di studio.
- Pengembangan lokal tanpa `BLOB_READ_WRITE_TOKEN` tetap memakai jalur multipart yang sekarang, dan semua tes lama tetap berlaku.

**Bukan sasaran (dicatat untuk nanti)**
- Unggahan lain yang juga lewat function: media acara (20 MB), foto ulasan portal klien, dan showcase. Bentuk masalahnya sama, tapi di luar studio.
- Pembersihan otomatis file yatim di Blob (lihat §6).
- Kolom URL baru di database. Kunci penyimpanan (`storageKey`) sudah cukup.

**Anti-sasaran**
- Pemeriksaan keamanan tidak boleh melemah. Yang harus tetap berlaku: hanya SUPER_ADMIN/TEMPLATE_EDITOR yang boleh mengunggah, tipe file dicek dari isi file (bukan nama), batas per slot dan total 150 MB, jumlah video ≤ 3.
- Browser tidak boleh bisa menulis ke lokasi Blob sembarang, atau mendaftarkan file milik orang lain sebagai aset template.
- Pengembangan lokal tidak boleh jadi butuh akun Vercel.

## 3. Pendekatan yang dipertimbangkan

| | Cara | Untung | Rugi |
|---|---|---|---|
| **A (dipilih user)** | Browser mengunggah langsung ke Vercel Blob dengan token sekali pakai dari API, lalu API mendaftarkan file. Aset diputar dari URL Blob. | Cara resmi Vercel untuk file besar. Blob sudah dipakai. Tidak ada biaya hosting baru. Sekaligus membereskan pemutaran video. | Alur dua langkah (unggah lalu daftar). File yatim bisa terjadi. web-admin butuh paket `@vercel/blob`. |
| B | Pindahkan API ke server tanpa batas (VPS/Railway) | Kode hampir tidak berubah | Hosting dan biaya baru. Web-admin masih di Vercel, jadi tetap perlu A untuk unggahan lewat web-admin. |
| C (dicoret) | Pecah file jadi potongan kecil lewat API | — | Multipart Blob butuh potongan ≥ 5 MB, jadi tetap lewat batas 4,5 MB. Menyimpan potongan di `/tmp` juga tidak bisa, karena tiap request bisa jatuh ke instance yang berbeda. |

## 4. Rancangan

### 4.1 Mode penyimpanan
API menentukan mode dari `MediaStorageService.isBlobConfigured`:

- **blob**: ada `BLOB_READ_WRITE_TOKEN`. Ini mode production dan preview Vercel.
- **direct**: tidak ada token. Ini mode lokal, dan memakai jalur multipart yang sekarang.

Studio menanyakan mode lewat langkah tiket di bawah. Ia tidak menebak dari host.

### 4.2 Langkah 1: tiket unggah
Endpoint baru di API: `POST /templates/uploads/tickets`, untuk peran SUPER_ADMIN dan TEMPLATE_EDITOR. Body-nya JSON kecil:

```
{ templateId?: uuid, files: [{ slot, order, contentType, size }] }   // maks 41 entri
```

Aturan:
- Tiap entri dicek dengan aturan yang sama seperti sekarang: slot dikenal, order dalam rentang, `contentType` diizinkan untuk slot itu, dan `size` ≤ batas slot. Jumlah video ≤ 3, dan total ukuran ≤ 150 MB.
- Kalau `templateId` diberikan, API menghitung juga aset yang sudah tersimpan, memakai aturan `assertAssetBudget` yang sudah ada.
- Mode **direct**: balas `{ mode: 'direct' }`. Studio lalu memakai jalur lama.
- Mode **blob**, untuk tiap file:
  - `storageKey = generateKey(ext)`. Ekstensi dihitung dari `contentType`, dan formatnya tetap `media/<uuid>.<ext>`.
  - Buat `clientToken` dengan `generateClientTokenFromReadWriteToken` dari `@vercel/blob/client`. Pathname-nya dipatok ke `storageKey`, dengan `allowedContentTypes: [contentType]`, `maximumSizeInBytes: batas slot`, `addRandomSuffix: false`, dan `validUntil: sekarang + 1 jam`.
  - Buat `ticket`, yaitu tanda tangan HMAC dari `{ storageKey, slot, order, templateId|null, contentType, exp }`. Kuncinya rahasia baru di `.env`, `TEMPLATE_UPLOAD_TICKET_SECRET`, dan `.env.example` ikut diperbarui.
  - Balasannya: `{ mode: 'blob', files: [{ storageKey, clientToken, ticket }] }`.

Web-admin meneruskan request ini lewat BFF biasa, karena ukurannya kecil.

### 4.3 Langkah 2: unggah langsung
Browser memanggil `put(storageKey, file, { access: 'public', token: clientToken, multipart: file.size > 5 MB, onUploadProgress })` dari `@vercel/blob/client`. File tidak melewati function mana pun.

Studio menampilkan progres unggah, sebagai pengganti status "Mengunggah…" yang sekarang. Unggahan dijalankan berurutan, atau paling banyak 3 sekaligus. Itu keputusan builder.

### 4.4 Langkah 3: daftarkan
Endpoint yang ada menerima bentuk baru dalam JSON, selain multipart yang lama:
- `POST /templates/package`: `{ manifest, assets: [{ fieldName, slot, order, ticket }] }`
- `POST /templates/:id/assets`: `{ assets: [{ slot, order, ticket }] }`

Untuk tiap tiket, API:
1. Memeriksa tanda tangan dan masa berlaku. Untuk `:id/assets`, `templateId` di tiket harus sama dengan `:id`. Untuk paket, `templateId` harus null.
2. Mengambil metadata lewat `head(storageKey)`. Ukurannya menjadi ukuran sebenarnya, dan dicek lagi terhadap batas slot.
3. Membaca 64 byte pertama dari URL Blob (`Range: bytes=0-63`), lalu menjalankan `detectTemplateAsset` yang sudah ada. Tipe dan `mimeType` diambil dari isi file.
4. Menjalankan `assertAssetBudget` dengan ukuran sebenarnya.
5. Menulis ke database dengan transaksi yang sama seperti sekarang. File tidak ditulis ulang, karena sudah ada di Blob.

Kalau ada pemeriksaan yang gagal, semua `storageKey` di request itu dihapus dari Blob dengan `del`, lalu API membalas error. Pesannya sama dengan sekarang, supaya pemetaan pesan Indonesia di studio tetap jalan.

**Aturan tambahan pendaftaran (keputusan gua setelah builder check):**
- Satu handler, dua bentuk: endpoint bercabang berdasarkan `Content-Type`. `application/json` berarti pendaftaran tiket, dan `multipart/form-data` berarti jalur lama (mode direct). `UploadSizeGuard` dan `AnyFilesInterceptor` hanya berlaku untuk multipart. Body JSON dibatasi oleh batas body JSON biasa (manifest ≤ 288 KB + daftar tiket).
- Tipe file: `contentType` di tiket harus **sama** dengan tipe yang terdeteksi dari isi file. Kalau beda, file ditolak dan dihapus dari Blob. Untuk deteksi, 64 byte sudah cukup: semua tanda tangan di `media-signature.ts` dibaca dari 12 byte pertama, termasuk `ftyp` MP4 di offset 4 dan EBML WebM di offset 0.
- Impor ZIP: ZIP dibuka di browser, seperti sekarang lewat `readTemplatePackage`. Yang diberi tiket dan diunggah adalah tiap file aset hasil ekstraksi, bukan ZIP-nya.

### 4.4b Duplikat: salin di server, bukan unduh lalu unggah ulang
- Pendaftaran paket menerima jenis entri kedua: `{ fieldName, slot, order, sourceAssetId }`. Artinya "salin aset tersimpan ini". API memanggil `copy()` dari `@vercel/blob` ke `storageKey` baru (`generateKey`). Isi file tidak lewat function, dan kunci lama tidak pernah dipakai bersama, jadi menghapus template asal tidak merusak salinannya.
- Aset hasil salinan tetap dicek dengan `head()`, deteksi tanda tangan, dan anggaran total, sama seperti aset bertiket.
- Studio mengirim `sourceAssetId` untuk aset tersimpan yang tidak diubah, dan tiket untuk aset lokal yang baru atau diganti. Dengan begitu duplikat tidak bergantung pada CORS atau pemuatan aset di studio. Ini juga menutup celah "duplikat saat aset belum selesai dimuat".
- Di mode direct (lokal), duplikat tetap memakai jalur lama.

### 4.5 Penyajian aset
- API `GET /templates/assets/:assetId/file` dalam mode blob membalas **redirect 302 ke URL Blob**. Dalam mode direct, perilakunya tetap seperti sekarang (stream dan Range).
  - **URL:** dibentuk dari env baru `BLOB_PUBLIC_BASE_URL` (alamat dasar store Blob publik, tidak rahasia) + `storageKey`, tanpa memanggil `head()` di setiap tampilan. Kalau env itu kosong, pakai `head(storageKey).url` dan simpan di cache memori proses.
  - **Cache redirect:** `public, max-age=86400`, tanpa `immutable`, supaya aset yang dihapus berhenti dialihkan paling lama dalam 1 hari. File di Blob sendiri tetap di-cache lama oleh CDN Blob.
  - Aset lama yang tercatat di database tapi tidak pernah sampai ke Blob (karena dulu `put` gagal dan hanya tertulis di `/tmp`) akan memberi 404 dari Blob. Di Vercel, `/tmp` memang tidak permanen, jadi aset itu sudah rusak sejak dulu. Ini tidak ditangani khusus.
- Thumbnail katalog (`previewImageUrl` berupa path relatif ke endpoint yang sama) ikut dialihkan. Tidak ada perubahan yang dibutuhkan.
- Halaman tamu (`/api-proxy` → API) meneruskan redirect itu ke browser, jadi video diputar langsung dari CDN Blob.
- Proxy aset studio di web-admin (`/api/template-assets/[assetId]`) memanggil API dengan `redirect: 'manual'` dan meneruskan 302 itu ke browser, bukan ikut mengalirkan isinya.
- `loadStoredAssets` di studio mengikuti redirect itu dengan `fetch`. Untuk ini URL Blob harus mengizinkan CORS untuk GET (lihat §7.1). **Cadangan kalau CORS tidak diizinkan:** studio mengambil aset lewat API dalam potongan Range ≤ 4 MB, lalu menyambungnya di browser. Setiap respons tetap di bawah batas function. Duplikat tidak terpengaruh, karena memakai salin di server (§4.4b).

### 4.6 Perubahan di studio
- Satu modul baru untuk unggah aset, misalnya `utils/asset-upload.ts`, dipakai oleh simpan template baru, simpan di mode edit (`uploadAssets`), unggah video, duplikat, dan impor ZIP. Isinya: minta tiket, lalu kalau mode `direct` pakai `FormData` lama, dan kalau mode `blob` lakukan `put` per file lalu kirim JSON pendaftaran.
- Pembagian batch 30 MB per request (`planAssetUploads`) hanya berlaku di mode direct. Di mode blob, pendaftaran dikirim sekali per penyimpanan.
- Pesan error baru dalam bahasa Indonesia: unggahan ke penyimpanan gagal, tiket kedaluwarsa, dan file tidak ditemukan saat didaftarkan.

## 5. Batasan
- Arsitektur tetap Monorepo, Next.js, NestJS, Prisma. Tidak ada tabel atau kolom baru.
- Dependensi baru: `@vercel/blob` di web-admin. API sudah memakainya.
- Rahasia baru: `TEMPLATE_UPLOAD_TICKET_SECRET` di `.env` dan `.env.example`, tanpa nilai di repo.
- Env baru yang tidak rahasia: `BLOB_PUBLIC_BASE_URL` (opsional, lihat §4.5).
- `MediaStorageService` perlu cara publik untuk menanyakan mode blob. `isBlobConfigured` sekarang privat, jadi builder memilih: membuatnya publik, atau memakai `isBlob()` yang sudah ada.
- Tidak ada `console.log`, TypeScript strict, dan semua pesan UI berbahasa Indonesia.

## 6. Risiko dan celah yang diketahui
- **File yatim:** file sudah terunggah ke Blob tapi tidak pernah didaftarkan, misalnya karena browser ditutup atau penyimpanan dibatalkan. Ini tidak merusak apa pun, karena tidak ada di database dan tidak dihitung dalam total, tapi memakan kuota Blob. Pembersihannya (cron atau skrip yang membandingkan `list()` Blob dengan `storageKey` di database, untuk file berumur > 24 jam) ditunda ke follow-up.
- **Unggahan bersamaan masih bisa melewati 150 MB sedikit.** Ini sama seperti sekarang dan sudah diterima.
- **URL Blob bersifat publik.** Kuncinya acak dan aset template memang dipakai di halaman publik, jadi ini sama dengan sekarang.

## 7. Yang harus dipastikan saat implementasi (sebelum menulis banyak kode)
1. URL publik Vercel Blob mengirim header CORS yang mengizinkan `fetch` GET dari origin web-admin. Kalau tidak, pakai cadangan potongan Range di §4.5.
2. `head()` dan pembacaan Range 64 byte dari API ke URL Blob bisa dilakukan dari function Vercel.
3. Versi `@vercel/blob` yang terpasang (^2.9) punya `generateClientTokenFromReadWriteToken`, `put` sisi klien dengan opsi `multipart`, dan `copy` di sisi server (`copy` sudah terlihat di ekspor paketnya).
4. Uji coba sungguhan di preview Vercel: unggah video 30 MB, simpan template baru berisi 24 foto, impor ZIP di atas 4,5 MB, dan putar video di halaman tamu sambil lompat ke tengah.

## 8. Diserahkan ke builder
- Nama berkas dan fungsi baru, susunan tes, dan jumlah unggahan paralel.
- Tampilan progres unggah (batang progres atau persen di tombol), mengikuti gaya studio.
- Cara membaca 64 byte pertama (`fetch` dengan Range, atau API SDK yang ada).
