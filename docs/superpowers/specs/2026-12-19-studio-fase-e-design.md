# Studio Fase E: kebebasan teks, widget, Detail Acara, sampul (rancangan)

Status: DRAF, menunggu persetujuan user. Belum ada kode yang ditulis.
Dasar: prinsip "sebebas mungkin" (Canva-like), roadmap 2026-12-13 (Fase E), hasil pemetaan kode 2026-12-19.

## 1. Tujuan
Pembuat undangan menata sendiri tampilan semua elemen, termasuk widget data (RSVP, hitung mundur, peta, dll.), tanpa dibatasi tampilan bawaan tema. Data tetap otomatis; tampilannya bebas.

## 2. Bukan tujuan
- Template buatan tangan (Aetheria, Sekar Kedaton, dll.) tidak ikut; hanya template studio.
- Tidak mengubah undangan yang sudah terbit: perubahan hanya berlaku untuk elemen baru atau yang diedit ulang (keputusan 2026-12-13).
- Tidak ada font kustom unggahan.
- Fase F (mulai kosong, desain per undangan) dan seterusnya tidak termasuk.

## 3. Anti-tujuan (gagal walau tes lulus)
- Undangan lama atau revisi 1 berubah tampilannya.
- Tamu terjebak di sampul tanpa cara membuka.
- Pengguna menghapus bagian penting dan undangan tetap bisa terbit tanpa peringatan.

## 4. Empat bagian (urutan kerja)
**E1. Kontrol teks lengkap.** Menambah ke elemen teks: jarak huruf, tinggi baris, huruf besar/kecil (uppercase, lowercase, capitalize), garis bawah dan coret, bayangan kustom (warna, geser, blur), rentang ukuran lebih lebar (8–160 px), bobot huruf penuh di inspector (kini tidak ada kontrol tebal), daftar font diperluas. Menyentuh 4 tempat: DTO API, model studio, normalizer, renderer (+ inspector). Daftar font ada di dua tempat (`renderers/fonts.ts`, `admin-fonts.ts`); perubahan daftar font butuh persetujuan (AGENTS.md).

**E3. Detail Acara bisa dihapus.** Empat lapisan membatasinya: `removeBlock` (studio-blocks), tombol UI nonaktif (panel-blocks, block-inspector), `canRemoveElement` (studio-reducer), dan API `config-validator` yang mewajibkan `eventDetails` pada `config.sections` (berlaku juga di mode blocks). Perubahan: di mode blocks syarat itu dihapus; mode lama (legacy) tetap mewajibkan. Persiapan menampilkan peringatan non-blokir "Belum ada detail acara" bila tidak ada widget eventDetails.

**E4. Sampul bebas.** Sampul tetap wajib satu dan paling atas (tidak bisa dihapus), tetapi boleh kosong dan tanpa tombol buka. Bila sampul tidak punya pembuka yang terjangkau, renderer menampilkan tombol bawaan "Buka Undangan" supaya tamu tidak terjebak. Persiapan mengubah baris "Tombol Buka Undangan" dari wajib menjadi info ("memakai tombol bawaan"). Template yang sudah ada tidak berubah.

**E2. Widget bisa ditata.** Setiap widget (eventDetails, countdown, map, rsvp, guestQr, gift, wishes) mendapat satu objek `widgetStyle` opsional: warna teks, warna aksen, warna latar, warna garis, tebal garis, sudut membulat, font. Hanya dipakai bila ada; tanpa itu widget memakai tema seperti sekarang. Galeri sudah punya gaya sendiri dan tidak diubah. Renderer widget ada di `themes/generic.tsx` dan CSS tema; gaya diteruskan lewat variabel CSS per widget. Aturan satu widget per jenis (singleton) tetap.

## 5. Pendekatan yang dipertimbangkan
- **A (disarankan):** objek `widgetStyle` kecil per widget, lewat variabel CSS; satu pola untuk semua widget.
- **B:** gaya terpisah per jenis widget (field berbeda tiap widget). Lebih fleksibel, tetapi 7 kali kerja validasi dan inspector.
- **C:** hanya perluas tema global. Murah, tapi tidak memenuhi "tiap elemen bebas".
Pilihan A. Untuk E3/E4 pilihan minimal-perubahan (di atas) lebih aman daripada membuat sampul bisa dihapus.

## 6. Kompatibilitas dan keamanan
- Semua field baru opsional; tanpa field, keluaran sama dengan sekarang. Revisi 1 tidak mendapat fitur baru (hanya renderRevision 2).
- Validasi identik di API DTO, config-validator, model studio, dan normalizer: warna `#RRGGBB(AA)`, angka dalam rentang, nilai enum dari daftar tetap. Tidak ada CSS mentah dari pengguna.
- Tidak ada migrasi database.

## 7. Cara pengerjaan
Satu rencana per bagian (E1, E3, E4, E2), masing-masing satu PR ke `main`, dikerjakan dengan subagent dan review; E1 dan E2 dapat dibagi dengan Antigravity (worktree sendiri). Cek layar sebelum tiap PR.

## 8. Keputusan yang dibutuhkan dari user
1. Setuju pendekatan A untuk widget?
2. Setuju sampul tetap wajib tetapi boleh kosong (dengan tombol bawaan), bukan bisa dihapus?
3. Daftar font mau diperluas? Bila ya, font mana (butuh persetujuan karena mengubah daftar bawaan).
4. Urutan E1, E3, E4, E2 sudah sesuai?
