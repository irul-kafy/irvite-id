# Pesanan Saya di Akun Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pelanggan yang masuk akun melihat pesanannya sendiri di `/akun`.

**Architecture:** API membaca cookie `irvite_client_token` yang diteruskan proxy `/api-proxy` dan mengisi `Order.clientAccountId`. Daftar pesanan dibaca lewat `GET client-auth/orders` dan route Next.js `/api/client-auth/orders`.

**Tech Stack:** NestJS + Jest, Next.js 16 + `tsx --test`, Prisma (tanpa migrasi).

**Spec:** `docs/superpowers/specs/2026-12-24-client-orders-on-account-design.md`

## Global Constraints

- Skema database tidak diubah.
- ID akun hanya dari token pelanggan yang terverifikasi.
- Memesan tidak boleh gagal karena token tidak ada, rusak, atau akun nonaktif.
- Baris pesanan hanya berisi `referenceCode`, `title`, `packageCode`, `priceAmount`, `status`, `createdAt`.
- Teks UI bahasa Indonesia, tanpa `console.log`, TypeScript strict.

## Review Focus

- Cookie lain ikut di header yang sama: hanya `irvite_client_token` yang dibaca.
- Token staff dipakai sebagai cookie pelanggan: tidak menyambungkan apa pun.
- Akun nonaktif dengan token yang masih berlaku: tidak menyambungkan.
- Acara sudah dihapus: pesanan tetap tampil tanpa judul.
- API daftar gagal: draft tetap tampil.

---

### Task 1: Sambungkan pesanan ke akun

**Files:**
- Modify: `apps/api-server/src/client-auth/client-auth.service.ts`
- Create: `apps/api-server/src/client-auth/client-token-cookie.ts`
- Modify: `apps/api-server/src/events/public-events.controller.ts`, `events.module.ts`, `events.service.ts`
- Test: `client-auth/client-auth.orders.spec.ts`, `events/public-events.controller.spec.ts`, `events/events.service.spec.ts`

**Interfaces (Produces):**
- `readClientTokenCookie(header: string | undefined): string | undefined`
- `ClientAuthService.findActiveClientId(token: string | undefined): Promise<string | null>`
- `EventsService.createPublicDraft(dto, clientAccountId?: string | null)`

- [ ] Tes gagal dulu: token sah mengembalikan id; tanpa token, token rusak, token bukan CLIENT, akun nonaktif mengembalikan `null`; controller meneruskan id dari cookie dan tidak dari body; service menulis `clientAccountId` ke Order.
- [ ] Implementasi.
- [ ] `npx jest src/client-auth src/events` lulus.

### Task 2: Daftar pesanan milik akun

**Files:**
- Modify: `client-auth.service.ts`, `client-auth.controller.ts`, `client-auth.routes.spec.ts`
- Test: `client-auth/client-auth.orders.spec.ts`

**Interfaces (Produces):** `ClientAuthService.listOrders(clientId: string)` mengembalikan `{ referenceCode, title, packageCode, priceAmount, status, createdAt }[]`; `GET client-auth/orders`.

- [ ] Tes gagal dulu: `where` hanya `clientAccountId`, urut terbaru, akhiran `(Draf Klien #...)` dibuang, `title` `null` tanpa acara, tidak ada field lain.
- [ ] Implementasi, lalu jest lulus.

### Task 3: Bagian Pesanan Saya

**Files:**
- Create: `apps/web-invitation/src/app/api/client-auth/orders/route.ts`
- Create: `apps/web-invitation/src/components/client-orders.ts`, `client-orders-section.tsx`
- Modify: `apps/web-invitation/src/app/akun/page.tsx`
- Test: `apps/web-invitation/src/components/client-orders.test.ts`

**Interfaces (Produces):** `orderStatusLabel(status)`, `orderDetailLine(order)`, `loadClientOrders(fetcher)`.

- [ ] Baca panduan route handler di `node_modules/next/dist/docs/`.
- [ ] Tes gagal dulu untuk tiga fungsi itu, termasuk kode paket tak dikenal dan respons gagal.
- [ ] Implementasi, lalu `npm test` di web-invitation lulus.

### Task 4: Verifikasi

- [ ] Semua tes, `tsc`, eslint pada file yang diubah, build API dan web-invitation.
- [ ] Di layar lokal 390x844 dan desktop: pesan saat login, lihat muncul di `/akun`.
