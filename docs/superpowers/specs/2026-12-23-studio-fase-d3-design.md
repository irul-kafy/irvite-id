# Studio Fase D3: Menu navigasi dan musik

Tanggal: 23 Desember 2026. Bagian dari Fase D di `2026-12-13-studio-kelompok-1-design.md` (bagian 8, Fase D butir 4 dan 5). Melanjutkan D1 (`2026-12-19-studio-fase-d1-design.md`) dan D2 (`2026-12-19-studio-fase-d2-design.md`), yang menunda `music` dan `navMenu` ke sini. Animasi saat muncul (butir 6) sudah selesai di D3-motion.

## 1. Tujuan
Penulis mengatur sendiri menu antar-bagian dan kontrol musik undangan: letak, tampilan, dan perilakunya, bukan lagi tombol musik melayang bawaan yang tetap.

## 2. Sasaran
1. Elemen baru **`musicToggle`**: ikon putar/jeda yang statusnya mengikuti musik. Bisa diletakkan seperti elemen lain, atau ditempel di salah satu pojok layar (`dock`).
2. Aksi baru **`music`** pada `interaction` (`play`, `pause`, `toggle`), untuk tombol, foto, atau teks mana pun.
3. Elemen baru **`navMenu`**: bilah menu tetap di atas atau bawah layar, berisi tautan ke bagian terpilih. Item bagian yang sedang dilihat menyala.
4. Opsi template **`music.autoplayOnOpen`** (default mati): musik mulai saat tamu menekan Buka Undangan.
5. Studio: dua tile di Tambah, inspector masing-masing, opsi putar otomatis di panel Aset, mode **Coba** menjalankan semuanya, peringatan Persiapan.
6. Hanya revisi 2.

## 3. Bukan sasaran
Banyak lagu atau daftar putar, pengatur volume, menu bersarang atau menu geser (hamburger), menu per bagian, animasi buka tutup menu, visualisasi audio, musik dari tautan luar (slot `music` yang ada tetap satu-satunya sumber).

## 4. Anti-sasaran
- Undangan yang sudah tayang berubah. Template tanpa `musicToggle`, `navMenu`, aksi `music`, dan `autoplayOnOpen` harus menghasilkan HTML yang sama persis, termasuk tombol musik melayang bawaan.
- Musik berbunyi sendiri di undangan lama. Putar otomatis hanya jalan bila penulis menyalakannya.
- Dua tombol musik tampil sekaligus.
- Tamu terjebak atau tertutup: bilah menu menutupi tombol atau isi penting tanpa jalan keluar; kegagalan putar otomatis menampilkan galat.
- Halaman rusak karena item menu menunjuk bagian yang sudah dihapus.
- Popup ikut masuk menu.

## 5. Pendekatan
| | Cara | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | Dua jenis elemen baru, satu pengendali musik bersama (audio dipindah dari tombol melayang ke satu hook yang dipakai tombol bawaan, `musicToggle`, dan aksi `music`) | Satu sumber kebenaran status musik; aksi, ikon, dan tombol bawaan selalu sinkron; tombol bawaan tetap jalan | Memindahkan `MusicFab` ke hook perlu hati-hati agar perilaku video dengan suara (jeda dan lanjut) tidak berubah |
| B | `musicToggle` dan `navMenu` sebagai widget data | Pola widget sudah ada | Widget itu singleton dan data-terikat; menu dan musik bukan data acara |
| C | Hanya menambah opsi pada tombol melayang bawaan | Perubahan terkecil | Penulis tetap tidak bisa menaruh atau menata sendiri; tidak memenuhi tujuan |

## 6. Rancangan
### 6.1 Data
- `StudioElementKind` ditambah `musicToggle` dan `navMenu` (empat tempat: DTO, validator, model web-admin, normalizer undangan). Aksi `music` ditambah ke `InteractionAction` dengan `musicMode` (`play` | `pause` | `toggle`).
- `musicToggle`: `musicDock` (`inline` | `topLeft` | `topRight` | `bottomLeft` | `bottomRight`, default `inline`), `musicShape` (`circle` | `square` | `none`), `musicIconColor` dan `musicBgColor` (`#RRGGBB`, latar boleh `#RRGGBBAA`), ukuran lewat lebar elemen yang ada (24 sampai 96 px). Tidak menerima `interaction`.
- `navMenu`: `navItems` (1 sampai 8 butir: `blockId` pola `^[a-zA-Z0-9_-]{1,64}$`, `label` 1 sampai 24 karakter, `icon` opsional dari daftar tetap: `home`, `heart`, `calendar`, `pin`, `photo`, `message`, `gift`, `music`, `users`, `info`; tanpa `icon` item hanya berlabel), `navDock` (`top` | `bottom`), `navLayout` (`row` | `column`), `navTextColor`, `navActiveColor`, `navBgColor` (aturan warna sama), `navFontFamily` (hanya daftar font yang ada), `navFontSize` 10 sampai 18. Tidak menerima `interaction`.
- `navMenu` dibatasi **satu** per template; `musicToggle` boleh banyak (maksimal 3). Keduanya tidak boleh di bagian `popup`; `navMenu` tidak boleh di sampul.
- Template: `music?: { autoplayOnOpen?: boolean }`, hanya revisi 2.
- Normalizer: membuang item `navMenu` yang `blockId`-nya bukan bagian alur (hilang, `popup`, atau sampul) saat runtime, bukan saat simpan; `navMenu` tanpa item tersisa tidak dirender. Aksi `music` dengan mode tidak dikenal dibuang.
- Revisi 1 dan mode lama: jenis baru ditolak API seperti jenis lain khusus revisi 2, dan diabaikan normalizer.

### 6.2 Pengendali musik bersama
- Hook `useBackgroundMusic(src)` di web-invitation memegang elemen audio, status `playing`, dan permintaan putar/jeda (token permintaan seperti sekarang agar hasil basi diabaikan). Menyediakan `play()`, `pause()`, `toggle()`, `isPlaying()`.
- `MusicFab` bawaan, `musicToggle`, dan aksi `music` memakai satu pengendali yang sama. Perilaku jeda dan lanjut oleh video bersuara (`musicControlRef`) dan `shouldReportMusicPlayFailure` tidak berubah.
- Tombol melayang bawaan **tidak dirender** bila template punya minimal satu `musicToggle`. Template tanpa `musicToggle` tetap persis seperti sekarang.
- `autoplayOnOpen`: saat tamu menekan Buka Undangan, `play()` dipanggil dalam penanganan klik yang sama (gerakan tamu). Bila ditolak browser, status tetap jeda, tanpa toast galat. Tidak berlaku di mode edit studio; di Coba berlaku.
- Tanpa lagu (slot `music` kosong): `musicToggle` dan aksi `music` tidak berbuat apa-apa; `musicToggle` tetap tampil redup di studio dan tidak dirender di halaman tamu.

### 6.3 Menu navigasi (renderer)
- Bilah `position: fixed` di dalam bingkai ponsel, menempel `top` atau `bottom` (dengan `env(safe-area-inset-*)`), tinggi maksimal 64 px, `nav` dengan `aria-label="Menu undangan"`, tiap item tombol/tautan, item aktif memakai `aria-current="true"`. Tampil hanya setelah undangan dibuka dan tidak tampil di dalam popup terbuka.
- Item dengan `icon` menampilkan ikon SVG di atas label (label tetap ada untuk pembaca layar); tanpa `icon` hanya label.
- Item memakai jalur `jumpToBlock` yang sudah ada (menunggu sampul bila masih tertutup, memperhitungkan tinggi bilah agar judul bagian tidak tertutup).
- Item aktif: `IntersectionObserver` pada bagian alur, yang paling terlihat menyala. Tanpa dukungan observer, tidak ada yang menyala.
- Reduced motion: lompat tanpa gulir halus.

### 6.4 Studio
- Tambah > Dasar: tile "Menu" (nonaktif bila sudah ada satu) dan "Musik".
- Inspector `navMenu`: daftar item (pilih bagian dari daftar bagian alur, ubah label, pilih ikon, urutkan, hapus), dock, tata letak, warna, font, ukuran. `musicToggle`: dock, bentuk, warna ikon dan latar, ukuran. Interaksi: aksi "Putar atau jeda musik" dengan pilihan mode.
- Panel Aset, baris musik: kotak "Putar otomatis setelah Buka Undangan" dengan teks bantu "Beberapa browser bisa menolak; tamu tetap bisa memutar sendiri."
- Kanvas: `navMenu` tampil terpasang di bingkai (selalu terlihat saat dipilih), `musicToggle` dalam keadaan jeda. Mode **Coba** menjalankan lompat, penyorotan, dan musik.
- Persiapan (peringatan non-blokir): "Tombol musik tidak punya lagu", "Menu kosong", "Item menu menunjuk bagian yang tidak ada", "Aksi musik tidak punya lagu".
- Hapus bagian yang dipakai item menu: referensi dibiarkan, peringatan muncul (sama seperti `jumpToBlock`).

## 7. Keputusan yang diambil sendiri
1. Putar otomatis default mati dan hanya opsi template (disetujui pemilik produk).
2. Satu `navMenu` per template; `musicToggle` boleh banyak.
3. Menu dan tombol musik ber-`dock` memakai `position: fixed` di dalam bingkai, bukan `sticky`, karena `sticky` di studio hanya berlaku sepanjang tinggi satu bagian.
4. Tombol musik bawaan disembunyikan hanya bila ada `musicToggle`, supaya template lama tidak berubah.
5. Font menu hanya dari daftar yang ada; daftar tidak diubah.
6. Ikon per item bersifat opsional (default tanpa ikon) dari 10 ikon SVG tetap, karena menu bawah undangan Indonesia lazimnya berbentuk ikon dengan label dan label panjang tidak muat di 390 px. Pemilik produk menyetujui spec tanpa menolak usulan ini.

## 8. Pengujian
- Tes unit: hook musik (permintaan basi, ditolak browser), normalizer (item hilang, bagian popup, sampul), validator (batas, pola id, jenis di revisi 1), aksi `music`, pemilihan item aktif.
- Fixture baru: `blocks-d3-nav-music-rev2-public.html`. Semua fixture lama tidak berubah (byte-identik); tombol musik bawaan pada template lama tetap sama.
- Cek layar: studio (tile, inspector, Coba, Persiapan) dan halaman tamu 390x844 (menu atas dan bawah, item menyala saat gulir, lompat dari sampul tertutup, putar otomatis dengan lagu nyata, tombol bawaan tersembunyi bila ada `musicToggle`).

## 9. Urutan rilis
Tidak ada migrasi database. API dulu (jenis dan field baru), lalu web-invitation, lalu web-admin. Vercel men-deploy ketiganya bersamaan dari `main`; jangan menyimpan elemen baru di produksi sebelum API siap.
