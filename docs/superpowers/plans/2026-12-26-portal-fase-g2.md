# Portal Fase G2 (portal klien) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Klien membuat undangan sendiri dari akun, mengisi data dan foto, mengganti desain, melihat pratinjau, lalu meminta aktivasi, dari HP atau laptop.

**Architecture:** Rute klien baru di bawah `/api/v1/client/events`, semuanya lewat satu pemeriksaan kepemilikan. Service foto menerima pelaku klien; pembuatan draft, tampilan publik, dan kuota tamu memakai kode yang sudah ada. Web undangan menambah halaman portal di `/undangan-saya/[id]`, memanggil `/api/client/...`.

**Tech Stack:** NestJS, Prisma 5, Jest; Next.js 16, React 19, `node:test` lewat `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-26-fase-g-portal-klien-design.md` (bagian 6.1 sampai 6.4, 9, 11, 12 baris G2, 13)

## Global Constraints
- Tidak ada perubahan database. Tidak ada pustaka baru di repo; `@vercel/blob` (sudah dipakai admin dan API) ditambahkan ke `web-invitation` untuk musik di atas 4 MB.
- Milik orang lain dijawab 404. Tanpa login atau akun nonaktif 401. Token admin tidak berlaku di rute klien.
- Klien hanya mengubah: nama (judul ikut), tanggal, lokasi, isi undangan, template, foto, gambar pratinjau, nama link. Status, masa aktif, paket, harga, dan kunci portal tidak diterima dari klien.
- Batas masa coba untuk undangan buatan klien yang belum aktif: 5 undangan per akun, 30 foto, 1 video, 1 musik, 50 tamu. Buatan admin tidak terkena.
- Nama link: huruf kecil, angka, tanda hubung, 3 sampai 50 karakter, bukan nama yang dipesan, unik; dikunci setelah aktif.
- Gambar WA 1200x630.
- Link tamu, link kelola lama, dan tampilan tamu tidak berubah.
- Teks layar Indonesia. Berkas `kebab-case`. TypeScript strict. Tidak ada `console.log`. Paling banyak 3 worker. Commit lokal, tanpa push.

## Keputusan
- **Satu tanggal, bukan dua.** Bila sudah ada acara, tanggal dan lokasi undangan mengikuti acara pertama. Kolom perkiraan tanggal hanya tampil selama belum ada acara.
- **Undangan buatan klien** dikenali dari catatan `[PENGAJUAN KLIEN` di deskripsi, yang sudah dipakai pesanan katalog. Draft tanpa pesanan memakai `[PENGAJUAN KLIEN]`. Catatan itu tidak pernah tampil ke tamu.
- **Aktif** berarti acara PUBLISHED, atau pesanannya PAID, IN_PROGRESS, LIVE, atau COMPLETED.
- **Draft baru tidak punya masa aktif** (`activeUntil` kosong), termasuk yang dari katalog. Dihitung dari paket saat pesanan PAID/LIVE seperti sekarang, dan juga saat admin mempublikasikan acara yang punya pesanan tapi masa aktifnya masih kosong.
- **Aktifkan pada pesanan yang sudah ada:** DRAFT dengan paket atau AWAITING_PAYMENT dikembalikan apa adanya, supaya harga dari admin tidak tertimpa. Paket UNSELECTED dan pesanan CANCELLED memakai pilihan baru dengan kode yang sama.
- **Ganti desain tidak menghapus foto.** Foto yang tidak dipakai desain baru tetap tersimpan, tampil di Galeri sebagai "Tidak dipakai desain ini", dan bisa dihapus. Isian yang tidak dikenal desain baru hilang, dan disebut lebih dulu.
- **Aktifkan** punya halaman sendiri (`/undangan-saya/[id]/aktifkan`) dan Buat undangan di `/undangan-saya/baru`, supaya tombol kembali HP bekerja wajar.
- **Simpan** di demo template studio (`custom-...`) tetap menyimpan draft lama, karena sebelum G3b klien hanya ditawari template bawaan.
- Ringkasan hadiah menyusul di G5 bersama catatan kiriman.
- Daftar draft lebih dari 6 bulan (dipindah dari G1) masuk halaman Akun Klien di admin.
- Diperbaiki sekalian: foto di link umum berhenti tampil 30 hari setelah acara walau masa aktif paketnya lebih panjang.

## Review Focus
1. Dua kelompok Isi data disimpan bersamaan dari dua tab: keduanya tersimpan (Task 3).
2. Aktifkan ditekan dua kali atau dari dua perangkat: satu pesanan (Task 5).
3. Undangan yang sudah aktif: nama link, template, dan tanggal melewati masa aktif ditolak dengan alasan yang jelas (Task 3).
4. Sesi habis saat menyimpan Isi data: diminta masuk, isian tidak hilang (Task 8).
5. Undangan hubungan admin tanpa isi atau tanpa template: portal tetap terbuka, dan menyebut apa yang harus diisi dulu (Task 3, 8).

---

### Task 1: API: aturan bersama

**Files:** Create `apps/api-server/src/events/event-access.ts`, `event-access.spec.ts`; Modify `events/draft-limit.ts`, `events/events.service.ts` (deskripsi publik), `orders/packages.ts` (kuota), `guests/guests.service.ts`, `guests/guests-import.service.ts`, `guests/utils/guest-quota-lock.ts`, `client-portal/client-portal.service.ts`, `media/public-media.service.ts` dan tesnya

**Interfaces (Produces):**
- `CLIENT_ACTOR = 'CLIENT'`, `type ActorRole = Role | typeof CLIENT_ACTOR`, `eventScope(eventId, actorId, role): Prisma.EventWhereInput`
- `isClientMade(description?: string | null): boolean`, `isActivated({ status, order }): boolean`, `isReadOnly({ status, eventDate, activeUntil }, now?): boolean`
- `resolveEventGuestLimit({ status, description, clientAccountId, order }): number | null`, `TRIAL_GUEST_LIMIT = 50`
- `lockGuestQuota(tx, eventId)` mengunci baris acara lalu pesanan
- `assertDraftLimit` juga menghitung draft klien tanpa pesanan

- [ ] Tes gagal dulu: cakupan tiap peran; undangan buatan klien/admin; draft klien tanpa pesanan terhitung, buatan admin dan pesanan batal tidak; kuota 50 sebelum aktif walau paketnya 300, lalu 300 sesudahnya; draft bertanggal lewat tetap bisa ditambah tamu; media publik mengikuti `activeUntil`.
- [ ] Kerjakan, jalankan `npx jest src/events src/guests src/client-portal src/media src/orders --maxWorkers=3`: lulus. Commit.

### Task 2: API: membuat draft tanpa pesanan

**Files:** Create `client-events/dto/create-client-event.dto.ts`; Modify `events/events.service.ts`, `client-events/client-events.controller.ts`, `client-events.module.ts` dan tesnya

**Interfaces (Produces):**
- `EventsService.createClientInvitation(dto: CreateClientEventDto, clientId): Promise<{ id; slug; savedPhotosCount; droppedPhotosCount }>`; `createPublicDraft` memakai pembuat draft yang sama
- `CreateClientEventDto { themeCode; partnerOneName?; partnerTwoName?; eventDate?; locationDetails?; content?; photos? }`
- `POST client/events` (15 per menit)

- [ ] Tes gagal dulu: draft terbuat dengan pemilik, tanpa pesanan, `activeUntil` kosong, judul `Pernikahan A & B`; tanpa nama 400; template GENERIC ditolak; batas 5; pesanan katalog tetap membuat pesanan dan `activeUntil` kosong; admin mempublikasikan acara berpesanan mengisi masa aktif dari paket.
- [ ] Kerjakan, tes lulus, commit.

### Task 3: API: data portal, Isi data, nama link, ganti desain

**Files:** Create di `client-events/`: `content-groups.ts`, `convert-content.ts`, `client-event-portal.service.ts`, `client-event-editor.service.ts`, `client-activity.ts`, `dto/edit-client-event.dto.ts`, tesnya; `events/replace-event-design.ts` (dipakai `EventsService.update` juga)

**Interfaces (Produces):**
- `CONTENT_GROUPS = ['mempelai','acara','cerita','galeri','hadiah','teks','musik']`, `groupOfField(key)`, `groupOfSlot(slot)`
- `GET client/events/:eventId` → `PortalEvent { id, title, partnerNames, slug, status, isLive, isActivated, readOnly, eventDate, activeUntil, locationDetails, template, designLive, order, content, groups: { key, fields, slots }[], media, unusedMedia, stats, checklist, limits, managePath, client: { name, phone } }`; `content` tanpa kunci internal
- `PATCH client/events/:eventId/content/:group` `{ values, eventDate?, locationDetails? }`
- `PATCH client/events/:eventId/slug` `{ slug }`; `GET client/events/:eventId/template-change?themeCode=` → `{ lostFields: string[], unusedPhotos: number, removesDesign: boolean }`; `PUT client/events/:eventId/template` `{ themeCode }`
- `convertContent(content, from, to): { content, lost: string[] }`; padanan: `openingText`=`intro`, `quote`=`statement`, `closing`=`closingMessage`

Isi dibaca dan ditulis dalam satu transaksi yang mengunci baris acara, dengan pembacaan `FOR UPDATE` (TiDB).

- [ ] Tes gagal dulu: kelompok lain, `integrations`, dan kunci portal tidak berubah; kunci di luar kelompok ditolak; tanggal ikut acara pertama sesuai zona waktu; judul ikut nama hanya bila judulnya otomatis; undangan aktif menolak tanggal melewati masa aktif, nama link, dan ganti template; nama link salah, dipesan, dan dipakai; template GENERIC ditolak; konversi menyebut yang hilang; balasan tidak memuat kunci portal di `content`; perubahan tercatat sebagai klien.
- [ ] Kerjakan, tes lulus, commit.

### Task 4: API: foto, musik, pratinjau

**Files:** Create `client-events/client-event-media.controller.ts` dan tesnya; Modify `media/media.service.ts`, `media.module.ts` (ekspor), `events/events.service.ts` (`resolvePublic` berbagi pembuat tampilan)

**Interfaces (Produces):**
- `MediaService` menerima `ActorRole`; untuk klien: slot `general` ditolak, `wa-preview` hanya THUMBNAIL, slot tunggal menggantikan berkas lama, batas masa coba dihitung dalam transaksi yang mengunci acara, undangan yang hanya bisa dibaca ditolak 409
- `POST|GET client/events/:eventId/media`, `POST …/upload-ticket`, `POST …/register`, `PATCH|DELETE …/:mediaId`, `GET …/:mediaId/file` (gambar dan musik, dengan Range)
- `EventsService.resolveOwnerPreview(eventId, clientId)`; `GET client/events/:eventId/preview`, `src` media `/client/events/<id>/media/<mediaId>/file`

- [ ] Tes gagal dulu: tiap aturan di atas; foto ke-31 ditolak, setelah aktif tidak; jalur admin tetap sama; pratinjau draft tampil untuk pemilik dan 404 untuk akun lain, hasilnya sama dengan tampilan publik kecuali alamat media.
- [ ] Kerjakan, tes lulus, commit.

### Task 5: API: Aktifkan, dan tes semua rute

**Files:** Create `client-events/client-event-activation.service.ts`, `dto/activate-client-event.dto.ts`, tesnya, `test/client-events.e2e-spec.ts`; Modify `client-accounts/` (draft lama)

**Interfaces (Produces):**
- `POST client/events/:eventId/activation` `{ packageCode, options?, clientWhatsapp }` → `{ referenceCode, packageCode, priceAmount, status }`; 409 `code: 'NOT_READY'` bila desain belum tayang atau tanggal lewat
- `GET client-accounts/stale-drafts` (SUPER_ADMIN): draft buatan klien yang tidak berubah 6 bulan

- [ ] Tes gagal dulu: pesanan baru, tekan dua kali, batal diajukan ulang, harga dari admin tidak tertimpa, belum siap, harga dihitung server.
- [ ] e2e dari daftar rute: pemilik berhasil, akun lain 404, tanpa login 401, token admin 401, akun nonaktif 401. Rute yang tidak punya contoh isi membuat tes gagal. Dua aktivasi, dua nama link yang sama, dan dua kelompok isi bersamaan di database asli.
- [ ] Kerjakan, tes lulus, commit.

### Task 6: Web: penerus permintaan, bingkai pratinjau, gambar WA

**Files:** Modify `apps/web-invitation/src/utils/client-session.ts`, `app/api/client/[...path]/route.ts`, `next.config.mjs`, `utils/invitation-metadata.ts`, `package.json` dan tesnya

- [ ] Tes gagal dulu: POST/PATCH/PUT/DELETE diteruskan, asal lain 403, formulir berkas diteruskan utuh, jawaban kosong 204; `/undangan-saya/<id>/pratinjau` `X-Frame-Options: SAMEORIGIN`, halaman lain tetap `DENY`; `wa-preview` mengalahkan foto sampul, tanpa itu hasilnya sama seperti sebelumnya.
- [ ] Kerjakan, tes lulus, commit.

### Task 7: Web: Buat undangan dan kerangka portal

**Files:** Create `components/portal/`: `portal-api.ts`, `portal-provider.tsx`, `portal-shell.tsx`, `preview-pane.tsx`, `dashboard-view.tsx`, `share-panel.tsx`, `help-view.tsx`, `create-invitation-form.tsx`, `portal.css`, tesnya; `app/undangan-saya/baru/page.tsx`, `app/undangan-saya/[id]/(portal)/{layout,page}.tsx`, `(portal)/bantuan/page.tsx`, `[id]/pratinjau/page.tsx`; Modify `my-invitations-view.tsx`, `template-customizer-studio.tsx`

**Interfaces (Produces):**
- `sendToPortal(path, init): Promise<{ ok: true; data } | { ok: false; signedOut: boolean; message: string; code?: string }>`
- `usePortal(): { event: PortalEvent; reload(): Promise<void>; askToSignIn(): void; previewVersion: number }`

- [ ] Tes gagal dulu: status dan daftar persiapan; Bagikan terkunci sebelum aktif; menu Tamu membuka halaman kelola, hilang bila tidak tersedia; pesan kesalahan; `Simpan` di demo mengirim ke `client/events`.
- [ ] Kerjakan, tes lulus, commit.

### Task 8: Web: Isi data, Tampilan, Aktifkan

**Files:** Create `components/portal/`: `content-form.ts`, `content-group-form.tsx`, `content-view.tsx`, `photo-slot.tsx`, `prepare-photo.ts`, `upload-portal-media.ts`, `appearance-view.tsx`, `template-picker.tsx`, `activation-view.tsx`, tesnya; `(portal)/{data,tampilan,aktifkan}/page.tsx`

**Interfaces (Produces):**
- `toFormValues(fields, content)`, `toContentValues(fields, values)`: baris kosong dibuang, teks dipangkas
- `preparePhoto(file): Promise<File>` maksimal 2000 piksel, JPEG, di bawah 4 MB

- [ ] Tes gagal dulu: bolak-balik isian tidak mengubah data; tombol simpan menyebut tamu bila aktif; pengingat setelah jadwal berubah; isian tetap ada setelah sesi habis; musik di atas 4 MB lewat tiket; nama link diperiksa sebelum dikirim.
- [ ] Kerjakan, tes lulus, commit.

### Task 9: Admin

**Files:** Modify `apps/web-admin/src/app/activity-logs/page.tsx`, halaman `client-accounts` dan rute penerusnya, tesnya

- [ ] Riwayat menampilkan "Klien: <nama>"; bagian **Draft lama** dengan tombol WA. Tes gagal dulu, kerjakan, lulus, commit.

### Task 10: Pembuktian

- [ ] Semua tes tiga aplikasi, e2e, lint berkas yang berubah, `tsc`, dan build ketiganya: lulus.
- [ ] Di layar 390x844 dan 1280x800, dengan API lokal tanpa penyimpanan Blob: buat undangan, isi semua kelompok, foto, musik, ganti desain, gambar WA, nama link, pratinjau, aktifkan, admin LIVE, link tamu terbuka, Bagikan terbuka, masa aktif habis hanya bisa dibaca. Tangkapan layar disimpan.
- [ ] Tinjau ulang seluruh perubahan sebagai peninjau, perbaiki, ulangi tes. Hapus data uji.
