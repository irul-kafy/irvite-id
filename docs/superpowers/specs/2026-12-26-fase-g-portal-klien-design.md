# Fase G: akun dan portal klien (rancangan)

Tanggal: 2026-12-26. Status: disetujui 2026-12-26.

Dasar: kesepakatan 13 Desember 2026 (`2026-12-13-hasil-diskusi-studio-portal.md`), ditambah dua keputusan 26 Desember 2026: klien harus bisa **mendesain penuh di HP**, dan studio dibangun dengan **cara A** (satu studio bersama).

## 1. Tujuan

Klien membuat dan mengurus undangannya sendiri, dari HP atau laptop, tanpa bolak-balik minta diubahkan ke admin. Admin tetap mengonfirmasi pembayaran dan bisa membantu kapan saja.

Berhasil kalau seorang klien yang hanya punya HP bisa: daftar, membuat undangan, mendesain, mengisi data, menambah tamu, meminta aktivasi, lalu menyebarkan undangan, semuanya tanpa bantuan.

## 2. Keadaan sekarang

- **Akun Saya** berisi profil, draft desain template bawaan, dan daftar pesanan. Undangan belum menempel langsung ke akun; hubungannya lewat pesanan.
- **Halaman kelola** (`/kelola/...`) sudah punya daftar tamu, kirim WA satu per satu, RSVP, dan ucapan. Dibuka lewat link khusus dari admin.
- **Studio** hanya ada di aplikasi admin. Di bawah lebar 900 piksel panel pengaturannya disembunyikan, bar atas saling tumpuk, dan kanvas hampir tidak terlihat (dicek di layar 390 piksel, 26 Desember 2026).
- Kode geser, ubah ukuran, dan putar di kanvas sudah memakai pointer event, jadi punya dasar untuk sentuhan. Belum pernah dicoba di HP asli.
- Menyimpan desain acara sudah punya pengaman bentrok (`VERSION_CONFLICT`), jadi aman kalau HP dan laptop terbuka bersamaan.
- Belum ada layanan pengirim email atau SMS.
- Katalog production belum punya template studio yang tayang.

## 3. Bukan tujuan

Dikerjakan di Fase H (pembayaran dan paket):
- Midtrans, unggah bukti bayar, dan aktivasi otomatis.
- Fitur yang dikunci per paket, termasuk **CSS lanjutan** dan **pemilik memindai QR sendiri**. Di Fase G, pemindaian tetap memakai akun petugas dari admin; pemilik melihat hasilnya di portal.
- Batas foto per paket. Fase G hanya memasang batas masa coba.

Dikerjakan di Fase I: Versi undangan. Tidak dikerjakan: mengubah enam template bawaan supaya bisa diedit di studio.

## 4. Anti-tujuan (gagal walau semua tes lulus)

- Klien melihat atau mengubah undangan milik orang lain.
- Undangan yang sudah tayang berubah sendiri karena Fase G.
- Ada fitur studio yang hanya bisa dipakai di laptop tanpa pengganti di HP.
- Studio admin jadi lebih buruk setelah kodenya dipindah.
- Link kelola lama atau link undangan yang sudah disebar berhenti berfungsi.

## 5. Pendekatan yang dipertimbangkan

| Cara | Hasil |
|---|---|
| **A. Satu studio bersama yang menyesuaikan layar (dipilih pengguna)** | Fitur dan perbaikan berlaku untuk admin dan klien. Harga: kode studio dipindah dulu dan studio admin dites ulang penuh |
| B. Editor HP terpisah | Dua editor harus dirawat, hasil bisa berbeda |
| C. Klien masuk ke aplikasi admin | Memperbesar risiko di aplikasi internal, tampilan HP tetap harus dibuat |

## 6. Yang dilihat klien

### 6.1 Halaman depan dan alamat

- Belum login: tombol **Masuk / Daftar**. Sudah login: **Undangan Saya** (menggantikan "Akun Saya", juga di navigasi bawah HP). Tombol konsultasi WA tetap.
- Tanpa akun tetap boleh melihat katalog dan mencoba demo. Hasil coba tidak disimpan.
- Membuat, menyimpan, atau memesan undangan meminta login dulu, lalu kembali ke langkah yang tadi ditinggalkan.

| Alamat | Isi |
|---|---|
| `/undangan-saya` | Semua undangan milik akun, tombol **Buat undangan**, draft lama template bawaan |
| `/undangan-saya/[id]` | Dasbor |
| `/undangan-saya/[id]/tampilan` | Tampilan |
| `/undangan-saya/[id]/data` | Isi data |
| `/undangan-saya/[id]/tamu` | Tamu |
| `/undangan-saya/[id]/bantuan` | Bantuan |
| `/undangan-saya/[id]/studio` | Studio layar penuh |
| `/undangan-saya/[id]/pratinjau` | Pratinjau, hanya pemilik yang login, tidak diindeks |
| `/akun` | Profil dan kata sandi. Pesanan Saya pindah ke undangan masing-masing |

### 6.2 Buat undangan

Klien mengisi nama kedua mempelai dan tanggal acara (boleh perkiraan, bisa diubah nanti), lalu memilih **Mulai dari kosong** atau template. Undangan dibuat berstatus draft dan langsung membuka portal. Belum ada pesanan pada tahap ini.

Kalau belum ada template studio yang tayang, bagian template studio disembunyikan dan pilihan kosong tetap ada. Template bawaan tetap bisa dipilih; isinya diedit lewat Isi data, bukan studio, dan ini dijelaskan sebelum dipilih.

Formulir pesan di katalog template bawaan tetap ada. Setelah login, **Simpan** di sana membuat undangan draft di akun, dan **Pesan** membuat undangan sekaligus pesanannya. Draft lama tetap bisa dibuka dan tidak dihapus.

### 6.3 Portal

*Diperbarui 26 Desember 2026 mengikuti desain Tahap 1 (`contoh-desain-portal.html`).*

```text
HP                                Laptop
┌──────────────────────┐          ┌──────────┬───────────────┬─────────┐
│ ← Anindya & Rafi     │          │ Dasbor   │               │ pra-    │
│   • Belum aktif [Bag]│          │ Tampilan │  isi menu     │ tinjau  │
│ isi menu             │          │ Isi      │  (split utk   │ HP /    │
│                      │          │ Tamu     │  Tampilan/Isi │ laptop  │
│                      │          │ Bantuan  │  penuh utk    │         │
│       [Simpan][Prat.]│          │ (4/5)    │  Tamu)        │         │
├──────────────────────┤          │[Aktifkan]│               │         │
│ Dasbor Tamp. Isi Tamu│          └──────────┴───────────────┴─────────┘
└──────────────────────┘
```

- **Tipografi terisolasi:** `Instrument Serif` dan `DM Sans` dimuat lewat `next/font/google` hanya pada layout portal (`/undangan-saya/[id]/(portal)/layout.tsx`) di bawah kelas `.prt-root` / `.prt`, tanpa memengaruhi halaman beranda.
- **Menu utama (5 item):** Dasbor, Tampilan, Isi, Tamu (`/undangan-saya/[id]/tamu`), dan Bantuan. Di desktop terdapat cincin progres persiapan dan tombol emas **Aktifkan** (saat belum aktif). Di HP berubah menjadi navigasi bawah + tombol **Pratinjau** (layar penuh).

**Dasbor**
- Kartu utama hijau tua: foto sampul, nama mempelai, tanggal & hitung mundur, link (saat aktif), **Lihat undangan**, dan **Ganti desain**.
- Baris **Aktifkan** berwarna krem bila belum aktif (atau informasi pesanan yang menunggu).
- **Persiapan undangan**: bisa dilipat/dibuka, berisi progres data mempelai, acara, desain, tamu pertama, dan aktivasi.
- Ringkasan: akan hadir / sudah datang, ucapan, dan tamu diundang. (Kartu **Hadiah** menyusul di Tahap 5.)

**Tampilan**
- Panel terpisah (split): sub-menu **Desain**, **Nama link**, dan **Gambar WA**.
- **Desain**: pencarian + filter gaya (`Semua`, `Adat`, `Fantasi`, `Eropa`) dan 6 desain katalog. Sebelum aktif, klien bisa **mencoba desain langsung di pratinjau HP kanan tanpa menyimpan**; isian yang tidak ikut pindah ditampilkan di footer peringatan krem sebelum **Simpan** ditekan.
- **Buka studio** menyusul di Tahap 4.

**Isi**
- Panel terpisah (split): daftar bagian di kiri (`Mempelai`, `Acara`, `Cerita`, `Galeri`, `Hadiah`, `Teks`, `Musik`) dengan penanda selesai, `Belum diisi`, atau titik kuning saat ada perubahan yang belum disimpan.
- Pratinjau HP kanan berubah **langsung saat mengetik** melalui `postMessage` yang memvalidasi asal (`origin`) dan pengirim (`event.source === window.parent`), memakai aturan normalisasi yang sama dengan data tersimpan, dan tidak pernah menyimpan otomatis.
- Disimpan per kelompok; menyimpan satu kelompok tidak menimpa draf kelompok lain. Keluar dari portal saat ada draf memicu konfirmasi.

**Tamu** (`/undangan-saya/[id]/tamu`, lebar penuh tanpa pratinjau HP kanan)
- **Halaman depan (hub 6 kartu):** Daftar tamu, Kehadiran, Buku tamu, Meja (opsional), Ucapan, dan Link grup WA. (Kartu **Hadiah** dan **pilihan menu makanan** menyusul di Tahap 5; tidak ada tombol scanner di portal pada Tahap 1.)
- **Alat lainnya:** tautan ke `managePath` (`/kelola/...`) selama fitur lama seperti ulasan klien, cetak lembar QRIS, kirim WA berurutan, dan melengkapi kode undangan belum dipindah.
- **Daftar tamu:** tambah, ubah, hapus, cari, saring, impor Excel/CSV (pratinjau lalu konfirmasi; ditolak bila `readOnly`), ekspor Excel, dan kirim WA satu per satu (memakai paginasi agar ringan untuk 1.000+ tamu).
- **Kehadiran:** adaptif sebelum acara (ringkasan RSVP), hari acara (kartu langsung dengan pembaruan otomatis tiap 10 detik **hanya** saat tab terlihat), dan sesudah acara (rekap). Email petugas (`scannedBy`) dan pengaturan Google Sheet tidak pernah dikirim ke klien.
- **Buku tamu:** paket dengan petugas menampilkan `"Ditangani petugas IRVITE"`; selain itu `"Belum aktif"` dan tombol hubungi admin.
- **Meja:** opsional, memakai `tableNumber` yang sudah ada.
- **Ucapan:** baca dan hapus ucapan (disembunyikan/ditampilkan menyusul di Tahap 5).
- **Link grup WA:** link umum undangan dengan sapaan nama grup dan pilihan gaya pesan (`Formal`, `Santai`, `Islami`).
- **Fallback rilis:** jika rute API tamu baru mengembalikan `404` saat web dirilis lebih dulu dari server, halaman menampilkan tombol ke `managePath` (`/kelola/...`).

**Bantuan**: panduan singkat, FAQ, chat WA admin.

### 6.4 Aktifkan dan Bagikan

- **Aktifkan**: pilih paket dengan harga yang sudah berlaku, buat pesanan berstatus menunggu pembayaran, lalu buka WA admin dengan kode pesanan. Admin mengonfirmasi seperti sekarang; status LIVE mempublikasikan undangan.
- Undangan yang belum punya desain tayang, atau tanggal acaranya sudah lewat, tidak bisa diaktifkan. Portal menunjukkan apa yang kurang dan tombol untuk membukanya.
- Masa aktif baru dihitung saat pembayaran dikonfirmasi, dari tanggal acara dan paket. Selama draft tidak ada masa aktif, dan draft selalu bisa diedit walau perkiraan tanggalnya sudah lewat.
- Menekan Aktifkan dua kali tidak membuat dua pesanan. Pesanan yang dibatalkan boleh diajukan ulang.
- **Bagikan** terkunci sebelum aktif, dengan penjelasan. Sesudahnya: link umum, dan link personal dari daftar tamu.
- Setelah aktif, mengubah desain tetap perlu **Tayangkan**. Perubahan Isi data langsung terlihat tamu, dan tombol simpannya menyebut itu.
- Setelah aktif, tanggal acara masih bisa diubah selama tidak melewati masa aktif. Di luar itu lewat admin. Mengubah jadwal menampilkan pengingat untuk mengabari tamu.
- Setelah masa aktif habis, portal hanya bisa dibaca dan data tamu masih bisa diexport.

### 6.5 Studio di HP

Di bawah 900 piksel studio memakai susunan ini. Dari 900 piksel ke atas susunan laptop tetap, dengan aturan sentuh yang sama untuk tablet.

```text
┌──────────────────────┐
│ ←  ↶ ↷    Lihat Tayang│
│                      │
│   kanvas selebar     │
│   layar              │
│                      │
│ [Edit][Salin][Hapus][⋯]│ ← saat elemen dipilih
├──────────────────────┤
│ panel dari bawah     │ ← seperempat / setengah / penuh
├──────────────────────┤
│ Tambah Bagian Aset Gaya Data ⋯│
└──────────────────────┘
```

| Gerakan | Hasil |
|---|---|
| Ketuk | Pilih elemen |
| Geser di elemen yang **belum** dipilih | Menggulir undangan |
| Geser di elemen yang **sudah** dipilih | Memindahkan elemen |
| Tarik pegangan | Ubah ukuran atau putar |
| Cubit / dua jari | Perbesar / geser kanvas |
| Ketuk dua kali teks | Ubah teks |

- Aturan "pilih dulu baru geser" wajib. Tanpa itu, elemen menutupi layar dan undangan tidak bisa digulir.
- Area sentuh pegangan dan tombol minimal 44 piksel, walau gambarnya lebih kecil. Pada elemen kecil, pegangan digeser ke luar supaya tidak menutupi elemen.
- Tambah elemen dengan ketuk; elemen muncul di tengah bagian yang sedang terlihat.
- Urutan bagian dan lapisan diubah lewat pegangan seret dan tombol Naik / Turun, karena seret bawaan browser tidak berjalan di layar sentuh.
- Pilih banyak elemen lewat **⋯ → Pilih banyak**. Isi menu klik kanan dipindah ke **⋯**.
- Saat keyboard muncul, kolom yang diketik dan elemennya tetap terlihat.
- Tombol kembali HP menutup panel dulu, baru keluar. Keluar dengan perubahan yang belum tersimpan meminta konfirmasi.
- Perubahan disimpan otomatis, dan juga saat aplikasi pindah ke latar belakang. Kalau koneksi putus, status "Belum tersimpan" terlihat dan simpan dicoba lagi.
- Bila undangan diubah dari perangkat lain, studio meminta muat ulang dan tidak menimpa.

**Ukuran "penuh":** rencana G4 memuat daftar semua kemampuan studio laptop. Tiap baris harus punya cara di HP dan dicoba di layar 390 piksel. Pintasan keyboard tidak dihitung, karena semuanya juga punya tombol.

### 6.6 Link grup

- Klien memilih jenis **Grup** saat menambah tamu, lalu mengisi nama grup dan jumlah orang maksimal (2–200).
- Satu link untuk semua. Tiap orang mengisi namanya sendiri dan menjawab hadir atau tidak. Orang itu bisa mengubah jawabannya dari perangkat yang sama.
- Tamu lain di grup tidak melihat daftar nama. Daftar hanya untuk pemilik dan petugas.
- Yang menjawab hadir tidak bisa melebihi kuota: "Kuota grup sudah penuh."
- Kuota grup bisa dinaikkan selama kuota paket cukup. Kuota tidak bisa diturunkan di bawah jumlah yang sudah menjawab hadir atau sudah masuk, mana yang lebih besar.
- Yang menjawab hadir belum memesan tempat secara mutlak: kalau kuota sudah dipakai nama tambahan di pintu, scanner menolak dan menyarankan pemilik menaikkan kuota.
- Nama yang sama dalam satu grup diberi peringatan, tapi tetap boleh, karena bisa dua orang berbeda.
- Satu QR per grup. Saat dipindai, petugas melihat daftar nama yang menjawab hadir, mencentang yang datang, lalu menyimpan. Yang sudah masuk ditandai dan tidak bisa dicentang lagi.
- Petugas bisa menambah nama yang belum RSVP selama kuota tersisa. QR boleh dipindai berkali-kali sampai kuota habis.
- Batal check-in terakhir menghapus centang nama-nama dari pindaian itu. Nama yang ditambahkan petugas tetap ada di daftar.
- Bekerja juga saat scanner offline. Bila satu nama dicentang di dua perangkat, saat sinkron ia hanya dihitung sekali dan petugas diberi tahu.

### 6.7 Kata sandi

- **Ganti kata sandi** di `/akun`, dengan kata sandi lama.
- **Lupa kata sandi**: klien menghubungi admin lewat WA. Admin membuat link atur ulang dan mengirimnya ke nomor yang terdaftar di akun. Link berlaku 30 menit dan sekali pakai.
- Setelah kata sandi diganti, semua perangkat lain harus login ulang.
- Jawaban halaman lupa kata sandi sama untuk nomor yang terdaftar maupun tidak.

## 7. Yang dilihat admin

- Halaman baru **Akun Klien** (SUPER_ADMIN): cari, lihat undangan miliknya, buat link atur ulang kata sandi, aktifkan atau nonaktifkan akun.
- Di halaman acara: pemilik undangan, dan tombol **Hubungkan ke akun klien** untuk undangan yang dibuat admin.
- Studio, acara, tamu, dan pesanan tetap bekerja seperti sekarang. Admin dan klien mengedit data yang sama.
- Daftar draft yang tidak disentuh lebih dari 6 bulan, dengan tombol WA. **Belum ada penghapusan otomatis** (lihat 14).

## 8. Data

Semua perubahan hanya menambah. Tidak ada kolom atau tabel yang dihapus atau diganti nama.

| Bagian | Perubahan |
|---|---|
| G1 | `events.client_account_id` (boleh kosong, indeks, `SetNull`), diisi dari pesanan yang sudah menempel ke akun |
| G1 | `client_accounts.session_version` (bawaan 0) |
| G1 | Tabel `client_password_resets`: akun, hash token, kedaluwarsa, waktu dipakai, admin pembuat |
| G5 | `events.guest_message_template` (teks, boleh kosong), `wishes.hidden_at` |
| G5 | Tabel `gift_notes`: acara, nama pengirim, jenis, nominal atau barang, catatan, waktu |
| G6 | `guests.kind` (`PERSONAL` bawaan, atau `GROUP`) |
| G6 | Tabel `guest_group_members`: undangan, nama, jawaban, asal (tamu atau petugas), hash token perangkat, check-in yang mencatatnya |

- `events.client_account_id` menjadi satu-satunya sumber kepemilikan di portal. `orders.client_account_id` tetap untuk pesanan. Menghubungkan ulang acara memperbarui keduanya dalam satu transaksi.
- Grup tetap satu `Guest` dan satu `Invitation`, jadi kode QR, link, dan hitungan `scannedPax` memakai yang sudah ada. Jumlah nama yang dicentang selalu sama dengan jumlah yang ditambahkan ke `scannedPax`, dalam transaksi yang sama.
- Halaman tamu dan scanner untuk tamu personal tidak berubah.

## 9. API dan hak akses

- Rute klien ada di `/api/v1/client/events/...`, dijaga guard khusus klien. Token klien tidak berlaku di rute admin, dan sebaliknya.
- Logika tidak disalin. Service desain, tamu, media, dan import menerima **pelaku** (staf atau klien), dan setiap pencarian acara melewati satu pemeriksaan kepemilikan. Acara milik orang lain dijawab 404, sama seperti acara yang tidak ada.
- Akun yang dinonaktifkan atau `session_version` yang berbeda langsung ditolak di semua rute klien.
- Klien hanya bisa mengubah kolom yang masuk daftar izin: judul, tanggal, lokasi, isi undangan, template pesan, gambar pratinjau, dan nama link. Status, masa aktif, paket, harga, dan kunci portal tidak bisa diubah dan tidak dikirim ke klien.
- Browser klien memanggil `/api/client/...` di web undangan. Server web itu yang membaca cookie dan meneruskannya. Permintaan yang mengubah data harus berasal dari web itu sendiri.
- `/kelola/...` tetap jalan dan memakai service yang sama. Aturannya tidak berubah.
- Desain dan isi dari klien diperlakukan sebagai data yang tidak dipercaya. Server memeriksanya dengan aturan yang sama seperti untuk admin (jenis elemen, link, huruf, ukuran, berkas), dan G3b menambah tes khusus untuk isi yang berbahaya. Klien tidak bisa mengimpor paket template ZIP.
- Berkas undangan yang belum aktif hanya bisa dibuka pemilik dan admin.
- Perubahan oleh klien dicatat di riwayat aktivitas sebagai klien, bukan sebagai admin.

**Batas masa coba** (undangan milik akun yang belum aktif), diperiksa di server:

| Hal | Batas |
|---|---|
| Undangan belum aktif per akun | 5 |
| Foto per undangan | 30 |
| Video / musik per undangan | 1 / 1 |
| Kuota tamu | 50 |

Setelah aktif, kuota tamu mengikuti paket seperti sekarang. Undangan buatan admin tidak terkena batas masa coba.

## 10. Studio bersama

- Kode studio dipindah dari `apps/web-admin` ke paket baru `packages/studio`, lalu dipakai `web-admin` dan `web-invitation` lewat `transpilePackages`. Pustaka yang dibutuhkan sudah ada di repo; tidak ada pustaka baru.
- Yang pindah: kanvas, panel, inspector, alat bantu, simpan otomatis, CSS, dan tesnya. Yang tetap di admin: daftar template, import paket template, dan halaman pembungkusnya.
- Paket tidak boleh tahu aplikasi mana yang memakainya. Pembungkus memberi: alamat API, alamat pratinjau, tujuan tombol kembali, dan kemampuan yang aktif (misalnya mengelola versi template hanya untuk admin).
- **Pemindahan adalah PR sendiri tanpa perubahan perilaku.** Buktinya: semua tes lama lulus, build kedua aplikasi lulus, dan tangkapan layar studio admin sebelum dan sesudah sama.
- Kanvas pratinjau menerima pesan hanya dari dua asal yang ditulis tetap di konfigurasi: aplikasi admin dan web undangan sendiri. Perbandingan persis, tanpa wildcard, dan jawaban dikirim ke asal yang sudah cocok.
- Risiko yang dicek paling awal di G3: huruf (`next/font`) dari dalam paket bersama. Kalau tidak bisa, tiap aplikasi memuat huruf yang sama dan memberikannya ke paket.

## 11. Gambar pratinjau WA dan nama link

- Klien memilih satu foto; browser memotongnya ke 1200×630 dan mengecilkan ukurannya sebelum diunggah. Tanpa pilihan, dipakai foto sampul seperti sekarang. Portal memberi tahu bahwa WA bisa menyimpan gambar lama untuk link yang pernah dikirim.
- Nama link: huruf kecil, angka, dan tanda hubung, 3–50 karakter, tidak boleh memakai nama yang dipesan sistem, dan harus belum dipakai.
- Nama link bebas diubah sebelum aktif. Setelah aktif dikunci, karena link lama mungkin sudah disebar; perubahan lewat admin.

## 12. Bagian pekerjaan

| Bagian | Isi | Database |
|---|---|---|
| **G1** | Kepemilikan undangan, login wajib, daftar Undangan Saya, kata sandi, Akun Klien di admin. Undangan dibuat lewat katalog seperti sekarang | Ya |
| **G2** | Formulir Buat undangan, portal: Dasbor, Isi data, Tampilan (ganti desain, gambar WA, nama link), pratinjau pemilik, Aktifkan, Bantuan | Tidak |
| **G3** | (a) Pindah studio ke paket bersama. (b) Studio klien di laptop | Tidak |
| **G4** | Studio penuh di HP | Tidak |
| **G5** | Halaman Tamu lengkap | Ya |
| **G6** | Link grup, RSVP grup, scanner grup | Ya |

- Tiap bagian berguna sendiri, punya rencana kerja sendiri, dan disetujui sebelum lanjut. G3 dua PR.
- Selama portal belum lengkap, menu yang belum jadi tidak ditampilkan. Sebelum G5, menu Tamu membuka halaman kelola yang sudah ada untuk undangan itu.
- Sebelum G3b selesai, klien hanya ditawari template bawaan. Undangan dari kosong dan dari template studio menyusul, supaya tidak ada yang membuat undangan yang tidak bisa diedit.
- Antara G3b dan G4, membuka studio di HP menampilkan penjelasan dan tombol ke Isi data.

## 13. Pengujian dan rilis

- Tes API untuk tiap rute klien: pemilik berhasil, akun lain 404, tanpa login 401, token admin ditolak, akun nonaktif ditolak. Tes ini dibuat dari daftar rute, jadi rute baru yang lupa diuji langsung gagal.
- Tes jalan bersamaan untuk kuota grup, aktivasi ganda, dan nama link.
- Tes tampilan tamu yang sudah ada harus tetap sama persis.
- Setiap bagian dipakai langsung di layar 390×844 dan 1280×800 dengan bukti tangkapan layar. G4 juga dijalankan dengan sentuhan asli lewat Playwright (Chromium dan WebKit), lalu **dicoba pengguna di HP Android sebelum digabung**.
- Migrasi G1, G5, dan G6 dijalankan pengguna di TiDB **sebelum** PR digabung, dicoba dulu di cabang database. Perintah lengkap diberikan saat itu.
- Halaman tamu tidak boleh gagal bila kolom baru belum ada.
- Rute lama yang berhenti dipakai tetap menjawab selama satu rilis, karena API dan web tidak selesai dirilis bersamaan.
- Rollback kode aman tanpa membatalkan migrasi, dengan satu pengecualian: setelah ada grup, versi lama menganggapnya tamu biasa dengan jumlah orang banyak. Undangan tetap terbuka, tapi daftar namanya tidak terlihat.

## 14. Keputusan Claude (silakan dikoreksi)

1. **Grup memakai kuota paket sebanyak jumlah orang maksimalnya.** Grup 30 orang memakai 30 dari kuota. Alasannya, kalau dihitung satu, satu grup berisi 200 orang bisa melewati batas paket.
2. **Draft 6 bulan belum dihapus otomatis.** Kesepakatannya harus ada pemberitahuan dulu, sedangkan sistem belum bisa mengirim email atau WA sendiri. Admin mendapat daftarnya dulu.
3. **Lupa kata sandi lewat admin.** Tidak menambah biaya atau layanan baru. Bisa dibuat otomatis nanti bila sudah ada layanan email.
4. **Nomor HP dipastikan lewat chat WA saat aktivasi**, dengan alasan yang sama.
5. Pesanan baru dibuat saat Aktifkan, bukan saat undangan dibuat. Daftar pesanan admin jadi hanya berisi yang serius.
6. Angka batas masa coba di bagian 9.
7. CSS lanjutan dan pemilik memindai QR sendiri masuk Fase H, karena keduanya bergantung pada paket.
8. Catatan kiriman hadiah diisi pemilik, bukan tamu.
9. Nama link dikunci setelah aktif.

## 15. Yang perlu dari pengguna

- Menayangkan minimal satu template studio sebelum G3b dirilis, supaya klien tidak hanya punya pilihan kosong.
- Mencoba studio di HP Android saat G4.
- Menjalankan migrasi G1, G5, dan G6 di TiDB.

## 16. Diserahkan ke pembangun

Nama komponen, pembagian file, teks kecil, animasi panel, cara menghitung progres persiapan, dan isi panduan serta FAQ, selama memenuhi aturan di atas dan memakai gaya IRVITE yang sudah ada.
