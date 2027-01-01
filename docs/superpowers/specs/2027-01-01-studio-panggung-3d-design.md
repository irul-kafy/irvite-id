# Rancangan: Panggung 3D di Studio

Status: menunggu persetujuan. Tanggal: 1 Januari 2027.

## Tujuan

Desain undangan 3D bisa dibuat dan diedit di Studio tanpa menulis kode. Waktu tamu menggulir, kamera terbang masuk ke dalam gambar: lapisan dekat lewat duluan, lapisan jauh membesar pelan, pintu bisa terbuka, lalu tamu sampai di ruang berikutnya.

Acuan rasa: contoh "istana kertas" yang dibuat 1 Januari 2027 (gapura bunga, pintu istana, ruang dalam, balkon senja). Fitur dibuat dulu, lalu dipakai untuk banyak desain.

Selesai berarti: adegan istana kertas bisa disusun ulang di Studio, disimpan, diekspor dan diimpor sebagai ZIP, lalu tampil di halaman tamu dengan gerakan yang sama.

## Yang tidak dikerjakan

- Model 3D sungguhan (file GLB, Three.js/WebGL).
- Mengubah desain lama atau tampilan undangan yang sudah terbit.
- Membuat desain katalog. Istana kertas dipakai sebagai bahan uji di komputer lokal saja.
- Migrasi database.

## Pendekatan

1. **Panggung 3D sebagai pengaturan bagian (dipilih).** Satu bagian Studio diberi setelan panggung, dan elemen di dalamnya diberi kedalaman. Teks, foto, tombol, dan animasi yang ada tetap berlaku dan tetap bisa diedit. Kerjanya lebih banyak karena menyentuh API, halaman tamu, dan Studio.
2. **Tema khusus dalam kode, seperti Royal Velvet.** Lebih cepat untuk satu desain, tetapi tidak bisa diedit di Studio atau diimpor lewat ZIP, dan tiap desain baru butuh kode baru.
3. **Three.js/WebGL.** Kamera bebas, tetapi menambah pustaka besar, berat di HP murah, dan teks di dalamnya sulit diedit.

## Cara kerja untuk tamu

- Bagian panggung menempel di layar selama tamu menggulir sejauh `screens` layar, lalu undangan lanjut ke bagian berikutnya.
- Perjalanan dihitung 0 sampai 100%. Digulir balik, kameranya ikut mundur.
- Lapisan yang sudah terlewati memudar dan tidak bisa diklik.
- Panggung bergeser halus mengikuti jari, mouse, atau kemiringan HP. Kalau HP tidak memberi izin sensor, panggung mengayun pelan.
- iPhone butuh izin sensor. Izinnya diminta saat tamu menekan tombol buka undangan, dan hanya kalau desainnya punya panggung dengan gerak miring.
- Tamu yang mematikan animasi di HP-nya mendapat adegan yang berganti dengan memudar, tanpa gerakan kamera, ayunan, atau pintu berputar.
- Tanpa JavaScript, yang tampil adalah adegan awal.

## Yang bisa diatur di Studio

**Pada bagian** (tab Gerak, sakelar "Panggung 3D"): panjang perjalanan, tinggi garis pandang, kekuatan gerak miring, dan daftar "Kamera berhenti". Saat berhenti, kamera diam supaya kartu sempat dibaca atau pintu sempat terbuka.

**Pada elemen di panggung** (tab Gerak):

- Mode: "Punya kedalaman" atau "Menempel di layar" (bawaan untuk teks dan tombol).
- "Pas di layar saat": titik perjalanan ketika elemen tampil persis seperti yang disusun.
- "Dilewati kamera saat": makin jauh angkanya, makin jauh lapisannya.
- "Muncul" dan "Hilang".
- "Terbuka seperti pintu": ke kiri, kanan, atau atas, beserta waktunya.

**Animasi masuk baru**: "Berdiri dari lipatan", kertas bangun dari sisi bawahnya. Bisa dipakai di bagian mana pun, termasuk sampul.

**Garis waktu**: penggeser 0–100% di bawah kanvas saat bagian panggung dipilih. Memilih elemen membawa garis waktu ke titik "pas di layar", jadi menggeser dan mengubah ukuran memakai cara yang sudah ada. "Coba" menjalankan perjalanan dengan gulir sungguhan.

Saat panggung pertama kali dinyalakan, kedalaman diisi otomatis dari urutan lapisan: paling belakang menjadi paling jauh.

## Data

Semua kolom opsional dan hanya berlaku pada `layoutMode: 'blocks'` dengan `renderRevision: 2`.

```ts
// StudioBlock
scene?: {
  screens: number;      // 2..12, bilangan bulat, bawaan 5
  horizonPct: number;   // 20..80, bawaan 50
  tilt: number;         // 0..100, bawaan 40; 0 = mati
  holds?: { from: number; to: number }[]; // maks 6, urut, tidak bertumpuk
};

// CanvasElement
scene?: {
  at: number;           // 0..100
  passAt?: number;      // > at, maks 1000; kosong = menempel di layar
  from?: number;        // 0..100, bawaan 0
  to?: number;          // 0..100, > from, bawaan: tidak hilang
  open?: { side: 'left' | 'right' | 'up'; from: number; to: number };
};

// enterEffect: tambah 'standUp'
```

Aturan validasi:

- `block.scene` hanya untuk bagian selain sampul dan popup, dengan `height.mode: 'screen'`, paling banyak 3 per desain.
- `element.scene` hanya untuk elemen bebas di dalam bagian yang punya `scene`. Menu dan tombol musik yang menempel di tepi layar tidak memakainya.
- Elemen yang mengalir (misalnya widget galeri) tetap tampil di panggung sebagai elemen yang menempel di layar. Panel Persiapan memberi peringatan kalau tingginya melebihi satu layar.
- Jarak kamera antara `at` dan `passAt` minimal 1, supaya skala tidak meledak.
- Data yang rusak ditolak API dengan pesan jelas. Halaman tamu menormalkannya dan tidak pernah gagal tampil.

Batas 40 elemen per bagian, 24 foto, dan 8 ornamen tidak berubah. Contoh istana memakai sekitar 30 elemen dan 25 gambar, jadi muat.

## Hitungan kamera

`cam(s)` adalah posisi kamera pada perjalanan `s`: maju rata, melambat 2% sebelum titik berhenti, diam di dalamnya, lalu mempercepat lagi. Lewat dari 100% dilanjutkan lurus.

`skala(s) = (cam(passAt) - cam(at)) / (cam(passAt) - cam(s))`, berpusat di tengah layar pada `horizonPct`.

Dua lapisan dengan `passAt` sama selalu membesar serempak. Ini yang membuat pintu kecil di gambar istana menyambung ke gambar gerbang besar. Uji hitung memakai ukuran contoh istana (gerbang pas di 46%, dilewati di 63,5%, garis pandang 61,2%): selisih terbesar 0,53 px dan skala tepat 1 selama kamera berhenti.

Lapisan memudar pada 3% terakhir sebelum dilewati.

## Bagian kode

- `apps/api-server`: DTO dan validator. `config-validator.ts` berkode latin1, jadi diedit tanpa mengubah byte lain.
- `apps/web-invitation`: `scene-math.ts` (hitungan murni), `SceneStage.tsx` (menempel, membaca gulir, sensor), `scene.css`, normalizer, dan pesan pratinjau untuk posisi garis waktu.
- `packages/studio`: model, aturan, pengisian kedalaman otomatis, kontrol inspector, garis waktu, dan pemeriksaan di panel Persiapan. Portal klien memakai Studio yang sama, jadi ikut mendapat fitur ini.
- Ekspor dan impor ZIP membawa kolom baru, dan diuji pulang-pergi.

## Kinerja

- Gerakan hanya memakai `transform` dan `opacity`, ditulis langsung tanpa render ulang React.
- Perhitungan berhenti saat panggung di luar layar atau tab tidak aktif.
- Panel Persiapan memberi peringatan kalau lapisan gambar yang tampil bersamaan lebih dari 16.

## Pengujian

- Uji unit: `cam` tidak pernah mundur, skala 1 di titik `at`, dua lapisan ber-`passAt` sama tetap serempak, titik berhenti, dan semua aturan validasi.
- HTML desain lama harus sama persis dengan hasil acuan yang sudah ada di repo.
- Uji layar di 360, 390, dan 480 px serta laptop: gulir maju dan mundur, tombol di tiap adegan, menu yang melompat ke panggung, popup, dan mode tanpa animasi.
- Uji Studio: nyalakan panggung, atur kedalaman, geser elemen, urungkan, simpan otomatis, buka lagi, ekspor, lalu impor.
- Kelancaran dan sensor miring di HP asli perlu dicek pengguna lewat tautan pratinjau.

## Urutan kerja

1. Mesin: data, validasi, dan tampilan halaman tamu.
2. Kontrol Studio dan garis waktu.
3. Susun ulang istana kertas di lokal sebagai uji akhir, lewat ZIP.

Satu branch, satu PR, di-push setelah ketiganya lolos dan pengguna setuju.

## Keputusan yang saya ambil

- Satu panggung memuat seluruh perjalanan, bukan satu panggung per ruangan, supaya perpindahan ruang menyambung.
- Kedalaman diatur dengan "dilewati kamera saat", bukan satuan piksel, karena lebih mudah dibayangkan.
- Sampul tidak bisa menjadi panggung, karena sampul sudah punya efek buka sendiri. "Berdiri dari lipatan" tetap bisa dipakai di sampul.
