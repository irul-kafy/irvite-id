# Studio Fase D2: Popup dan tampil/sembunyi

Tanggal: 19 Desember 2026. Bagian dari Fase D di `2026-12-13-studio-kelompok-1-design.md` (bagian 8, Fase D butir 1 sebagian, 2, dan 3). Melanjutkan `2026-12-19-studio-fase-d1-design.md`. Menu navigasi, ikon musik, dan animasi masuk ada di D3.

## 1. Tujuan
Penulis bisa membuat lembar popup (misalnya "Amplop digital" atau "Protokol kesehatan") yang dibuka dari elemen mana pun, dan bisa menampilkan atau menyembunyikan elemen lain dengan satu klik.

## 2. Sasaran
1. Jenis bagian baru `popup`. Tidak ikut alur halaman. Dirancang bebas seperti bagian lain (elemen Bebas dan Ikut alur).
2. Aksi baru pada `interaction`:
   - `openPopup` (`popupBlockId`): membuka popup di atas undangan.
   - `toggleElements` (`targetIds`, 1 sampai 10 id elemen): bergantian tampil dan sembunyi.
3. Field elemen `startHidden` (boolean): elemen tersembunyi saat undangan dimuat, dipakai bersama `toggleElements`.
4. Studio: popup muncul di daftar bagian dengan tanda "Popup". Inspector menampilkan pilihan popup dan pemilih elemen target. Mode **Coba** menjalankan keduanya.
5. Hanya revisi 2.

## 3. Bukan sasaran
Animasi buka/tutup popup yang bisa diatur, popup bersarang (popup membuka popup), beberapa aksi per elemen, `music`, `navMenu`.

## 4. Anti-sasaran
- Undangan yang sudah tayang berubah. Template tanpa popup dan tanpa `startHidden` harus menghasilkan HTML yang sama.
- Tamu terjebak di popup: tombol tutup selalu ada, Esc dan klik latar menutup, fokus kembali ke elemen pemicu.
- Elemen penting (tombol buka undangan, RSVP) hilang tanpa jalan kembali di undangan tayang.
- Penulis kehilangan elemen di studio karena `startHidden`.
- Popup ikut terhitung sebagai bagian yang di-scroll, di menu atau di `jumpToBlock`.

## 5. Pendekatan
| | Cara | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | Popup adalah `StudioBlock` berjenis `popup`. Renderer memisahkannya dari alur dan memakai ulang `BlockView` di dalam lembar | Seluruh alat studio (kanvas, lapisan, grup, aksi) jalan tanpa kode baru | Perlu mengecualikan `popup` di semua tempat yang menghitung atau menampilkan bagian |
| B | Popup adalah elemen spesial berisi elemen anak | Sedikit tempat yang berubah | Perlu editor bersarang baru |
| C | Popup dibuat dari bagian biasa yang `hidden` | Tanpa jenis baru | Tercampur dengan sembunyi lapisan, tidak ada tata letak lembar |

## 6. Rancangan
### 6.1 Data
- `StudioBlockKind` ditambah `popup` (empat tempat: DTO, validator, model web-admin, normalizer undangan).
- Elemen: `startHidden?: boolean`. Interaksi: `popupBlockId?: string` dan `targetIds?: string[]` (maksimal 10). Semua rujukan id interaksi (`popupBlockId`, tiap `targetIds`, dan `blockId` milik `jumpToBlock`) memakai pola `^[a-zA-Z0-9_-]{1,64}$`, sama dengan batas id elemen dan bagian (64), di API, studio, dan normalizer.
- Normalizer membuang `openPopup` bila `popupBlockId` bukan id bagian berjenis `popup`, dan `toggleElements` bila `targetIds` kosong. Id target yang tidak ada dibuang saat runtime, tidak saat simpan.
- Batas: maksimal 5 bagian `popup` per template. Popup tidak boleh `hidden` atau `sticky`; tinggi 'auto' dipakai bila tidak diatur.
- Elemen `widget` dan `video` tetap tidak menerima `interaction`. `startHidden` boleh di semua jenis elemen, termasuk widget (disembunyikan sebagai satu kesatuan).
- `startHidden` bersama `hidden` (sembunyi lapisan): `hidden` menang, elemen tidak pernah dirender.

### 6.2 Renderer
- `visible` di `BlocksRenderer` memisahkan `popup` dari alur: bagian popup tidak dirender sebagai `<section>` di alur dan tidak masuk hitungan bagian untuk navigasi atau `jumpToBlock`.
- Lembar popup: lapisan tetap (`position: fixed`, `inset: 0`), latar gelap 55%, kartu di tengah lebar 100% maksimal lebar frame HP, tinggi maksimal 90vh dengan gulir dalam. `role="dialog"`, `aria-modal="true"`, label dari nama bagian. Tombol tutup (×) selalu ada di pojok kartu. Esc dan klik latar menutup. Fokus pindah ke tombol tutup saat buka dan kembali ke pemicu saat tutup. Gulir halaman dikunci selama terbuka.
- Hanya satu popup terbuka pada satu waktu. Membuka popup lain mengganti yang ada.
- `startHidden` (revisi 2): elemen mendapat atribut `hidden` dan `aria-hidden` dari HTML server. `toggleElements` membalik status lewat state React per id. Elemen yang tampil kembali memutar animasi masuknya bila `enterTrigger` bukan `off`.
- Reduced motion: lembar muncul tanpa transisi.

### 6.3 Studio
- Daftar bagian: popup diberi tanda "Popup" dan ikon tersendiri, tidak masuk pengurutan alur biasa (selalu di bawah bagian lain). Tambah bagian: pilihan "Popup" bila masih di bawah 5.
- Kanvas: popup yang dipilih tampil sebagai kartu di atas latar gelap agar penulis melihat tampilan sebenarnya.
- Inspector Interaksi: aksi "Buka popup" (pilih dari daftar popup, kosong bila belum ada: ajakan membuat popup) dan "Tampilkan/sembunyikan elemen" (pemilih beberapa elemen dari seluruh template, ditampilkan dengan nama dan nama bagian). Tab Atur elemen: kotak "Awal tersembunyi" dengan teks bantu.
- Elemen `startHidden` di studio (di luar Coba) tetap tampil, diberi lencana "Awal tersembunyi" agar tidak hilang dari kanvas. Mode Coba menaatinya.
- Persiapan: peringatan non-blokir "Popup tidak punya pembuka", "Elemen awal tersembunyi tidak punya pemicu", "Target tampil/sembunyi tidak ditemukan".
- Hapus bagian popup atau elemen target: referensi dibiarkan, peringatan Persiapan muncul (sama seperti `jumpToBlock`).

## 7. Keputusan yang diambil sendiri
1. Popup tidak bersarang: aksi `openPopup` di dalam popup menutup yang sekarang lalu membuka yang dituju (diizinkan), tetapi tidak ada tumpukan.
2. Target `toggleElements` boleh lintas bagian karena id elemen unik di seluruh template.
3. Batas 5 popup dan 10 target supaya payload dan UI pemilih tetap kecil.
4. Tanpa animasi buka/tutup yang bisa diatur; hanya memudar 180 ms dan nonaktif di reduced motion.

## 8. Uji
- Normalizer, validator API, dan model: popup valid/tidak valid, batas jumlah, referensi hilang, `startHidden` + `hidden`.
- Renderer: HTML server tanpa popup identik dengan sebelumnya; elemen `startHidden` ber-`hidden` di HTML server; toggle membalik; popup buka/tutup, Esc, klik latar, fokus kembali, kunci gulir; `jumpToBlock` mengabaikan popup.
- Studio: pemilih popup dan target, lencana, Coba, peringatan Persiapan.
- Cek di layar: alur lengkap di studio (Coba) dan undangan publik lokal.
