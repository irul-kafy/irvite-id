# Desain: Pesanan Saya di halaman Akun

Tanggal: 24 Desember 2026. Status: **disetujui 24 Desember 2026**.

## Tujuan

Pelanggan yang punya akun bisa memantau pesanannya sendiri di `/akun` (kode, paket, harga, status) tanpa bertanya lewat WhatsApp. Dikerjakan sebelum Fase F.

## Bukan bagian pekerjaan ini

- Mewajibkan akun untuk membuat atau memesan undangan. Itu bagian Fase G (lihat `2026-12-13-hasil-diskusi-studio-portal.md`). Fitur di dokumen ini versi sederhana yang nanti dilebur ke portal klien Fase G.
- Mengubah, membatalkan, atau membayar pesanan dari halaman Akun.
- Menyambungkan pesanan lama atau pesanan buatan admin ke akun.
- Mengubah skema database. Kolom `orders.client_account_id` sudah ada (migrasi `20261206191000_add_client_accounts_and_drafts`), tetapi belum pernah diisi.

## Pendekatan

| Pilihan | Untung | Rugi |
|---|---|---|
| **A. Sambungkan saat memesan (dipakai)** | Aman, kecil | Pesanan lama dan pesanan tanpa login tidak tampil |
| B. Cocokkan nomor WhatsApp | Pesanan lama ikut tampil | Nomor HP tidak diverifikasi saat daftar, jadi orang bisa melihat pesanan milik orang lain. Ditolak |
| C. A ditambah penyambungan manual oleh admin | Pesanan lama bisa disusulkan | Menambah pekerjaan di admin. Bisa ditambahkan nanti di atas A |

## Cara identitas pelanggan sampai ke API

Studio tetap mengirim pesanan ke `/api-proxy/events/public/draft`. Proxy meneruskan cookie `irvite_client_token` (HttpOnly, SameSite=Lax), lalu API membaca dan memverifikasinya.

Alternatif yang ditolak: route Next.js baru yang mengubah cookie menjadi header `Authorization`. API akan melihat alamat server web, bukan alamat pelanggan, sehingga batas 15 pesanan per menit terbagi untuk semua pelanggan sekaligus (`clientAddress` di `client-throttler.guard.ts`). Foto pesanan juga harus lewat satu fungsi tambahan.

## Aturan

1. ID akun **hanya** berasal dari token pelanggan yang lolos verifikasi, tidak pernah dari isi request.
2. Token tidak ada, rusak, kedaluwarsa, atau akunnya nonaktif: pesanan **tetap berhasil**, tanpa sambungan. Memesan tidak boleh gagal gara-gara fitur ini.
3. Pelanggan hanya bisa melihat pesanan milik akunnya sendiri.

## Yang dibuat

**API**

- `POST events/public/draft`: isi `clientAccountId` pada Order sesuai aturan di atas.
- `GET client-auth/orders`: daftar pesanan akun yang sedang login, terbaru di atas. Isi tiap baris hanya `referenceCode`, `title`, `packageCode`, `priceAmount`, `status`, `createdAt`. Catatan, nomor HP, dan isi acara tidak dikirim. `title` adalah judul acara tanpa akhiran `(Draf Klien #...)`, atau `null` kalau acaranya sudah dihapus.

**Web**

- `GET /api/client-auth/orders`, mengikuti pola route `drafts` yang sudah ada.
- Bagian **Pesanan Saya** di bawah daftar draft pada `/akun`:

```text
Pesanan Saya
IRV-A1B2C3                          [Menunggu konfirmasi]
Pernikahan Dimas & Laras
Signature · Rp 699.000 · 24 Des 2026
```

- Nama paket diambil dari katalog di paket `pricing`; kode yang tidak dikenal ditampilkan apa adanya.
- Kosong: "Belum ada pesanan. Pesanan yang Anda kirim setelah masuk akun akan tampil di sini."
- Gagal memuat: "Pesanan belum bisa dimuat. Muat ulang halaman." Draft tetap tampil.

| Status di database | Yang dibaca pelanggan |
|---|---|
| `DRAFT` | Menunggu konfirmasi |
| `AWAITING_PAYMENT` | Menunggu pembayaran |
| `PAID` | Lunas |
| `IN_PROGRESS` | Sedang dikerjakan |
| `LIVE` | Undangan aktif |
| `COMPLETED` | Selesai |
| `CANCELLED` | Dibatalkan |

## Pengujian

- Tes dulu (TDD): tersambung dengan token sah; tidak tersambung tanpa token atau token rusak; daftar hanya berisi milik sendiri; field yang dikirim hanya yang disebut di atas; label status.
- Di layar lokal, 390x844 dan desktop: pesan saat login, lalu lihat muncul di `/akun`.
- Pastikan cookie benar-benar diteruskan proxy, di lokal dan sekali lagi di production setelah rilis.

## Diserahkan ke pelaksana

Penempatan kode verifikasi token di modul `events`, nama fungsi, dan gaya kartu (mengikuti kartu draft).
