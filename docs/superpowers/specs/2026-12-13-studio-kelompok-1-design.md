# Rancangan Kelompok 1: Studio Bebas (Fase A–E)

Tanggal: 13 Desember 2026. Branch dasar: `feat/studio-p0-fixes` (HEAD `fcf7a50`).
Ringkasan diskusi lengkap (semua kelompok): `2026-12-13-hasil-diskusi-studio-portal.md`.
Dokumen ini meneruskan rancangan Tahap 1: `2026-12-12-studio-tahap-1-bagian-bebas-design.md`.

Tanda **(Keputusan Claude)** menandai hal yang tidak diputuskan pengguna. Pengguna dapat mengoreksinya.

## 1. Tujuan & alasan

Studio IRVITE harus terasa seperti Canva: **sebebas mungkin**. Siapa pun yang membuat undangan (admin sekarang, pelanggan nanti di Kelompok 3) dapat memilih, menggeser, mengubah ukuran, memutar, menumpuk, menghapus, dan menduplikat apa saja yang terlihat di HP. Tidak boleh ada kotak, border, latar, atau judul yang muncul sendiri dan tidak bisa diatur.

Tahap 1 dinyatakan selesai, tetapi saat dipakai pengguna ternyata banyak yang rusak. Foto tidak bisa diperbesar/diperkecil dan selalu tampil dengan bingkai dan latar. Penyebabnya, verifikasi Tahap 1 hanya memeriksa data (simpan/buka/versi) dan tata letak halaman, tanpa benar-benar memakai alatnya di layar. Kelompok 1 memperbaiki itu lebih dulu (Fase A), lalu membangun kebebasan penuh di atasnya (Fase B–E).

## 2. Sasaran

1. **Fase A, perbaikan:** semua pengaturan yang ada di panel studio benar-benar berpengaruh, di studio maupun di undangan publik. Foto mengikuti ukuran kotaknya. Resize bekerja di semua arah. Cara verifikasi diperbaiki.
2. **Fase B, foto & media:** elemen foto setara Canva (ukuran, potongan, bentuk, border, bayangan opsional, ganti foto, seret dari Aset). Galeri dengan **tata letak pilihan**. Foto bisa diperbesar layar penuh. Elemen video dan latar video.
3. **Fase C, kerapian & kenyamanan:** garis bantu dan magnet, pilih banyak dan grup, panel lapisan, salin-tempel, peringatan keluar batas, pustaka hiasan bawaan, simpan otomatis, kunci tampilan.
4. **Fase D, interaksi & animasi:** setiap elemen dapat diberi aksi klik dan gaya saat ditekan. Ada menu navigasi, popup, tampilkan/sembunyikan, musik, dan animasi saat muncul.
5. **Fase E, data, teks & sampul:** panel **Data** ("isi sekali, tampil di semua bagian"), widget data yang tampilannya bisa diatur, Detail Acara boleh dihapus, teks lengkap dan upload font, sampul bebas.

## 3. Bukan sasaran

- Desain per undangan, mulai kosong/dari template untuk pelanggan, dan "Reset seperti semula" terhadap template asal (Kelompok 2, Fase F).
- Akun pelanggan, portal klien, halaman Tamu, link grup, QR grup (Kelompok 3, Fase G).
- Pembayaran dan paket, termasuk penguncian fitur per paket (Fase H). Di Kelompok 1 semua fitur studio terbuka untuk editor admin.
- Kustom lanjutan (CSS) dan Versi undangan (Fase G/I).
- Memasukkan 6 template kode (Aetheria, Opaline Nocturne, Ranah Cinta, Royal Velvet, Sekar Kedaton, Swarga Dewata) ke studio. Mereka dibiarkan apa adanya.
- Mode Mudah/Lanjutan. Studio hanya punya satu mode.
- Galeri bebas susun. Galeri hanya dari tata letak pilihan.
- Grup bersarang (grup di dalam grup).

## 4. Anti-sasaran (gagal walau "jalan")

- **Undangan atau template yang sudah tayang berubah tampilan** karena perubahan kode, tanpa disimpan ulang oleh editornya.
- Ada pengaturan di panel yang tidak berpengaruh apa pun di layar. Lebih baik tombolnya disembunyikan daripada tidak berfungsi.
- Tampilan di studio berbeda dari tampilan di undangan publik.
- Desain bebas tetapi hasilnya mudah berantakan: elemen hilang keluar layar tanpa tanda, tumpang tindih tanpa bisa dipilih.
- Halaman publik menjadi lambat atau berat (foto/video besar tidak dikompres, konfigurasi membengkak).
- Fitur dinyatakan "selesai" tanpa dicoba langsung di layar.

## 5. Batasan

- Arsitektur tetap: monorepo Turborepo, Next.js 16 (`web-admin` port 3001, `web-invitation` port 3002), NestJS (`api-server`), Prisma + MySQL (aturan `AGENTS.md`). UI berbahasa Indonesia. Tanpa secret di kode. Migrasi hanya lokal.
- Skema konfigurasi blok ada di **tiga tempat** yang wajib sinkron:
  - API: `apps/api-server/src/templates/` (DTO + `utils/config-validator.ts`, validasi blok).
  - Studio: `apps/web-admin/src/app/templates/utils/template-studio-model.ts`.
  - Renderer: `apps/web-invitation/src/utils/config-normalizer.ts` dan `src/preview/preview-types.ts`.
- Pesan pratinjau admin → iframe divalidasi di `apps/web-invitation/src/preview/preview-protocol.ts`. Field baru wajib ikut divalidasi.
- Batas sekarang (`BLOCK_LIMITS`): 16 bagian, 40 elemen per bagian, 240 elemen total, konfigurasi blok 256 KB, frame acuan 390×844, kolom desktop 480 px, foto template 24 (slot `image`, 5 MB per file, dikompres ke WebP 1600 px).
- Penyimpanan template lewat versi: PATCH draft dengan `expectedUpdatedAt` (409 bila bentrok), Tayangkan hanya SUPER_ADMIN. Event mengunci versi PUBLISHED saat dibuat.
- Aset publik wajib lewat rewrite `/api-proxy` (lihat `renderers/blocks/template-asset-src.ts`).
- Belum ada alat tes browser/tangkapan layar di repo. `web-admin` dan `web-invitation` memakai `tsx --test`, `api-server` memakai Jest.

## 6. Temuan Fase A (bukti dari kode dan pemakaian, 13 Desember 2026)

| # | Masalah | Penyebab |
|---|---|---|
| A1 | Foto selalu lengkungan 150×200 dengan border, bayangan, latar gradasi, dan jarak bawah 2rem, berapa pun ukuran kotaknya. Berlaku juga di undangan publik | Elemen `photoFrame` digambar dengan `HeroArch` sampul lama (`renderers/themes/generic.tsx`), yang ukurannya dikunci CSS `.gt-hero__arch` |
| A2 | Bentuk bingkai (Lengkung/Bulat/Kotak/Asli) dan bayangan tidak berpengaruh | Renderer blok tidak membaca `frameShape`/`shadow` |
| A3 | Kedelapan pegangan resize hanya mengubah lebar, termasuk pegangan atas/bawah | `InteractiveBlockElementBox.tsx` hanya menghitung `width` |
| A4 | Kotak seleksi tidak pas dengan fotonya | Akibat A1 |
| A5 | Tab **Gerak** (animasi masuk dan animasi berulang) dan **efek teks** tidak berpengaruh di undangan berformat bagian | `BlocksRenderer` tidak memakai `enterEffect`, `animation`, `textEffect` |
| A6 | Aksi tombol `scroll-rsvp`/`scroll-map` tidak berjalan | Hanya `open-cover` yang ditangani |
| A7 | Kolom angka di panel Atur terpotong (320 tampil "20", 300 tampil "3") | Lebar input terlalu sempit |
| A8 | Ikon elemen foto di panel kanan memakai huruf "T" | Peta ikon per jenis elemen |
| A9 | Lebar elemen boleh sampai 780 px pada frame 390, sehingga elemen bisa hilang keluar layar | `MAX_ELEMENT_WIDTH_PX` |
| A10 | Toolbar aksi menutupi bagian atas elemen terpilih | Posisi toolbar |
| A11 | Foto HEIC ditolak dengan pesan "maksimal 5 MB", padahal masalahnya format | Pesan error tunggal untuk dua penyebab |
| A12 | "Buat baru" diam-diam berisi template katalog pertama | `buildStudioInitial` memakai `FIXED_CATALOG_TEMPLATES[0]` |

## 7. Pendekatan yang dipertimbangkan

### 7.1 Menjaga tampilan yang sudah tayang tetap sama
| | Pendekatan | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | **Revisi render di konfigurasi**: `config.renderRevision` (tidak ada = 1, tampilan sekarang). Konfigurasi yang disimpan studio setelah Fase A ditulis dengan revisi 2. Renderer memilih perilaku per revisi. Saat konfigurasi revisi 1 dibuka di studio, elemen lama dikonversi ke bentuk eksplisit yang tampil sama (misalnya foto lama menjadi foto lengkung 150×200 dengan border 3 px dan bayangan), lalu bebas diubah | Satu tempat untuk memutuskan. Versi yang sudah PUBLISHED tidak pernah berubah. Mudah diuji | Renderer membawa dua jalur untuk beberapa jenis elemen |
| B | Tanda per elemen (`legacyLook: true`) | Lebih halus | Banyak tanda tersebar. Mudah lupa di elemen baru |
| C | Migrasi database semua konfigurasi | Kode bersih | Mengubah data yang sudah tayang. Melanggar anti-sasaran |

### 7.2 Elemen foto
| | Pendekatan | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | Tetap jenis `photoFrame`. Di revisi 2, fotonya mengisi kotak elemen (lebar × `heightPx`), dengan field gaya baru | Tidak menambah jenis. Konversi revisi 1 → 2 mudah | Nama jenis tidak persis "image" |
| B | Jenis baru `image`, dan `photoFrame` dibiarkan | Nama jelas | Dua jenis untuk hal yang sama di panel Tambah dan inspector |

### 7.3 Galeri
| | Pendekatan | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | Widget `gallery` berupa elemen bebas (posisi dan ukuran kotaknya bebas) dengan `galleryLayout` pilihan dan pengaturan sederhana | Selalu rapi berapa pun jumlah foto. Sesuai keputusan pengguna | Tata letak terbatas pada daftar pilihan |
| B | Galeri bebas susun dari foto lepas dan wadah slide | Bebas penuh | Ditolak pengguna. Bermasalah bila jumlah foto berubah |

### 7.4 Interaksi
| | Pendekatan | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | Satu objek `interaction` per elemen: `{ action, ...parameter aksi, press }`. Satu aksi per elemen | Mudah dipahami. Panel sederhana. Mudah divalidasi | Tidak bisa merangkai beberapa aksi sekaligus |
| B | Daftar pemicu → aksi seperti Figma | Sangat fleksibel | Rumit untuk pelanggan. Validasi berat |

## 8. Rancangan per fase

### Fase A: Perbaikan
1. **Revisi render** (7.1). Tambah `renderRevision?: 1 | 2` di ketiga skema. Studio selalu menyimpan revisi 2 dan mengonversi elemen revisi 1 saat dibuka (konversi hanya di editor, sama seperti konversi legacy → blok di Tahap 1: database tidak berubah sampai disimpan).
2. **Foto (A1, A2, A4)** pada revisi 2:
   - Foto mengisi kotak lebar × `heightPx` (wajib untuk foto, bawaan sesuai rasio foto).
   - Tanpa border, bayangan, latar, atau margin bawaan.
   - `frameShape`: `none` (asli/persegi), `rounded`, `circle`, `arch`, ditambah `cornerRadiusPx` untuk `rounded`.
   - `shadow` memakai preset yang ada.
   - Tambah `borderWidthPx` dan `borderColor` (bawaan 0).
   - `fit`: `cover` (isi penuh, terpotong) atau `contain` (utuh).
   - Semua dirender dengan komponen yang sama di studio dan publik.
3. **Resize (A3):**
   - **Foto, bentuk, hiasan, gradasi, widget:** pegangan sudut memperbesar/memperkecil proporsional. Tahan Shift untuk bebas. Pegangan kiri/kanan mengubah lebar, pegangan atas/bawah mengubah tinggi. Sisi yang berlawanan tetap di tempat.
   - **Teks:** pegangan kiri/kanan mengubah lebar (teks membungkus ulang). Pegangan sudut memperbesar/memperkecil ukuran huruf secara proporsional. Pegangan atas/bawah disembunyikan **(Keputusan Claude)**.
   - Patch transform menyertakan `heightPx` dan `fontSizePx` bila berubah.
4. **Gerak dan efek (A5):** renderer blok menjalankan animasi masuk (`enterTrigger` open/scroll, `enterEffect`, `enterDelaySec`), animasi berulang (`animation`, `durationSec`), dan `textEffect`. Pengguna sistem dengan pengaturan "kurangi gerakan" mendapat tampilan tanpa animasi.
5. **Aksi tombol (A6):** `scroll-rsvp` dan `scroll-map` menggulir ke bagian RSVP/Lokasi pertama. Di Fase D, aksi ini digantikan sistem interaksi.
6. **Panel (A7, A8, A10):** kolom angka muat 4 digit. Ikon sesuai jenis elemen. Toolbar diletakkan di atas kotak seleksi, atau di bawahnya bila tidak muat. Toolbar tidak menutupi elemen.
7. **Batas (A9):** lebar maksimal 600 px **(Keputusan Claude)**. Posisi dijaga supaya minimal 24 px elemen tetap berada di dalam frame, sehingga elemen tidak bisa hilang total.
8. **HEIC (A11):** pesan dipisah: "Format HEIC belum didukung. Ubah ke JPG/PNG lalu unggah lagi." dan "Foto maksimal 25 MB". Konversi HEIC otomatis butuh pustaka tambahan, jadi butuh persetujuan pengguna (lihat bagian 11).
9. **Buat baru (A12):** template baru dimulai dengan Sampul kosong (latar polos, tanpa elemen) dan satu bagian kosong **(Keputusan Claude)**. Pilihan "dari template" datang di Fase F.
10. **Verifikasi:**
    - Setiap tugas yang terlihat di layar ditutup dengan pemakaian langsung di browser: geser, resize semua pegangan, ubah setiap pengaturan yang disentuh.
    - Hasilnya dibandingkan di studio dan di undangan publik (`/i/<kode>`) pada 360, 390, dan 430 px, dengan tangkapan layar sebagai bukti.
    - Tes otomatis tangkapan layar diusulkan (bagian 11).

### Fase B: Foto & media
1. **Ganti foto langsung dari elemen:** tombol "Ganti foto" di panel Isi dan di toolbar, membuka unggah atau pilihan dari Aset.
2. **Seret dari Aset ke HP** membuat elemen foto di titik jatuh. Ukuran awal mengikuti rasio asli foto, dengan lebar 240 px **(Keputusan Claude)**.
3. **Atur potongan:** dobel-klik foto untuk menggeser bagian foto yang terlihat (`focalX`, `focalY` 0–100, dipakai sebagai `object-position`).
4. **Unggah lalu taruh:** unggahan dari panel Tambah → Foto langsung membuat elemen di tengah bagian yang terlihat.
5. **Galeri** (widget `gallery`, 7.3):
   - `galleryLayout`:
     - `slide`: satu foto besar bergantian.
     - `slidePreview`: foto besar dengan baris pratinjau.
     - `slideDown4`: 4 foto per slide, berjalan sendiri ke bawah.
     - `slideLeft4`: 4 foto memanjang, digeser ke samping.
     - `grid2` / `grid3`: kisi 2/3 kolom.
     - `masonry`: susun bata.
   - Pengaturan: rasio foto (asli, 1:1, 4:5, 3:4, 16:9), jarak, sudut, putar otomatis dan jedanya, titik penanda, panah, judul galeri (teks atau disembunyikan).
   - Isi foto:
     - Di undangan sungguhan: media galeri acara.
     - Di pratinjau template: foto contoh dari Aset template, atau placeholder bila kosong.
   - Bisa digeser jari dan mouse.
6. **Perbesar foto:** ketuk foto galeri, atau foto yang aksinya "perbesar", membuka layar penuh yang bisa digeser, dan ditutup dengan tombol, ketukan di luar foto, atau Escape.
7. **Video:**
   - Elemen `video` (MP4/WebM) dengan pilihan putar otomatis tanpa suara berulang, atau tombol putar. Ada gambar sampul.
   - **Latar video** per bagian (`background.type = 'video'`) dengan gambar cadangan.
   - Slot aset `video`: maksimal 3 per template, 30 MB per file **(Keputusan Claude)**.
   - Video tidak dimuat sebelum bagiannya mendekati layar.

### Fase C: Kerapian & kenyamanan
1. **Garis bantu dan magnet:** saat menggeser atau resize, elemen menempel (batas 6 px) ke tengah dan tepi bagian serta tengah dan tepi elemen lain, dengan garis bantu tampil. Tahan Alt untuk mematikan magnet.
2. **Pilih banyak:** Shift-klik, atau seret kotak di area kosong. Geser, hapus, duplikat, dan ubah warna bersama.
3. **Ratakan dan sebar:** kiri, tengah, kanan, atas, tengah, bawah, dan sebar merata.
4. **Grup:** Ctrl+G / Ctrl+Shift+G. Field `groupId` di elemen. Klik memilih seluruh grup, dobel-klik memilih anggotanya. Satu tingkat saja.
5. **Panel lapisan** (panel kanan, tab Bagian / Lapisan): daftar elemen bagian terpilih dengan gambar kecil, nama, sembunyikan, kunci, hapus, dan seret untuk mengubah urutan tumpukan. Ada tanda Bebas / Ikut alur.
6. **Salin-tempel:** Ctrl+C / Ctrl+V / Ctrl+D, antar bagian dan antar template dalam satu sesi browser. **Duplikat bagian** utuh.
7. **Peringatan keluar batas:** elemen yang terpotong tepi bagian atau keluar frame diberi tanda di kotak seleksi dan di panel lapisan. Hanya peringatan, tidak dilarang.
8. **Pustaka hiasan bawaan:** set SVG orisinal IRVITE (bunga, garis, bingkai, ikon) di `web-invitation/public`. Dipakai lewat `libraryKey`, dan warnanya bisa diganti. Isinya harus buatan sendiri atau berlisensi bebas, tidak boleh menyalin dari layanan lain.
9. **Simpan otomatis:** draft disimpan otomatis 2 detik setelah berhenti mengedit, lewat endpoint draft versi yang ada. Top bar menampilkan "Tersimpan otomatis" / "Menyimpan…" / "Gagal menyimpan, coba lagi". Penanganan 409 tetap sama.
10. **Kunci tampilan:** satu tombol yang mengunci semua elemen terhadap geser dan resize. Isi dan gaya tetap bisa diubah.

### Fase D: Interaksi & animasi
1. `interaction` per elemen (7.4):
   - **Aksi:**
     - `openInvitation`
     - `jumpToBlock` (`blockId`)
     - `openLink` (`url`, wajib https)
     - `whatsapp` (`phone`, `message`)
     - `maps` (`query` atau koordinat)
     - `copyText` (`text`, dengan notifikasi "Tersalin")
     - `zoomPhoto`
     - `toggleElements` (`targetIds`: tampilkan/sembunyikan)
     - `openPopup` (`popupBlockId`)
     - `music` (`play` / `pause` / `toggle`)
     - `addToCalendar` (dari data acara)
   - **`press`** (gaya saat ditekan): `none`, `shrink`, `brighten`, `shadow`, ditambah satu efek sekali jalan: `shake`, `pulse`, `spin`, `bounce`.
2. **Popup:** jenis bagian baru `popup`. Tidak tampil dalam alur halaman, dibuka sebagai lembar di atas undangan, dan bisa dirancang bebas seperti bagian lain.
3. **Elemen awal tersembunyi:** field `startHidden`, untuk dipakai bersama `toggleElements`.
4. **Menu navigasi:** elemen `navMenu` yang berisi tautan ke bagian-bagian terpilih. Gaya diatur sendiri. Item yang sesuai bagian yang sedang dilihat menyala.
5. **Musik:** slot `music` yang sudah ada. Ada elemen ikon musik bawaan (`musicToggle`) yang statusnya berubah saat diputar atau dijeda. Musik mulai setelah "Buka Undangan".
6. **Animasi saat muncul:** pemicu `scroll` dari Fase A dilengkapi pilihan durasi dan jarak gerak.
7. **Di studio, klik tetap untuk memilih elemen.** Interaksi dicoba lewat tombol **Coba** (mode uji sementara) atau pratinjau.
8. Elemen data (RSVP, hadiah, ucapan) mempertahankan aksi bawaannya. Interaksi tambahan tidak bisa mematikannya.

### Fase E: Data, teks & sampul
1. **Panel Data** (rel kiri studio), dengan prinsip "isi sekali, tampil di semua bagian". Ada bilah progres dan petunjuk "Berikutnya: … [Atur]".
   - **Mempelai:** nama lengkap, nama panggilan, orang tua, foto profil.
   - **Acara:** daftar acara (misalnya Akad, Resepsi) dengan tanggal, jam, lokasi, alamat, dan peta, ditambah susunan acara.
   - **Cerita:** daftar momen (judul, tanggal, teks, foto).
   - **Tampilan:** warna utama/sekunder/teks, serta font judul/isi.
   - **Pesan popup:** sapaan saat undangan dibuka.
   - **Isian cepat:** semua foto, galeri, dan teks di desain dalam satu daftar, untuk diganti tanpa mencari di HP.

   Di Kelompok 1, data ini adalah **data contoh** template. Di Fase F, data ini menjadi data acara yang sungguhan. `bindingKey` diperluas sesuai field baru (orang tua, panggilan, acara ke-n, cerita). Kartu cerita dan susunan acara tampil sebagai widget.
2. **Widget data bisa diatur:**
   - Berlaku untuk RSVP, QR tamu, hitung mundur, peta, hadiah, ucapan, Detail Acara.
   - Yang bisa diatur: warna latar kartu, warna teks, font, sudut, border, bayangan, jarak, serta teks judul atau menyembunyikannya.
   - Isi dan fungsinya tetap dikelola sistem.
3. **Detail Acara boleh dihapus**, dengan dialog peringatan bahwa informasi acara tidak akan tampil.
4. **Teks lengkap:**
   - Pengaturan baru: jarak antarbaris, jarak antarhuruf, huruf kapital/kecil, warna garis tepi, dan efek teks (sudah ada di data, dijalankan sejak Fase A).
   - **Upload font:** slot aset `font` (WOFF2/TTF), maksimal 4 per template, 1 MB per file **(Keputusan Claude)**. Font dimuat di studio dan di undangan publik.
5. **Sampul bebas:** sampul adalah bagian biasa yang dirancang bebas. Tombol buka undangan adalah elemen biasa dengan aksi `openInvitation`, sehingga bisa ditaruh di mana saja dan ada lebih dari satu. Nama tamu tetap tersedia sebagai teks terikat `guestName`.

## 9. Fokus tinjauan (kasus yang paling mungkin merusak)

1. **Template revisi 1 yang dibuka lalu disimpan tanpa perubahan** harus tampil identik di undangan publik setelah disimpan (perbandingan tangkapan layar sebelum/sesudah).
2. **Foto dengan rasio ekstrem** (panorama 4:1, potret 1:3, PNG transparan, foto kecil 200 px) pada setiap bentuk dan pilihan isi/utuh: tidak terdistorsi, tidak buram berlebihan, transparansi tetap.
3. **Resize saat elemen diputar** (45°, 90°) dan dibalik: arah pegangan, sisi yang diam, dan magnet tetap benar.
4. **Galeri dengan 0, 1, 2, 5, dan 60 foto** di setiap tata letak: tidak ada ruang kosong aneh, slide tidak macet, dan foto dimuat bertahap.
5. **Ukuran konfigurasi** dengan 16 bagian penuh, interaksi, dan teks panjang tetap di bawah batas. Kalau melewati batas, pesan jelas sebelum menyimpan, bukan gagal diam-diam.

## 10. Yang diserahkan ke pembangun
- Nama komponen dan file, pembagian tugas per fase, dan bentuk detail validasi DTO.
- Nilai visual detail (durasi animasi, ukuran pegangan, warna garis bantu) mengikuti gaya studio yang ada.
- Urutan pengerjaan di dalam fase, selama setiap tugas bisa diuji sendiri.

## 11. Keputusan tambahan setelah pemeriksaan pembangun (Keputusan Claude)
1. **Urutan rilis:** lima fase dikerjakan berurutan A → B → C → D → E. Setiap fase dirilis, dicoba di layar, dan disetujui pengguna sebelum fase berikutnya dimulai. Setiap fase punya rencana kerja sendiri.
2. **Cakupan `renderRevision`:**
   - Nilainya per konfigurasi, jadi per versi template.
   - Revisi 1 menahan **semua perilaku yang akan berubah tampilannya**: foto (A1, A2), aturan resize, serta animasi dan efek teks (A5). Konfigurasi revisi 1 yang menyimpan animasi tetap tampil tanpa animasi, seperti sekarang.
   - Jenis elemen dan field baru di Fase B–E hanya mungkin ada di konfigurasi revisi 2, karena studio selalu menyimpan revisi 2. Renderer tidak perlu jalur ganda untuk fitur baru.
   - Versi PUBLISHED revisi 1 yang dibuka, disalin ke draft, lalu ditayangkan tanpa perubahan akan menjadi revisi 2 hasil konversi yang tampil identik (Fokus tinjauan 1).
3. **Penyimpanan data panel Data:**
   - Di Kelompok 1 disimpan sebagai field baru `sampleData` di konfigurasi template (ikut versi, dihitung dalam batas 256 KB, divalidasi di ketiga skema dan di `preview-protocol.ts`).
   - Daftar Acara dan Cerita adalah field baru di samping field acara tunggal yang ada, bukan pengganti.
   - Renderer memakai data acara sungguhan bila ada, dan jatuh ke `sampleData` hanya di pratinjau template.
   - Pemindahan data ke acara dikerjakan di Fase F.
4. **Elemen Ikut alur:** model Tahap 1 tidak berubah. Magnet, ratakan, batas 24 px, dan pilih-banyak berbasis posisi hanya berlaku untuk elemen Bebas. Elemen Ikut alur diurutkan lewat panel lapisan. Widget data tetap memakai mode bawaannya dari Tahap 1.
5. **Aturan validator:**
   - Sampul tetap wajib menjadi bagian pertama dan hanya satu.
   - Tombol buka undangan tidak wajib. Panel Persiapan memberi peringatan bila tidak ada.
   - Kewajiban bagian/widget Detail Acara dihapus dari validator.
6. **Media:**
   - **Foto:** batas foto sumber 25 MB (sudah berlaku sejak Tahap 1). Hasil kompresi tetap maksimal 5 MB WebP. Tetap 24 foto per template.
   - **Video:** tanpa transcoding di server. Batas 30 MB per file dan 3 file. Gambar sampul diambil dari frame pertama di browser saat unggah.
   - **Total:** semua aset satu template maksimal 150 MB, dicek di server.
   - **Font:** sesuai bagian 8 Fase E.
7. **Enam template kode tidak tersentuh.** Semua fitur baru hanya ada di jalur renderer blok. Renderer keenam template itu tidak diubah.
8. **Interaksi di pratinjau dan mode Coba memakai `sampleData`.**
   - Link luar, WhatsApp, dan Maps dibuka di tab baru.
   - Salin, kalender, popup, dan musik berjalan normal.
   - Di studio di luar mode Coba, interaksi tidak dijalankan.
9. **Target browser:**
   - Undangan publik: Chrome Android dan Safari iOS 16 ke atas (dua versi terakhir), serta Chrome/Edge/Firefox/Safari desktop.
   - Studio: browser desktop.
   - Musik dan video bersuara baru diputar setelah ada sentuhan pengguna ("Buka Undangan").
10. **Pustaka hiasan:** Claude membuat set awal sekitar 30 SVG sederhana orisinal (bunga, daun, garis, bingkai, ikon). Pengguna boleh menambah atau mengganti dengan aset desainer kapan saja lewat folder yang sama.
11. **Alat browser** dipakai selama pengerjaan untuk verifikasi langsung di layar.

## 12. Persetujuan pengguna (disetujui 13 Desember 2026)
1. **Tes tangkapan layar otomatis:** menambah Playwright sebagai alat tes pengembangan (bukan untuk produksi), yang membandingkan tangkapan layar studio dan undangan publik di setiap perubahan. **Disetujui:** dipasang di Fase A.
2. **Konversi HEIC otomatis:** menambah pustaka konversi di browser (sekitar 1 MB, dimuat hanya saat file HEIC dipilih). **Disetujui:** konversi HEIC otomatis masuk Fase A, pesan error tetap diperbaiki.

## 13. Keputusan pengguna 14 Desember 2026: pembagian Fase B
- Isi Fase B tetap seperti bagian 8. Tidak ada yang ditarik maju dari fase lain; tombol animasi masuk tetap di Fase D.
- Fase B dikerjakan dan dirilis dalam tiga bagian, masing-masing dengan rencana kerja sendiri dan dicoba pengguna sebelum bagian berikutnya:
  - **B1, Foto:** poin 1–4 (ganti foto dari elemen, seret dari Aset, atur potongan, unggah lalu taruh).
  - **B2, Galeri + layar penuh:** poin 5–6.
  - **B3, Video:** poin 7.

## 14. Keputusan Fase B2 (14 Desember 2026)
- **Galeri ikut alur bagian** (keputusan pengguna). Galeri melebar penuh di bagian dan bagian memanjang mengikuti jumlah foto. Ini menggantikan "elemen bebas" di 7.3. Posisi Bebas tidak ditawarkan untuk galeri.
- **Foto contoh dipilih per galeri dari Aset** (`sampleImageOrders`), karena Aset juga berisi foto latar dan tekstur. Tanpa pilihan, pratinjau menampilkan kotak kosong. Undangan asli selalu memakai foto galeri acara.
- **Perbesar foto biasa (aksi `zoomPhoto`) ikut Fase D.** Di B2, layar penuh hanya untuk foto galeri. Komponen layar penuhnya dipakai ulang di Fase D.
- **Galeri lama tidak berubah sendiri.** Widget galeri tanpa `galleryLayout` tetap tampil seperti sekarang. Tata letak baru berlaku setelah penulis memilihnya, dan galeri yang baru ditambah langsung memakai `grid2` **(Keputusan Claude)**.
- **Rasio foto per tata letak (Keputusan Claude):**
  - `masonry` selalu memakai rasio asli.
  - `slideLeft4` selalu 1:2 (foto memanjang).
  - "Asli" pada `slide` / `slidePreview` berarti foto utuh di bingkai 4:5.
  - Pada kisi dan `slideDown4`, "Asli" tidak ditawarkan, supaya baris tidak berlubang.

## 15. Keputusan Fase B3, video (14 Desember 2026, Keputusan Claude)
- **Slot aset baru:**
  - `video` dengan urutan 0–2 (MP4/WebM, maksimal 30 MB per file, maksimal 3 file).
  - `videoPoster` dengan urutan yang sama dengan videonya. Isinya gambar sampul dari frame pertama, dibuat di browser saat unggah.
  - Slot `background` lama (video latar template versi lama) tidak diubah.
- **Batas di server:**
  - Total semua aset satu template maksimal 150 MB, dihitung bersama aset yang sudah tersimpan.
  - Batas unggah dan batas paket template dinaikkan supaya muat video 30 MB.
- **Range request:** endpoint file aset template mendukung permintaan sebagian (HTTP 206). Safari iOS tidak memutar MP4 tanpa ini.
- **Elemen `video`:**
  - Elemen bebas seperti foto (lebar × tinggi). Ukuran awal mengikuti rasio video, dengan lebar 240.
  - Field:
    - `videoAssetOrder`
    - `videoMode`:
      - `autoplay`: tanpa suara, berulang, inline.
      - `tap`: sampul dengan tombol putar, bersuara, dengan kontrol.
    - `videoFit` (`cover` / `contain`)
    - sudut
- **Latar video per bagian:** `background.type = 'video'` dengan `videoAssetOrder`.
  - Selalu tanpa suara, berulang, dan menutupi bagian.
  - Gambar cadangannya adalah sampul video itu. Sampul tampil saat video belum dimuat, gagal dimuat, atau perangkat meminta animasi dikurangi.
- **Pemuatan:**
  - Video belum mengambil data sebelum bagiannya mendekati layar (sekitar satu layar sebelumnya).
  - Video dijeda saat keluar dari layar.
  - Sampul selalu tampil lebih dulu.
- **Suara:** saat video mode `tap` diputar, musik latar undangan dijeda, lalu dilanjutkan saat video berhenti atau selesai.
- **Di studio:**
  - Video `autoplay` dan latar video tetap berputar tanpa suara.
  - Video `tap` hanya menampilkan sampul dan tombol putar. Mengetuknya di studio memilih elemen, tidak memutar video.
- **Tidak termasuk B3:**
  - transcoding atau kompresi video;
  - video milik klien per undangan (ikut Fase F);
  - seret video dari Aset ke HP. Video ditambahkan dari panel Tambah atau Aset.
