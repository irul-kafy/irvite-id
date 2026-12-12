# Rancangan Tahap 1 — Studio: Bagian Bebas, Latar per Bagian & Tampilan Baru

Tanggal: 12 Desember 2026 · Branch dasar: `feat/studio-p0-fixes` (commit `d29d485`)
Mockup yang disetujui: `../../../../mockups/studio-mockup.html` (di folder `Irvite.id/mockups/`, di luar repo)

## 1. Tujuan & alasan

IRVITE ingin satu **builder undangan** yang dipakai editor admin sekarang, dan nanti (Tahap 4) oleh user yang punya akun, lalu "Pesan" masuk ke dashboard admin. Rasa mengeditnya mirip Canva: klik elemen, geser, ubah ukuran, putar, atur gaya di panel kanan.

Hari ini studio hanya bisa mengedit **sampul** secara bebas. Isi undangan (Salam, Detail Acara, Hitung Mundur, Galeri, Lokasi, RSVP, Penutup) adalah blok jadi di renderer GENERIC — teks dan fotonya tidak bisa diklik, digeser, atau diganti gayanya. Tahap 1 mengubah isi undangan menjadi **bagian-bagian (blok) yang berisi elemen**, menambahkan **latar per bagian** (warna, gradasi, foto, dengan gradasi overlay), dan menata ulang tampilan studio sesuai mockup.

Tahap 1 adalah fondasi untuk Tahap 2 (aset drag & drop + video), Tahap 3 (gerak lengkap, riwayat otomatis, persiapan) dan Tahap 4 (dipakai user + Pesan).

## 2. Sasaran

1. Undangan GENERIC tersusun dari daftar **bagian**. Sampul adalah bagian khusus. Bagian bisa ditambah (termasuk bagian kosong buatan sendiri), dihapus, disembunyikan, diurutkan.
2. Di dalam tiap bagian, elemen bisa **Bebas** (digeser/diputar/diubah ukuran di mana saja di area bagian), **Ikut alur** (tersusun ke bawah, rapi otomatis), atau **Nempel** (tetap di layar saat digulir, selama bagiannya terlihat).
3. Tiap bagian punya **tinggi** (ikut isi / 1 layar / angka tetap) dan **latar**: polos, warna, gradasi, foto (Penuhi/Pas/Ulang), plus **gradasi overlay** (bawah/atas/kiri/kanan/pinggir/merata, warna & kepekatan).
4. Bagian bawaan (Salam, Detail Acara, dst.) dibuat ulang sebagai elemen yang bisa diedit. Data penting tetap **tersambung otomatis** (nama mempelai, tanggal, lokasi, nama tamu, kalimat pembuka/penutup). Fitur fungsional (RSVP + QR tamu, hitung mundur, galeri, peta) tetap berupa elemen **widget** utuh yang bisa diatur posisi, ukuran, warna dan latarnya, tetapi isinya dikelola sistem.
5. Tampilan studio mengikuti mockup: layar penuh tanpa bar dashboard; satu bar atas; rel kiri (Persiapan, Bagian, Tambah, Aset, Gaya, Data, Riwayat); HP "Pas layar"; daftar bagian di samping HP; kotak seleksi + toolbar kecil di atas elemen terpilih; panel kanan berganti antara **pengaturan bagian** (tidak ada elemen terpilih) dan **pengaturan elemen** (tab Isi/Gaya/Gerak/Atur).
6. Template GENERIC lama tetap tampil persis seperti sekarang sampai dibuka & disimpan ulang di studio.

## 3. Bukan sasaran Tahap 1

- Drag & drop file dari komputer, pustaka aset, elemen video, GIF/WebP animasi, video latar per bagian (→ Tahap 2). Tahap 1 hanya menambah unggah **foto latar per bagian** lewat tombol "Pilih foto".
- Animasi keluar, parallax, animasi berulang baru, riwayat simpan otomatis, checklist persiapan baru (→ Tahap 3). Animasi masuk yang sudah ada tetap jalan.
- Akses user (ClientAccount) ke builder, tombol Pesan, alur pesanan (→ Tahap 4).
- Mengubah 6 template CODED (Sekar Kedaton, Aetheria, dll.). Mereka tetap renderer kode sendiri dan tidak bisa diedit di studio.
- Hapus latar foto otomatis (butuh layanan berbayar; keputusan nanti).
- Edit dua elemen sekaligus (multi-select), grup bersarang di dalam grup.

## 4. Anti-sasaran (gagal walau "jalan")

- Undangan yang sudah tayang berubah tampilan tanpa disimpan ulang oleh editor.
- Tampilan berantakan di HP dengan lebar berbeda (360–430 px) — elemen saling tumpuk atau terpotong.
- Data tamu/mempelai yang tertulis mati di desain (tidak tersambung), sehingga semua undangan menampilkan nama contoh.
- Halaman publik jadi lambat atau berat karena konfigurasi terlalu besar.
- Studio terasa seperti form admin lagi (panel pertama berupa formulir data).

## 5. Batasan

- Arsitektur tetap: monorepo Turborepo, Next.js (`web-admin`, `web-invitation`), NestJS (`api-server`), Prisma + MySQL (aturan `AGENTS.md`).
- Konfigurasi template disimpan di `templates.config` (JSON) dan versi di `template_versions.config`; event mengunci `template_version_id`. Tidak ada tabel baru untuk isi desain.
- Skema konfigurasi saat ini didefinisikan di **tiga tempat** yang harus tetap sinkron:
  - API: `apps/api-server/src/templates/dto/template-config.dto.ts` + `utils/config-validator.ts` (batas 64 KB, maks 9 seksi dengan id tetap, maks 40 `canvasElements`).
  - Studio: `apps/web-admin/src/app/templates/utils/template-studio-model.ts`.
  - Renderer: `apps/web-invitation/src/utils/config-normalizer.ts` + `renderers/themes/generic.tsx`.
- Pesan preview admin → iframe divalidasi `apps/web-invitation/src/preview/preview-protocol.ts`; field baru harus ikut divalidasi di sana.
- Aset template: tabel `template_assets` dengan slot `thumbnail|background|ornament|music` (ornamen maks 8, gambar maks 5 MB). Foto latar per bagian butuh slot baru.
- JSON body API sudah 15 MB; tidak perlu diubah.
- Next.js 16 di repo ini punya konvensi yang berbeda (lihat `node_modules/next/dist/docs/` sesuai `AGENTS.md` aplikasi).

## 6. Pendekatan yang dipertimbangkan

| | Pendekatan | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | **Bagian berisi elemen** (`blocks[]`, tiap blok punya `elements[]` dengan mode Bebas/Ikut alur/Nempel). Desain tiap bagian dibuat pada lebar acuan 390 px; lapisan Bebas diskala proporsional mengikuti lebar layar. | Rasa Canva di tiap bagian, tetap rapi di semua HP, data tetap tersambung, cocok dengan mockup. | Pekerjaan paling besar: model baru di tiga tempat, renderer baru, studio ditata ulang. |
| B | Blok tetap jadi, teks/fotonya bisa diklik untuk ganti isi & gaya (tanpa geser). | Cepat. | Tidak bebas; bukan yang diminta. |
| C | Satu kanvas bebas sepanjang halaman (seperti sampul). | Sederhana. | Berantakan di HP berbeda ukuran; sulit ditambah bagian. |

User memilih arah A ("mirip Canva, rapi di HP") pada diskusi 12 Des 2026. Detail teknis di bawah adalah keputusan perancang (bisa dikoreksi).

## 7. Rancangan

### 7.1 Model data (konfigurasi baru, tetap `version: 1`)

Tambahan opsional pada `TemplateConfigV1`:

```ts
layoutMode?: 'legacy' | 'blocks';   // tidak ada / 'legacy' = perilaku lama
blocks?: StudioBlock[];             // dipakai bila layoutMode === 'blocks'

interface StudioBlock {
  id: string;                       // 'blk_xxxx', unik
  kind: 'cover' | 'custom' | 'greeting' | 'eventDetails' | 'countdown'
      | 'gallery' | 'location' | 'rsvp' | 'guestQr' | 'gift' | 'wishes'
      | 'closing';                  // lihat 7.7 no. 6
  label: string;                    // nama tampil di daftar bagian ("Salam")
  hidden?: boolean;
  height: { mode: 'auto' | 'screen' | 'fixed'; px?: number };  // px 120–2400
  background?: BlockBackground;
  elements: CanvasElement[];        // urutan array = urutan alur & lapisan dasar
}

interface BlockBackground {
  type: 'none' | 'color' | 'gradient' | 'image';
  color?: string;                                     // hex
  gradient?: { from: string; to: string; angle: number };
  imageAssetOrder?: number;                         // 0–23, urutan aset slot 'image'
  fit?: 'cover' | 'contain' | 'repeat';
  overlay?: {
    direction: 'none' | 'bottom' | 'top' | 'left' | 'right' | 'edges' | 'even';
    color: string; opacity: number;                   // 0–1
    reach: number;                                    // 10–100 (%)
  };
}
```

`CanvasElement` yang ada dipakai ulang, dengan perubahan:
- `scope` tidak dipakai lagi dalam mode `blocks` (elemen milik bloknya).
- `positionMode`: `free` (x/y dalam px pada bingkai acuan 390 relatif blok, `width` dalam px, `anchorY` top/center/bottom — lihat 7.7 no. 1), `flow` (diabaikan x/y; ada `marginTop/marginBottom` px dan `align`), `sticky` (seperti flow, plus `stickyTop` px).
- `bindingKey` menjadi: `none, coupleTitle, partnerOneName, partnerTwoName, eventDate, eventTime, locationName, locationAddress, guestName, introText, closingText` (5 yang baru diambil dari data event yang sudah ada).
- `kind` ditambah `shape` (persegi/lingkaran/garis lengkung, warna isi) dan `gradientOverlay` (gradasi lepas di atas elemen lain), sesuai mockup "Bentuk" dan "Gradasi". `photoFrame` boleh merujuk `imageAssetOrder` (0–23).
- `widgetKey` tetap: `eventDetails, countdown, gallery, rsvpQr, gift, wishes`, ditambah `map`, `rsvp`, `guestQr` (lihat 7.7 no. 6).

Batas (sama di API, studio, renderer): maks 16 blok; maks 40 elemen per blok; maks 240 elemen total; konfigurasi maks **256 KB** (naik dari 64 KB, hanya untuk `layoutMode: 'blocks'`); tepat satu blok `cover` dan selalu di urutan pertama; blok `eventDetails` wajib ada dan tidak boleh disembunyikan (mengikuti aturan lama). `sections[]` lama tetap ada dan tetap divalidasi; dalam mode `blocks` renderer mengabaikannya.

### 7.2 Aset foto latar
Slot aset baru `image` di `template_assets` (maks 24, PNG/JPEG/WebP, 5 MB, perlu migrasi enum/validasi bila slot disimpan sebagai string terbatas). Studio mengunggahnya lewat rute aset yang sudah ada (`/api/templates/[templateId]/assets`). Foto dirujuk lewat urutan (`imageAssetOrder`, 0–23) pada slot `image`, sama seperti ornamen memakai `assetOrder`; tidak ada id aset di config. Saat preview sebelum simpan, foto dikirim sebagai blob seperti aset lain (protokol preview menerima slot `image`).

### 7.3 Renderer (`web-invitation`)
- `GenericTheme` bercabang: `layoutMode === 'blocks'` → komponen baru `BlocksRenderer`; selain itu jalur lama tanpa perubahan.
- Sampul: blok `cover` dirender sebagai layar penuh di atas halaman sampai tombol buka ditekan (perilaku sampul sekarang, termasuk transisi pembuka).
- Tiap blok: kontainer selebar layar, tinggi sesuai `height`. Di dalamnya dua lapisan:
  1. Lapisan **alur**: elemen `flow`/`sticky` disusun vertikal dengan margin.
  2. Lapisan **bebas**: kontainer berukuran acuan 390 × tinggi-desain, diskala `transform: scale(lebarLayar/390)`; elemen `free` diposisikan absolut di dalamnya. Tinggi blok `auto` = maks(tinggi alur, tinggi terbawah elemen bebas × skala).
- Latar & overlay dirender sebagai lapisan paling bawah blok, foto dengan `loading="lazy"` kecuali blok pertama setelah sampul.
- Elemen terikat data mengambil nilai dari data undangan nyata (atau data contoh di preview), sama seperti `bindingKey` sekarang.
- Mode preview: elemen bisa diklik/diseret (komponen `InteractiveCanvasElementBox` diperluas untuk koordinat px & skala); blok mengirim `PREVIEW_BLOCK_SELECTED`.

### 7.4 Konversi template lama
Fungsi murni `legacyConfigToBlocks(config)` (dipakai di studio, diuji unit) membuat blok dari konfigurasi lama: sampul dari `canvasElements` scope `cover` (atau tata letak sampul bawaan), lalu satu blok per seksi aktif berisi elemen setara (judul, teks terikat data, bingkai foto, widget). Konversi terjadi saat template lama dibuka di studio; tersimpan hanya bila editor menekan Simpan/Tayangkan. Spanduk kecil di studio: "Template ini diubah ke format bagian bebas. Simpan untuk menerapkan." Event yang sudah tayang memakai `template_version` lama sehingga tidak berubah sampai versi baru diterbitkan.

### 7.5 Studio (`web-admin`) — tampilan baru
Mengikuti mockup. Rute studio (`/templates/create`, `/templates/[slug]/edit`) dirender **layar penuh** (tanpa sidebar & bar dashboard).
- **Bar atas:** kembali, nama (bisa diklik untuk ganti), status simpan ("Tersimpan · baru saja" / "Ada perubahan"), urungkan/ulangi, Sampul | Isi undangan, HP | Desktop, putar ulang; kanan: Pratinjau, **Tayangkan** (satu tombol utama), menu ⋯ (Simpan draft, Duplikat, Impor ZIP, Kode template).
- **Rel kiri + panel:** Persiapan (isi lama dipertahankan), **Bagian** (daftar blok: urutkan seret, sembunyikan, hapus, + Bagian dengan pilihan jenis), **Tambah** (Dasar: Teks, Foto, Bingkai, Bentuk, Tombol, Garis, Gradasi, Hiasan; Isi undangan: Tanggal, Hitung mundur, Peta, QR tamu, RSVP, Galeri — klik menaruh di blok aktif, seret ke HP menaruh di titik jatuh), **Aset** (Tahap 1: daftar ornamen & foto yang sudah diunggah, tombol unggah foto; drag & drop di Tahap 2), **Gaya** (warna & font tema, preset), **Data** (data contoh untuk preview — bukan panel pembuka lagi), **Riwayat** (panel yang ada).
- **Panggung:** HP "Pas layar" (skala otomatis mengikuti tinggi jendela), daftar bagian di kanan HP (klik = gulir & pilih blok), kotak seleksi dengan 8 titik + putar, toolbar kecil (font, warna, rata, lapisan, duplikat, kunci, hapus), tombol **+** di bawah blok terpilih, bar zoom bawah.
- **Panel kanan:** tanpa elemen terpilih → pengaturan **blok aktif** (tab Isi / **Latar** / Gerak / Atur: nama, tinggi, latar & overlay, animasi masuk bagian); dengan elemen terpilih → inspector elemen (inspector sekarang dipakai ulang, ditambah posisi Bebas/Ikut alur/Nempel, ukuran px, margin, untuk Bebas: x/y px & rotasi).
- Pintasan: Delete (hapus), Ctrl+D (duplikat), Ctrl+Z / Ctrl+Shift+Z, panah (geser 1 px, Shift = 10 px), Esc (lepas pilihan).
- Pemecahan berkas: `template-studio.tsx` (2.686 baris) dipecah menjadi `studio-shell`, `studio-top-bar`, `studio-rail`, panel per tab, `studio-stage`, `block-inspector`, dengan state & reducer di `utils/` agar bisa diuji unit.

### 7.6 API (`api-server`)
- DTO & validator: field `layoutMode`, `blocks` (+ validasi bertingkat), batas 7.1, slot aset `image`. Tolak `blocks` bila fitur `TEMPLATE_STUDIO_V2` mati.
- Template versioning yang ada (draft → terbit) dipakai apa adanya.

### 7.7 Keputusan perancang (hasil pemeriksaan pembaca independen)

Ditandai sebagai keputusan perancang; user boleh mengoreksi.

1. **Penempatan Bebas pada blok setinggi layar (sampul, "1 layar").** Koordinat `x/y/width` elemen Bebas dalam px pada bingkai acuan 390 × 844. Tiap elemen Bebas punya `anchorY: 'top' | 'center' | 'bottom'` (bawaan `top`; tombol "Buka undangan" & tamu di sampul `bottom`). Di layar sebenarnya, elemen diskala `lebar/390` lalu ditempel ke tepi atas/tengah/bawah blok sesuai `anchorY`, sehingga HP pendek tidak memotong elemen bawah dan HP tinggi tidak menyisakan ruang kosong di bawah. Studio memilih `anchorY` otomatis dari posisi saat dilepas (sepertiga atas/tengah/bawah) dan bisa diubah di tab Atur. Blok tinggi `fixed`: isi yang melewati batas **dipotong**; studio memberi tanda merah di elemen yang keluar batas. Blok `auto` tumbuh mengikuti isi.
2. **Desktop.** Seperti renderer GENERIC sekarang (kolom ber-`max-width`), mode blok dirender dalam **kolom tengah maks 480 px** dengan latar luar = warna latar tema; skala lapisan Bebas = lebar kolom/390 (maks 480/390). Tombol "Desktop" di studio menampilkan pratinjau kolom itu di jendela lebar.
3. **Fitur flag.** Studio layar penuh menggantikan UI Studio V2 di balik flag yang sama `TEMPLATE_STUDIO_V2` / `NEXT_PUBLIC_TEMPLATE_STUDIO_V2`; flag mati = studio lama seperti sekarang. **Renderer `web-invitation` selalu bisa merender `layoutMode: 'blocks'`** (tidak tergantung flag) supaya undangan yang sudah disimpan tidak pernah rusak. API menolak *menyimpan* `blocks` bila flag mati.
4. **Sumber data terikat** (sudah ada di `events.content`, disanitasi `events.service.ts`): `partnerOneName`, `partnerTwoName` dari `content`; `eventDate` & `eventTime` dari `Event.eventDate` (jam diformat WIB/WITA/WIT oleh `datetime-formatter.ts`) atau upacara pertama `ceremonies[0]`; `locationName` = `ceremonies[0].venue`, `locationAddress` = `ceremonies[0].address` (jatuh ke `Event.locationDetails`). Tidak perlu input data baru di Tahap 1. Bila nilai kosong, elemen menampilkan teks cadangan yang diketik editor (bukan nama contoh).
5. **Ketepatan konversi template lama.** Hasil `legacyConfigToBlocks` harus **mirip dan isinya setara** (urutan, teks, warna, font, foto, widget), **bukan identik piksel**. Template lama tetap tampil dengan renderer lama sampai disimpan; editor melihat hasil konversi di studio sebelum menyimpan. Uji: tiap seksi lama → blok dengan elemen & ikatan data yang benar.
6. **Hadiah, ucapan, QR tamu.** `kind` blok ditambah `guestQr`, `gift`, `wishes`, sehingga daftar final: `cover, custom, greeting, eventDetails, countdown, gallery, location, rsvp, guestQr, gift, wishes, closing` (RSVP dan QR tamu tetap terpisah seperti seksi lama; `rsvpQr` tidak dipakai). Widget yang sama (`rsvp`, `guestQr`, `gift`, `wishes`, `map`, `countdown`, `gallery`, `eventDetails`) bisa ditaruh di blok mana pun dari panel Tambah; tiap widget maks 1 per undangan.
7. **Impor/ekspor ZIP.** Paket template sudah membawa `config` utuh dan memvalidasinya lewat `validateTemplateConfig`, jadi `blocks` ikut terbawa; Tahap 1 menambah slot `image` (maks 24) ke validasi paket.

## 8. Pengujian & verifikasi

- Unit: validator API (blok valid/invalid, batas, cover tunggal, eventDetails wajib), normalizer renderer (input rusak → turun ke aman), `legacyConfigToBlocks` (setiap seksi lama → blok; data tersambung terjaga), reducer studio (tambah/hapus/urut blok, pindah mode posisi, undo/redo), protokol preview (field blok & slot `image`).
- Render: uji snapshot ringan `BlocksRenderer` untuk 3 lebar (360/390/430) — elemen bebas tetap di dalam blok.
- Manual di browser (dicatat dengan screenshot): buat template dari kosong, tambah bagian kustom berlatar foto + overlay, taruh teks bebas & foto bingkai, ubah ke Ikut alur, simpan, buka ulang; buka template lama → konversi → simpan; buat event dari template itu dan buka `/i/<kode>` nyata di lebar 360 & 430.
- `npm run test:unit` dan lint lulus.

## 9. Yang diserahkan ke pembangun
Nama komponen/berkas persis, struktur reducer, pilihan pustaka seret (boleh pakai implementasi seret yang sudah ada di `InteractiveCanvasElementBox`), detail visual kecil yang tidak tercantum di mockup, urutan commit.
