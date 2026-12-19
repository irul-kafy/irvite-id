# Hasil Diskusi: Studio, Undangan Milik Sendiri, Portal Klien

Tanggal: 2026-12-13. Status: ringkasan diskusi. Ini belum dokumen desain final, dan belum ada kode yang dikerjakan.

## 1. Prinsip
- Studio dibuat **sebebas mungkin**, seperti Canva. Semua yang terlihat di HP bisa dipilih, digeser, diubah ukurannya, diputar, ditumpuk, dihapus, dan diduplikat. Tidak ada kotak, border, latar, atau judul yang muncul sendiri.
- **Pengecualian: galeri tidak bebas.** Galeri dipilih dari tata letak jadi.
- Yang tetap otomatis hanya **isi data** (nama, tanggal, RSVP, dan sejenisnya). Tampilannya tetap bebas diatur.
- Tampilan di studio harus **sama persis** dengan yang dilihat tamu.
- **Undangan yang sudah tayang tidak pernah berubah sendiri.** Perbaikan sistem hanya berlaku untuk elemen baru atau elemen yang diedit ulang. Pemilik undangan boleh mengedit undangannya sendiri.
- **6 template kode** (Aetheria, Opaline Nocturne, Ranah Cinta, Royal Velvet, Sekar Kedaton, Swarga Dewata) **dibiarkan apa adanya** dan tidak dimasukkan ke studio.
- Studio hanya punya **satu mode**. Tidak ada mode Mudah/Lanjutan.
- Gambar referensi dari layanan lain dipakai sebagai acuan **alur dan fitur** saja. Nama, maskot, warna, dan tampilan dibuat sendiri dengan gaya IRVITE.

## 2. Alur pelanggan
```
Halaman depan IRVITE
  Belum login : tombol kanan atas "Masuk / Daftar"
  Sudah login : tetap di halaman depan, tombol kanan atas "Undangan Saya" → Portal Klien
  Konsultasi WA → tombol mengambang

Tanpa akun : lihat katalog + coba demo (tidak tersimpan, tidak bisa disebar)
Dengan akun: buat undangan (kosong / dari template studio) → edit di studio
             → isi data → tambah tamu → Aktifkan (bayar) → sebar → pantau
```
- **Masa coba tanpa batas waktu**, tetapi undangan **tidak bisa disebar sebelum bayar**. Selama masa coba, pratinjau hanya bisa dilihat pemilik saat login.
- Pengaman masa coba:
  - Batasi jumlah foto/video sebelum bayar.
  - Hapus otomatis draft yang tidak disentuh lebih dari 6 bulan, dengan pemberitahuan lebih dulu.
  - Batasi pendaftaran per waktu dan verifikasi HP/email.
- **Pembayaran:** sementara pakai transfer manual (upload bukti, admin konfirmasi). **Midtrans dipasang paling akhir**, dengan QRIS diutamakan, dan undangan aktif otomatis setelah bayar.

## 3. Portal klien (4 menu)
- **Bagian atas:** kembali, nama undangan, status, tombol Versi (premium), checklist, Bagikan.
- **Kanan:** pratinjau HP, dengan mode HP/laptop.

### Dasbor
- Kartu sambutan: nama pasangan, foto sampul, link (salin/buka), Bagikan, Ganti desain.
- Status belum aktif + tombol **Aktifkan**.
- **Persiapan undangan:** checklist dan progres.
- Ringkasan: konfirmasi hadir, doa & ucapan, buku tamu, hadiah.
- Tanpa kartu Versi undangan.

### Tampilan
- **Desain:** pilih template studio, tema yang sedang dipakai, tombol Buka builder.
- **Edit Tampilan Undangan:** masuk studio, mulai kustom atau dari template.
- **Kustom lanjutan:** CSS dengan pengaman (berlaku hanya di area undangan, tidak bisa memuat file dari luar, ada batas ukuran). Untuk paket atas.

### Tamu
- **Daftar tamu:** Tambah tamu, Import/Export Excel, kategori, Template pesan, Broadcast WA (semi-otomatis dulu: buka chat tamu satu per satu dengan pesan sudah terisi).
- **Kehadiran / RSVP.**
- **Buku tamu QR:** aktif sesuai paket. Paket menentukan apakah check-in **diatur pemilik sendiri** atau **diatur tim IRVITE**.
- **Hadiah:** rekening, amplop digital, catatan kiriman.
- **Ucapan:** baca dan sembunyikan.
- **Jenis link:**

| Jenis | Asal | Keterangan |
|---|---|---|
| Personal / pasangan | Tambah tamu / Import Excel | Satu tamu satu link, sapaan nama, jumlah orang maksimal |
| Grup / komunitas | Tambah tamu (jenis Grup) | Satu link untuk banyak orang, tiap orang mengisi namanya sendiri. **Belum ada di sistem** |
| Umum | Otomatis, ada di tombol Bagikan | Satu per undangan |

### Bantuan
- Panduan, FAQ, chat WhatsApp admin.
- Tanpa status pesanan.

## 4. Studio
- **Panel Data:** isi sekali, tampil di semua bagian.
  - Mempelai, Acara (tanggal & susunan acara), Cerita, Tampilan (warna & font), Pesan popup, Isian cepat (semua foto, galeri, dan teks).
  - Dilengkapi progres dan petunjuk "Berikutnya".
- Fitur lain:
  - Simpan otomatis.
  - Kunci tampilan.
  - Penanda "bagian berubah dari desain asli" dengan tombol Reset seperti semula.
  - Panel Bagian / Lapisan.
  - Tombol Lihat dan Bagikan.

## 5. Fitur premium
- **Hanya Versi undangan:** isi undangan berbeda untuk tiap kelompok tamu.
- **Dibatalkan:** Private (sudah tercakup oleh link personal dan umum), Meja & menu, Kamera sekali pakai.

## 6. Tahapan pengerjaan

| Fase | Isi |
|---|---|
| A. Perbaikan | Foto terkunci 150×200 berlatar, resize hanya lebar, bentuk bingkai tidak berfungsi, kolom angka terpotong, batas lebar 780, pesan HEIC. Ditambah tes tangkapan layar otomatis dan cek langsung di layar |
| B. Foto & media | Elemen foto baru, resize ala Canva, Ganti foto, seret dari Aset, **galeri tata letak pilihan** (Slide, Slide + pratinjau, Slide 4 ke bawah, Slide 4 ke samping, grid), perbesar foto, video |
| C. Kerapian | Garis bantu/magnet, pilih banyak/grup, panel lapisan, salin-tempel, peringatan keluar batas, pustaka hiasan |
| D. Interaksi & animasi | Aksi klik (buka undangan, lompat bagian, link, WA, Maps, salin, perbesar, popup, tampil/sembunyi, musik, kalender), efek tekan, menu navigasi, animasi saat muncul |
| E. Data, teks, sampul | Panel Data lengkap, widget data bisa diatur, Detail Acara boleh dihapus, teks lengkap + upload font, sampul bebas |
| F. Desain per undangan | Salinan desain per undangan, mulai kosong/dari template studio, undangan tayang tidak berubah sendiri |
| G. Akun & portal klien | Tombol halaman depan, demo tanpa akun, portal 4 menu, halaman Tamu lengkap termasuk link grup, gambar pratinjau WA, nama link sendiri |
| H. Pembayaran & paket | Aktifkan, masa coba tanpa batas tapi tidak bisa disebar, paket mengunci fitur/tema, pembayaran manual dulu, **Midtrans paling akhir** |
| I. Premium | Versi undangan |

Setiap fase:
1. Rencana kerja.
2. Pengerjaan per tugas, dengan tinjauan.
3. Semua tes dijalankan.
4. Cek langsung di layar dan tangkapan layar.
5. Persetujuan pengguna, baru lanjut ke fase berikutnya.

## 7. Keputusan link grup
- **Satu QR per grup.** Jumlah orang yang boleh masuk dibatasi seperti sistem batas tamu (max pax) yang sudah ada di dasbor admin. Setiap pindaian mengurangi kuota sampai habis.
- **Saat QR grup dipindai, scanner menampilkan daftar nama anggota grup.** Daftar ini berasal dari orang yang sudah mengisi RSVP lewat link grup. Penerima tamu tinggal mencentang siapa saja yang datang saat itu, berapa pun jumlahnya (1, 2, atau lebih). Anggota yang sudah tercatat hadir ditandai dan tidak bisa dicentang lagi.
- QR yang sama boleh dipindai **berkali-kali**, karena anggota bisa datang bersama atau sendiri-sendiri. Kuota tetap dijaga.
- (Keputusan Claude) Kalau ada anggota yang datang tetapi belum mengisi RSVP, penerima tamu bisa menambahkan namanya langsung di scanner, selama kuota masih tersisa.

## 8. Langkah berikutnya
Tulis dokumen desain Kelompok 1 (Studio, Fase A–E), lalu tinjauan oleh peninjau terpisah, lalu persetujuan, lalu rencana kerja Fase A.
