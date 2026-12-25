# Studio Fase F: desain milik tiap undangan (rancangan)

Status: disetujui user pada 2026-12-25. Belum ada kode yang ditulis.
Dasar: diskusi 2026-12-13 (`2026-12-13-hasil-diskusi-studio-portal.md`), pemetaan kode 2026-12-25 pada `ca89ba3`.
Pendekatan A disetujui user pada 2026-12-25.

## 1. Tujuan
Setiap undangan punya desain sendiri yang bebas diedit di studio, tanpa mengubah template atau undangan lain. Undangan yang sudah tayang tidak pernah berubah sendiri.

Fase ini juga menjadi pondasi Fase G: portal klien nanti memakai data dan API yang sama.

## 2. Masalah sekarang (terbukti di kode)
1. **Foto belum terkunci.** Acara mengunci versi tata letak (`events.template_version_id`), tetapi foto, video, dan musik selalu diambil dari `template_assets` terbaru. Mengganti atau menghapus aset di studio langsung menghapus berkas lamanya, tanpa memeriksa acara yang memakainya.
2. **Data mempelai tidak tersimpan untuk template studio.** Tema studio tidak punya definisi isi. Akibatnya isi pesanan menjadi `{}`, foto pesanan dilewati, dan isian admin ditolak dengan "Selected template does not support custom content".
3. **Nama pemilik rekening tidak terbaca.** Formulir menyimpan `accountHolder`, sedangkan desain studio membaca `accountName` atau `owner`, sehingga tampil "Nama Pemilik".
4. **Data lengkap belum ada.** Orang tua, nama lengkap, acara kedua, dan cerita direncanakan pada 2026-12-13, tetapi belum bisa ditampilkan di desain studio.

Katalog production belum memuat template studio (dicek 2026-12-25), jadi pelanggan belum terdampak lewat katalog.

**Sampai F1 tayang, jangan tayangkan template studio ke katalog.**

## 3. Bukan tujuan
- Pelanggan mengedit sendiri, login wajib, dan portal: Fase G.
- Batas foto per paket, pembayaran, dan penguncian fitur: Fase H.
- Versi undangan per kelompok tamu: Fase I.
- Enam template kode (Aetheria, Opaline Nocturne, Ranah Cinta, Royal Velvet, Sekar Kedaton, Swarga Dewata) tidak masuk studio dan tidak berubah.
- Upload font dan CSS kustom.

## 4. Anti-tujuan (gagal walau semua tes lulus)
- Undangan lama berubah tampilannya, atau fotonya hilang.
- Perubahan draf, termasuk ganti foto, terlihat tamu sebelum ditayangkan.
- Desain atau foto satu pasangan muncul di katalog, atau terbuka di undangan pasangan lain.
- Ganti template menghapus nama, tamu, RSVP, atau ucapan.

## 5. Pendekatan yang dipertimbangkan
- **A (dipilih user):** undangan punya tabel desain sendiri. Aman, bisa mulai kosong, siap untuk portal. Perlu dua tabel baru.
- **B:** template tersembunyi per undangan. Lebih cepat dibuat, tetapi daftar template penuh dan desain pribadi berisiko masuk katalog.
- **C:** simpan perbedaannya saja. Hemat tempat, tetapi tidak bisa mulai kosong dan tetap bergantung pada template.

## 6. Yang dilihat admin

Halaman acara mendapat tab **Desain**:

```
Desain undangan
  [pratinjau HP]   Asal: Senja Danau (template studio)
                   Tayang: versi 3 · 25 Des 2026, 14.10
                   Draf: ada perubahan yang belum ditayangkan

                   [Edit desain]  [Ganti desain]  [Riwayat]
```

- **Edit desain** membuka studio yang sama di `/events/:eventId/design`. Pratinjau memakai nama, tanggal, lokasi, dan foto acara yang sebenarnya.
- Tombol di studio: **Simpan draf** dan **Tayangkan desain**. Simpan otomatis tetap berjalan untuk draf.
- Untuk acara yang belum dipublikasikan, setelah menayangkan desain muncul: "Desain siap. Tamu baru bisa membukanya setelah acara dipublikasikan."
- Panel Data berisi data acara asli dengan tombol **Simpan data** sendiri. Keterangannya: "Data acara langsung terlihat tamu setelah disimpan." Perilaku ini sama dengan tab Konten sekarang.
- Bagian khusus katalog (kode template, thumbnail, kategori, duplikat template) tidak tampil saat mengedit undangan.
- Acara dengan salah satu dari enam template kode tidak punya tombol Edit desain. Keterangannya: "Template ini tidak bisa diedit di studio."

**Ganti desain** (F3) menawarkan "Mulai dari kosong" dan daftar template studio yang tersedia.
- Pilihan hanya mengganti **draf**. Tamu tetap melihat desain lama sampai ditayangkan.
- Draf yang belum ditayangkan akan tertimpa, jadi muncul konfirmasi.
- Data acara, foto acara, tamu, RSVP, dan ucapan tidak disentuh.
- Pindah antara template kode dan studio tetap memakai aturan lama (acara belum tayang dan isinya kosong), karena bentuk datanya berbeda.

**Reset seperti semula** (F3):
- Bagian yang berbeda dari asalnya diberi tanda "Diubah" dan bisa dikembalikan satu per satu.
- Tersedia juga reset seluruh desain. Hasilnya masuk ke draf dan bisa di-undo selama studio terbuka.
- Desain yang dimulai dari kosong tidak punya template asal, jadi tombol ini tidak tampil.

**Riwayat** menampilkan versi tayang. **Kembalikan** menyalin versi itu ke draf, tidak langsung ke tamu.

## 7. Data

Dua tabel baru. Tidak ada kolom lama yang diubah atau dihapus.

**`event_design_versions`** (`EventDesignVersion`)

| Kolom | Keterangan |
|---|---|
| `id`, `event_id` | Induk: acara, `onDelete: Cascade` (turunan langsung Event) |
| `version_no` | Unik per acara |
| `status` | `DRAFT`, `PUBLISHED`, `ARCHIVED` (enum `TemplateVersionStatus` yang ada) |
| `config` | Tata letak, batas dan validasi sama dengan template |
| `assets` | JSON `[{ slot, order, assetId }]`: daftar aset milik versi ini |
| `origin_version_id` | Menunjuk salinan awal dari template (baris yang tidak pernah diedit), dipakai untuk reset. Kosong bila mulai dari kosong |
| `source_template_id`, `source_template_version_id` | Catatan asal, boleh kosong, tanpa foreign key |
| `created_by`, `changelog`, `created_at`, `updated_at`, `published_at` | Sama dengan versi template |

Indeks: unik (`event_id`, `version_no`) dan (`event_id`, `status`).

**`event_design_assets`** (`EventDesignAsset`)

| Kolom | Keterangan |
|---|---|
| `id`, `event_id` | Induk: acara, `onDelete: Cascade` |
| `slot`, `mime_type`, `created_at` | Sama dengan aset template |
| `storage_key` | Berkas fisik. Boleh sama dengan milik template atau acara lain |

Indeks: unik (`event_id`, `storage_key`) dan indeks `storage_key`.

Aturan:
1. **Baris aset tidak pernah diubah.** Ganti foto berarti baris baru dan daftar `assets` draf yang baru. Versi tayang tetap memakai foto lamanya.
2. **Satu draf dan satu versi tayang per acara.** Menayangkan draf mengarsipkan versi tayang sebelumnya dalam satu transaksi.
3. **Desain aktif** adalah versi `PUBLISHED`. Kalau tidak ada, dipakai cara lama (versi template yang dikunci).
4. **Riwayat:** simpan 5 versi yang pernah tayang, ditambah setiap salinan awal yang masih dirujuk versi tersisa. Panel Riwayat hanya menampilkan versi yang pernah tayang.
5. **Batas:** sama dengan template: konfigurasi 256 KB, aset yang dipakai draf 150 MB, 3 video. Tidak ada thumbnail katalog.

### Berkas dipakai bersama
- Menyalin desain hanya menyalin catatan aset. Berkasnya tidak digandakan.
- Berkas fisik hanya dihapus kalau tidak ada baris di `template_assets` **dan** `event_design_assets` yang memakainya.
- Aturan itu berlaku di semua tempat yang menghapus berkas aset: ganti aset template, hapus aset template, hapus template permanen, pembersihan setelah unggahan gagal, bersih-bersih riwayat, dan hapus acara permanen.
- Penyalinan dan perubahan aset template mengunci baris template yang sama, supaya berkas tidak terhapus tepat saat disalin.
- Simpan draf, tayangkan, dan bersih-bersih mengunci baris acara yang sama.
- Aset tanpa pemakai dibersihkan setelah 24 jam, supaya undo di studio tetap aman.

### Kapan salinan dibuat
- Saat acara atau pesanan dibuat dari template studio: salinan dibuat dalam transaksi yang sama sebagai versi 1, `PUBLISHED`, sekaligus menjadi salinan awalnya sendiri.
- **Ganti desain dari template (F3)** membuat dua baris: salinan awal (`ARCHIVED`, belum pernah tayang) dan draf yang bisa diedit.
- Saat draf itu ditayangkan, `events.template_id` dan `events.template_version_id` ikut menunjuk template barunya, atau kosong bila mulai dari kosong.
- Formulir ubah acara yang lama juga membuat salinan bila templatenya diganti ke template studio. Aturan lamanya tetap berlaku di formulir itu.
- **Acara lama dari template studio:** salinan dibuat dari tampilan saat itu, tepat sebelum aset templatenya diubah atau dihapus, atau saat "Edit desain" pertama ditekan. Tidak perlu skrip data di production.
- Data contoh (`sampleData`) tidak ikut disalin.

## 8. API

Semua di bawah `/api/v1/events/:eventId/design`. SUPER_ADMIN boleh untuk semua acara, ADMIN hanya untuk acara miliknya, peran lain ditolak. Acara yang diarsipkan hanya bisa dibaca. Penanda `TEMPLATE_STUDIO_V2` tetap berlaku untuk mengedit, tetapi tidak untuk tampilan tamu.

| Metode | Alamat | Guna |
|---|---|---|
| GET | `/` | Versi tayang, draf, asal, dan daftar aset |
| GET | `/versions` | Riwayat |
| POST | `/draft` | Buat atau ganti draf dari `current`, `origin`, `version`, `template`, atau `blank` |
| PATCH | `/draft` | Simpan konfigurasi dan daftar aset, dengan `expectedUpdatedAt` |
| POST | `/draft/publish` | Tayangkan, dengan `expectedUpdatedAt` |
| POST | `/uploads/tickets`, `/assets` | Unggah aset lewat jalur Blob yang sudah ada |
| GET | `/assets/:assetId/file` | Berkas untuk studio (butuh login) |

- Perubahan dari dua tab ditolak dengan kode `VERSION_CONFLICT`, sama dengan studio template.
- Setiap `assetId` di draf wajib milik acara itu. Kalau tidak, permintaan ditolak.
- Setiap gambar atau video yang dirujuk konfigurasi wajib ada di daftar aset saat ditayangkan.
- Buat draf, tayangkan, ganti desain, dan kembalikan dicatat di `activity_logs`.

**Berkas untuk tamu:** `GET /events/public/design-assets/:assetId/file`. Hanya melayani aset milik versi yang sedang atau pernah tayang, dari acara yang sudah dipublikasikan dan belum kedaluwarsa. Versi lama tetap dilayani supaya halaman yang sedang dibuka tamu tidak kehilangan foto saat desain baru ditayangkan. Aset yang hanya ada di draf tidak dilayani. Dukungan Range, cache, dan pengecualian batas permintaan sama dengan rute aset template.

**Halaman tamu:** `/e/:slug` dan `/i/:code` memakai satu fungsi yang sama untuk memilih desain aktif. Bentuk responsnya tetap, hanya `src` aset yang berbeda. Desain dari kosong dikirim dengan `themeCode: "GENERIC"`.
- Pencarian desain hanya dijalankan untuk acara dengan template studio, dan mulai F3 juga acara tanpa template. Enam template kode tidak mendapat query tambahan.
- Kalau tabel baru belum ada di database, halaman tamu memakai cara lama dan mencatat peringatan, bukan gagal.

**Mempublikasikan acara** ditolak hanya kalau acara itu tanpa template, punya draf desain, dan belum punya desain tayang: "Tayangkan desain undangan dulu." Acara tanpa template dan tanpa desain tetap bisa dipublikasikan dengan tema standar, seperti sekarang.

## 9. Data acara di desain studio

F1 memberi semua template studio satu definisi isi. Aturan pemilihannya berdasarkan `renderer = GENERIC` atau desain milik acara, bukan nama tema, dan dipakai di semua tempat yang memvalidasi isi.

- **Isi:** `partnerOneName`, `partnerTwoName`, `partnerOneFullName`, `partnerTwoFullName`, `partnerOneFamily`, `partnerTwoFamily`, `timeZone`, `openingText`, `statement`, `prayer`, `prayerSource`, `closingMessage`, `ceremonies` (maks 4), `story` (maks 6), `giftAccounts` (maks 4). Batas panjangnya mengikuti Aetheria.
- `timeZone` tidak wajib dan memakai `Asia/Jakarta` bila kosong.
- **Media:** `hero`, `gallery` (naik dari 6 ke 24 foto di admin; formulir pesanan pelanggan tetap 6), `qris`, `bg-music`.
- Desain studio membaca `accountHolder` lebih dulu, lalu `accountName` dan `owner` untuk data lama.

F4 menampilkan data yang belum punya tempat:
- Teks terikat baru: nama lengkap dan keluarga kedua mempelai, kutipan, doa, serta nama, waktu, tempat, dan alamat acara kedua.
- Widget baru: **Cerita** dan **Susunan acara**, dengan pengaturan gaya yang sama seperti widget lain.
- Elemen dengan data kosong tidak tampil di undangan. Di studio tampil keterangan "Belum diisi".

## 10. Bagian pekerjaan

Setiap bagian punya rencana kerja sendiri, satu PR ke `main`, cek di layar, dan persetujuan user.

| Bagian | Isi | Hasil yang bisa dicoba |
|---|---|---|
| **F1. Data dan foto aman** | Dua tabel, salinan saat acara dibuat, tampilan tamu dari salinan, berkas aman, definisi isi, perbaikan rekening | Pesan dari template studio menyimpan nama dan foto. Foto template diganti, undangan lama tetap |
| **F2. Edit desain per undangan** | API desain, tab Desain, studio untuk acara, riwayat | Edit satu undangan, tayangkan, undangan lain tetap |
| **F3. Kosong, ganti, reset** | Mulai kosong, ganti desain, tanda "Diubah", reset | Ganti template tanpa kehilangan data |
| **F4. Data lengkap** | Orang tua, nama lengkap, acara kedua, cerita | Semua isian pasangan tampil di desain studio |

F1 menjadi syarat F2, dan F2 menjadi syarat F3. F4 hanya butuh F1.

## 11. Rilis ke production
1. User mencadangkan database, lalu menjalankan migrasi F1. Migrasi hanya menambah dua tabel, jadi kode lama tetap berjalan.
2. Setelah migrasi terbukti berhasil, PR F1 di-merge. **Urutan ini wajib**, karena `main` langsung tayang dan build tidak menjalankan migrasi.
3. F2, F3, dan F4 tidak butuh migrasi baru.
4. Kalau kode harus dikembalikan, tabel baru dibiarkan. Selama kode lama aktif, foto template studio tidak boleh diganti atau dihapus dan template acara tidak boleh diganti, karena kode lama menghapus berkas tanpa memeriksa salinan milik acara. Acara dari template kembali memakai versi template yang dikunci. Setelah F2, desain yang sudah diedit tidak tampil selama kode lama aktif, tetapi datanya tetap ada.

Claude tidak menyentuh database production. Perintah lengkap diberikan saat F1 siap.

## 12. Pengujian
- Tes otomatis: penyalinan, penguncian versi, hak akses, konflik dua tab, penghapusan berkas bersama, isi acara, dan pesanan.
- Tangkapan layar pembanding: undangan yang sama sebelum dan sesudah memakai salinan harus identik.
- Cek di layar pada 390×844 dan 1280×800: pesan, edit, ganti foto, tayangkan, kembalikan, ganti template.

Fokus tinjauan, yang paling mungkin merusak:
1. Foto template diganti saat ada acara lama yang belum punya salinan: undangan tetap menampilkan foto lama.
2. Foto diganti di draf tetapi belum ditayangkan: tamu tetap melihat foto lama.
3. Template atau acara dihapus permanen saat berkasnya masih dipakai pihak lain: berkas tetap ada.
4. Dua admin mengedit undangan yang sama: yang terlambat mendapat pesan konflik, tidak menimpa.
5. Desain baru ditayangkan saat tamu sedang membuka halaman: foto yang belum termuat tetap muncul.
6. ADMIN membuka desain acara milik admin lain, atau memasang `assetId` acara lain: ditolak.

## 13. Keputusan Claude (silakan dikoreksi)
1. Menyimpan 5 versi tayang terakhir per undangan.
2. Galeri template studio naik dari 6 ke 24 foto di admin. Formulir pesanan pelanggan tetap 6. Batas per paket menyusul di Fase H.
3. Data acara langsung berlaku setelah disimpan. Yang memakai draf hanya desain.
4. Kembalikan versi dan reset masuk ke draf dulu, tidak langsung ke tamu.
5. F4 ditambahkan karena data itu sudah disepakati pada 2026-12-13 tetapi belum dibuat.

## 14. Diserahkan ke pembangun
- Nama komponen, pembagian berkas, dan cara memisahkan penyimpanan studio agar bisa dipakai untuk template maupun acara.
- Detail visual tab Desain, mengikuti gaya admin yang ada.
- Pesan pratinjau untuk data acara, selama pemeriksaan asal pesan (`isTrustedOrigin`) tidak dilonggarkan.
