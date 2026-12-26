# Portal Fase G1 (akun dan kepemilikan undangan) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Undangan menempel ke akun klien, memesan selalu lewat akun, klien punya halaman Undangan Saya dan bisa mengurus kata sandinya, dan admin punya halaman Akun Klien.

**Architecture:** `events.client_account_id` menjadi sumber kepemilikan. Rute klien di API memakai satu guard sesi yang memeriksa token, status akun, dan versi sesi ke database. Web undangan meneruskan permintaan lewat route handler yang membaca cookie; admin memakai rute SUPER_ADMIN baru.

**Tech Stack:** NestJS, Prisma 5, Jest; Next.js 16, React 19, `node:test` lewat `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-26-fase-g-portal-klien-design.md` (bagian 6.1, 6.2, 6.7, 7, 8, 9, 12 baris G1)

## Global Constraints
- Migrasi hanya menambah. `ON DELETE SET NULL` dari acara ke akun klien. Tidak ada dependensi baru.
- Acara atau akun milik orang lain dijawab 404. Tanpa login 401. Token klien tidak berlaku di rute admin, dan sebaliknya.
- Link atur ulang kata sandi: 30 menit, sekali pakai, hanya hash yang disimpan, token tidak pernah masuk log.
- Setelah kata sandi diganti, semua perangkat lain harus login ulang.
- Paling banyak 5 undangan belum aktif per akun.
- Link kelola lama dan link undangan tamu tidak berubah.
- Teks layar Indonesia. Berkas `kebab-case`. TypeScript strict. Tidak ada `console.log`. Paling banyak 3 worker. Commit lokal, tanpa push.

## Keputusan
- **Buat undangan** di G1 membuka katalog; undangan dibuat dari sana. Formulir buat undangan, dan **Simpan** yang membuat undangan draft, masuk G2 bersama Isi data. Tanpa Isi data, undangan itu tidak bisa diisi.
- **Mengubah data di demo tidak butuh login** (kesepakatan: tanpa akun boleh mencoba, tidak tersimpan). Menyimpan dan memesan butuh login. Isian yang sudah diketik tetap ada setelah login.
- **Kelola tamu** dari Undangan Saya memakai halaman kelola yang sudah ada. Alamatnya hanya dikirim ke pemiliknya, dan diganti halaman Tamu di G5.
- Daftar draft 6 bulan di admin masuk G2, karena baru di sana klien punya draft undangan.
- Panjang kata sandi baru mengikuti aturan yang ada (minimal 6).
- Batas permintaan rute klien dihitung per sesi, karena semua permintaan datang dari alamat server web.
- Akun yang hanya memakai Google tidak punya kata sandi, jadi tidak mendapat Ganti kata sandi atau link atur ulang.

## Review Focus
1. Token lama tanpa versi sesi (klien yang sedang login saat rilis): tetap masuk sampai kata sandinya diganti (Task 2).
2. Link atur ulang diklik dua kali bersamaan, kedaluwarsa, atau ada link lama yang belum dipakai: hanya satu yang berhasil (Task 2).
3. Sesi habis saat klien menekan Kirim pesanan: diminta login, isian tidak hilang, dan tidak dianggap terkirim (Task 5).
4. Dua pesanan bersamaan saat sudah ada 4 undangan belum aktif: hanya satu yang masuk (Task 2, dicek di database asli).
5. Pesanan yang acaranya sudah dihapus: tetap terlihat oleh klien (Task 3).

---

### Task 1: Database

**Files:** Modify `packages/database/prisma/schema.prisma`, `docs/DATABASE.md`; Create `packages/database/prisma/migrations/20261226000000_client_account_ownership/migration.sql`

**Interfaces (Produces):**
- `Event.clientAccountId: string | null`, relasi `Event.clientAccount`, `ClientAccount.events`
- `ClientAccount.sessionVersion: Int @default(0)`
- `ClientPasswordReset { id, clientAccountId, tokenHash @unique @db.Char(64), expiresAt, usedAt?, createdById?, createdAt }`, dihapus bersama akunnya

- [ ] Tulis skema dan SQL. Isi `events.client_account_id` dari `orders.client_account_id`; hanya baris yang masih kosong, jadi aman dijalankan ulang.
- [ ] `npx prisma migrate deploy` di database lokal, lalu `prisma migrate diff` antara database dan skema: tidak ada perbedaan. Jumlah acara yang terisi sama dengan jumlah pesanan yang punya akun dan acara.
- [ ] Sebelum migrasi lokal dijalankan, kode baru dicoba: halaman undangan tamu tetap terbuka.
- [ ] Commit.

### Task 2: API: sesi, kata sandi, dan pesan lewat akun

**Files:**
- Create: `apps/api-server/src/client-auth/client-session.guard.ts`, `client-route.decorator.ts`, `client-passwords.service.ts`, `dto/client-password.dto.ts`, `client-session.spec.ts`, `client-passwords.service.spec.ts`; `src/events/draft-limit.ts`, `draft-limit.spec.ts`
- Modify: `client-auth.service.ts`, `client-auth.controller.ts`, `client-auth.module.ts`, `common/client-throttler.guard.ts`, `events/public-events.controller.ts`, `events/events.service.ts` dan tesnya

**Interfaces (Produces):**
- `interface ClientSession { id: string; name: string }`
- `ClientAuthService.resolveSession(token?: string): Promise<ClientSession>`; 401 bila token salah, akun nonaktif, atau versi sesi berbeda. Token tanpa versi dibaca sebagai 0.
- `@ClientRoute()` (publik bagi guard staf, guard sesi klien, dan penghitung per sesi) dan `@CurrentClient()`
- `ClientPasswordsService.change(clientId, currentPassword, newPassword): Promise<{ accessToken }>`, `.createReset(clientId, actor): Promise<{ token: string; expiresAt: Date }>`, `.reset(token, newPassword): Promise<{ ok: true }>`
- `POST client-auth/password`, `POST client-auth/password-reset`
- `me` menambah `hasPassword: boolean`
- `assertDraftLimit(tx, clientAccountId)`; `MAX_INACTIVE_EVENTS = 5`; 400 dengan `code: 'DRAFT_LIMIT'`
- `createPublicDraft(dto, clientAccountId: string)` mengisi `event.clientAccountId`

- [ ] Tes gagal dulu: sesi (berlaku, tanpa versi, versi beda, nonaktif, token staf, tanpa token; dari header dan cookie); semua rute klien 401 tanpa sesi; ganti sandi (sandi lama salah 400, bukan 401; versi naik; token baru berlaku); atur ulang (berhasil, dipakai dua kali, kedaluwarsa, token acak, akun nonaktif, link lain ikut mati, hash bukan token yang disimpan); pesan tanpa login 401; pesan mengisi pemilik; batas 5 dengan pesanan batal tidak dihitung; penghitung per sesi.
- [ ] Terapkan, `npx jest client-auth events client-throttler --maxWorkers=2` lulus. Commit.

### Task 3: API: daftar undangan milik klien

**Files:** Create `apps/api-server/src/client-events/client-events.module.ts`, `.controller.ts`, `.service.ts`, `.spec.ts`; Modify `app.module.ts`

**Interfaces (Produces):** `GET /api/v1/client/events` →
`{ events: ClientEventItem[]; orphanOrders: ClientOrderItem[] }`, `ClientEventItem { id, title, slug, status, isLive, eventDate, activeUntil, templateName, managePath: string | null, order: ClientOrderItem | null }`, `ClientOrderItem { referenceCode, packageCode, priceAmount, status, createdAt }`

- [ ] Tes gagal dulu: hanya milik klien itu; judul tanpa "(Draf Klien #…)"; `isLive` salah bila kedaluwarsa; `managePath` null bila kelola dimatikan atau kunci tidak ada; pesanan tanpa acara ada di `orphanOrders`; tidak ada catatan, nomor WA, isi undangan, atau kunci mentah di jawaban.
- [ ] Terapkan, lulus. Commit.

### Task 4: API: Akun Klien dan menghubungkan acara

**Files:** Create `apps/api-server/src/client-accounts/client-accounts.module.ts`, `.controller.ts`, `.service.ts`, `dto/*.ts`, `.spec.ts`; Modify `app.module.ts`, `events/events.service.ts` (pilih `clientAccount`)

**Interfaces (Produces), semua SUPER_ADMIN, awalan `/api/v1/client-accounts`:**
- `GET ?search&status&page&limit` → `{ data: { id, name, phone, email, isActive, hasPassword, eventCount, createdAt }[], meta }`
- `GET :id` → data itu ditambah `events: { id, title, status, eventDate, referenceCode }[]`
- `PATCH :id { isActive }`
- `POST :id/password-reset` → `{ token, expiresAt }`
- `PUT events/:eventId { clientAccountId: string | null }`: acara dan pesanannya berubah dalam satu transaksi
- `GET /events/:id` menambah `clientAccount: { id, name, phone, email } | null` (khusus super admin)

- [ ] Tes gagal dulu: ADMIN dan STAFF 403; cari nama, nomor `08…`, dan email; hash sandi tidak pernah ikut; akun Google saja tidak bisa dibuatkan link (400); menghubungkan memperbarui dua tabel; akun tidak ada 404; memutus mengosongkan keduanya; tiap perubahan masuk riwayat tanpa token.
- [ ] Terapkan, lulus. Commit.

### Task 5: Web undangan

**Files:**
- Create: `src/utils/client-session.ts` (cookie dan penerusan), `src/app/api/client/[...path]/route.ts`, `src/app/api/client-auth/password/route.ts`, `password-reset/route.ts`, `src/app/undangan-saya/page.tsx`, `layout.tsx`, `src/app/atur-ulang-sandi/page.tsx`, `src/components/client-area/` (`client-area.css`, `my-invitations.ts`, `my-invitations-view.tsx`, `password-form.tsx`, `use-client-account.ts`), `src/components/account-nav-link.tsx`, dan tesnya
- Modify: `app/api/client-auth/*`, `app/akun/page.tsx`, `components/landing-navbar.tsx`, `components/client-auth-modal.tsx`, `components/template-customizer-studio.tsx`, `app/robots.ts`, `app/landing-revisions.test.ts`

**Interfaces:**
- Consumes: Task 2, Task 3.
- `/api/client/[...path]` hanya GET dan meneruskan ke `/api/v1/client/...`; potongan `..` ditolak.
- Cookie penanda `irvite_client=1` (bukan rahasia, tanpa data) hanya untuk teks tombol navigasi: **Masuk / Daftar** atau **Undangan Saya**, keduanya ke `/undangan-saya`.
- Token atur ulang dibawa di bagian `#` alamat, jadi tidak ikut ke server atau log, dan dihapus dari alamat setelah dibaca.
- `invitationStatus(item): { label: string; tone: 'live' | 'wait' | 'off' }`

- [ ] Tes gagal dulu: tiap status; tampilan memuat, belum login, gagal, kosong, dan isi; route handler tanpa cookie 401; penerusan menolak `..`; penanda dipasang saat masuk dan dihapus saat keluar; formulir sandi (berbeda, terlalu pendek, sandi lama salah); demo boleh diubah tanpa login, simpan dan pesan tidak; 401 saat mengirim membuka login; tidak ada pengulangan tanpa foto untuk 401 dan `DRAFT_LIMIT`.
- [ ] Terapkan, `npx tsx --test --test-concurrency=3 "src/**/*.test.ts"` lulus. Commit.

### Task 6: Admin

**Files:**
- Create: `src/app/client-accounts/page.tsx`, `layout.tsx`, `client-accounts-client.tsx`, `client-accounts.css`, `client-accounts.ts`, `src/app/api/client-accounts/**/route.ts`, `src/app/events/[eventId]/components/client-owner-card.tsx`, dan tesnya
- Modify: `components/admin-shell.tsx`, `proxy.ts`, `app/events/[eventId]/page.tsx`

**Interfaces:** Consumes Task 4. `buildPasswordResetUrl(origin: string, token: string): string` → `<origin>/atur-ulang-sandi#token=<token>`; `buildPasswordResetWhatsApp(phone, name, url): string`.

- [ ] Tes gagal dulu: menu hanya SUPER_ADMIN; proxy melindungi `/client-accounts`; route handler memeriksa asal; link memakai alamat web undangan; pesan WA menyebut 30 menit dan sekali pakai; token hanya di layar, tidak disimpan di browser.
- [ ] Terapkan, lulus. Commit.

### Task 7: Pengecekan akhir
- [ ] Semua tes tiga aplikasi, `tsc`, `eslint` berkas yang disentuh, tiga build.
- [ ] Database asli: 6 pesanan bersamaan dari satu akun menghasilkan tepat 5; atur ulang bersamaan menghasilkan tepat 1.
- [ ] Di layar 390×844 dan 1280×800: daftar, pesan dari demo tanpa login (login lalu lanjut tanpa mengetik ulang), Undangan Saya, kelola tamu, ganti sandi, perangkat lain keluar, atur ulang dari link admin, akun nonaktif, hubungkan acara. Tangkapan layar.
- [ ] Undangan tamu, link kelola lama, dan scanner tetap jalan.
- [ ] Tinjauan akhir seluruh diff.
