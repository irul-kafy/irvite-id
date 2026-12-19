# Studio Fase D1: Aksi klik dan gaya tekan

Tanggal: 19 Desember 2026. Bagian dari Fase D di `2026-12-13-studio-kelompok-1-design.md` (bagian 8, Fase D butir 1 dan 7). Isi Fase D tidak berubah. Yang baru di sini hanya pembagiannya: D1 (dokumen ini), D2 (popup, tampil/sembunyi), D3 (menu navigasi, ikon musik, durasi dan jarak animasi).

## 1. Tujuan
Elemen apa pun yang dirancang penulis di studio bisa diberi satu aksi klik dan gaya saat ditekan. Penulis tidak lagi dibatasi tombol dengan empat pilihan tetap.

## 2. Sasaran
1. Satu objek `interaction` per elemen: `{ action, ...parameter, press, pressEffect }`. Satu aksi per elemen (pendekatan A di spesifikasi 7.4).
2. Aksi D1:
   - `openInvitation`
   - `jumpToBlock` (`blockId`)
   - `openLink` (`url`, wajib `https://`)
   - `whatsapp` (`phone`, `message`)
   - `maps` (`query`)
   - `copyText` (`text`, notifikasi "Tersalin")
   - `zoomPhoto` (hanya elemen foto)
   - `addToCalendar` (dari data acara)
3. `press`: `none`, `shrink`, `brighten`, `shadow`. `pressEffect` (sekali jalan): `none`, `shake`, `pulse`, `spin`, `bounce`.
4. Berlaku untuk semua jenis elemen kecuali widget data (RSVP, hadiah, ucapan, galeri, peta, hitung mundur, Detail Acara). Widget tetap memakai aksi bawaannya.
5. Studio: bagian "Interaksi" di inspector elemen. Tombol **Coba** di bilah atas menyalakan mode uji sementara.

## 3. Bukan sasaran (D1)
`toggleElements`, `openPopup`, `music`, menu navigasi, dan `startHidden` ada di D2/D3. Aksi ganda per elemen tidak ada. Pemicu selain klik (hover, scroll) tidak ada.

## 4. Anti-sasaran
- Undangan yang sudah tayang berubah sendiri. Tombol lama (`buttonAction`) harus berperilaku persis seperti sekarang.
- Tautan berbahaya: `javascript:`, `data:`, atau `http://` lolos dan tersimpan.
- Klik di studio memicu aksi sungguhan saat penulis hanya mau memilih atau menggeser elemen.
- Elemen interaktif tidak bisa dijangkau keyboard.

## 5. Pendekatan
| | Cara | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | Satu pembungkus interaksi generik di `BlocksRenderer` yang membungkus hasil `renderElement` | Satu tempat untuk semua jenis elemen, gaya tekan seragam | Elemen tombol harus dialihkan dari `buttonAction` |
| B | Tambah `onClick` di tiap jenis elemen di `generic.tsx` | Perubahan kecil per elemen | Duplikasi, mudah lupa jenis elemen baru |
| C | Daftar pemicu → aksi ala Figma | Fleksibel | Sudah ditolak di spesifikasi 7.4 |

## 6. Rancangan
### 6.1 Data
`interaction?: { action; blockId?; url?; phone?; message?; query?; text?; press?; pressEffect? }`.
- Batas panjang: `url` 500, `message` 500, `query` 200, `text` 500, `phone` 20 digit. `blockId` mengikuti pola id yang ada.
- Validasi ada di empat tempat, sama seperti `groupId` dan `libraryKey` di Fase C: DTO API, config-validator, model web-admin, normalizer web-invitation (dan protokol pratinjau).
- Normalizer membuang `interaction` yang tidak valid secara senyap. Aksi yang tidak dikenal berarti tanpa aksi, bukan error.
- `zoomPhoto` hanya dipertahankan pada elemen `photoFrame`. Pada jenis lain dibuang.
- Elemen dengan jenis `widget` tidak menerima `interaction`.

### 6.2 Tombol lama
`buttonAction` tetap ada dan tetap dibaca. Aturan putar: bila elemen punya `interaction`, itu yang dipakai. Bila tidak, `buttonAction` dipetakan: `open-cover` ke `openInvitation`, `scroll-rsvp` dan `scroll-map` memakai pencari bagian yang sudah ada (`button-actions.ts`). Template revisi 1 tidak pernah mendapat gaya tekan atau aksi baru. Di inspector, tombol yang dibuka dan diubah menulis `interaction` dan mengosongkan `buttonAction`.

### 6.3 Menjalankan aksi di undangan
- Pembungkus interaksi hanya dipasang pada elemen yang punya aksi atau gaya tekan. Elemen biasa tidak berubah markup-nya.
- Pembungkus: `role="button"` dan `tabIndex=0` untuk selain `<button>`, Enter/Spasi memicu, indikator fokus terlihat.
- `openLink`: `window.open(url, '_blank', 'noopener,noreferrer')`. Hanya `https:` yang dijalankan, divalidasi lagi saat runtime.
- `whatsapp`: `https://wa.me/<digit>?text=<pesan ter-encode>`. Nomor dinormalkan ke digit (awalan 0 menjadi 62).
- `maps`: `https://www.google.com/maps/search/?api=1&query=<query ter-encode>`. Query kosong berarti memakai nama dan alamat lokasi acara.
- `copyText`: `navigator.clipboard.writeText`, cadangan `execCommand('copy')`, lalu toast "Tersalin". Gagal berarti toast "Tidak dapat menyalin".
- `jumpToBlock`: gulir halus ke `#blk-<id>`. Bagian yang tidak ada (terhapus atau tersembunyi) berarti tidak melakukan apa-apa.
- `addToCalendar`: bangun berkas `.ics` dari data acara (judul, tanggal, jam, tempat) lalu unduh. Data acara kosong berarti toast "Tanggal acara belum diisi".
- `zoomPhoto`: memakai `GalleryLightbox` dengan satu foto (komponen B2 dipakai ulang).
- `openInvitation`: memanggil fungsi buka sampul yang ada (`onOpenCover`).
- Gaya tekan lewat kelas CSS dan `:active`. `pressEffect` memutar animasi sekali lewat kelas sementara. `prefers-reduced-motion` mematikan efek gerak (hanya `brighten` dan `shadow` yang tetap).

### 6.4 Studio
- Di kanvas studio klik tetap hanya memilih elemen. Aksi tidak berjalan.
- Tombol **Coba** di bilah atas: mode uji sementara. Pratinjau menjalankan aksi. Keluar dari mode ini mengembalikan perilaku memilih. Tidak ada yang tersimpan. Aksi yang membuka tab baru memakai tab baru nyata.
- Inspector elemen: bagian "Interaksi" berisi pilihan aksi, kolom sesuai aksi, pilihan "Saat ditekan", dan "Efek". Pilihan `jumpToBlock` berupa daftar nama bagian. Teks bantuan berbahasa Indonesia.
- Daftar kesiapan (Persiapan) menambah peringatan: "Ada elemen yang menuju bagian yang sudah dihapus", "Ada tautan WhatsApp tanpa nomor", "Ada tautan tanpa alamat".
- Salin-tempel antar template membuang `jumpToBlock` (id bagian milik template lain), sama seperti elemen beraset.
- Duplikat bagian: `jumpToBlock` yang menuju bagian lain tetap menuju bagian asli.

## 7. Kasus yang paling mungkin merusak (fokus tinjauan)
1. `url` berupa `javascript:alert(1)`, `data:`, `http://`, atau `//evil`: ditolak di validator dan runtime.
2. Template revisi 1 dengan tombol lama dibuka dan disimpan tanpa perubahan: tampil dan berperilaku sama.
3. Elemen berputar 45°, dibalik, atau di dalam grup: area klik dan efek tekan tetap mengikuti elemen.
4. Elemen yang terkunci atau di bawah elemen lain: klik jatuh ke elemen teratas, tidak ke yang tertimpa.
5. Teks `copyText` panjang atau berisi emoji dan baris baru; `whatsapp` dengan nomor `+62 812-3456`, `0812...`, atau kosong.
6. Ukuran konfigurasi dengan 16 bagian penuh dan banyak interaksi tetap di bawah batas simpan.

## 8. Keputusan Claude (bisa diubah)
- Tidak ada aksi ganda dan tidak ada pemicu hover.
- Tombol Coba dipilih dibanding "klik dua kali untuk menjalankan" karena tidak bentrok dengan seret dan ubah ukuran.
- `phone` awalan 0 diubah ke 62 (pasar Indonesia).
- Nilai aksi yang tidak dikenal dibuang senyap, bukan ditolak, supaya konfigurasi dari versi lebih baru tidak merusak undangan.
