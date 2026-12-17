# Panduan Presentasi & Penjelasan Kode — PraditaFind

Dokumen ini disusun sebagai **guideline lengkap** untuk membantu Anda menjelaskan alur, arsitektur, keamanan, dan detail kode sumber **PraditaFind** (*Lost & Found Universitas Pradita*) ketika ditanya oleh dosen pada saat presentasi atau sidang proyek.

---

## 1. Gambaran Besar Arsitektur (Monorepo)

Proyek ini memakai struktur **npm workspaces** agar tipe data dan konstanta domain bisa dipakai bersama antara frontend dan backend:

- **`packages/shared/`** — Konstanta baku domain (`ItemCategories`, `CampusLocations`, `DropOffPoints`, `UserRoles`, `ReportTypes`, `ItemStatuses`, `InquiryKinds`, `InquiryStatuses`) pada `packages/shared/src/index.ts`, serta helper nama cookie CSRF di `packages/shared/src/cookie-config.ts`.
- **`apps/web/`** — Frontend **React + TypeScript + Vite + CSS Modules**. Berkomunikasi ke backend lewat wrapper `apiRequest` di `apps/web/src/api/client.ts`.
- **`apps/api/`** — Backend **Express.js + TypeScript + Prisma ORM + PostgreSQL (Supabase)**. Titik masuk aplikasi ada di `apps/api/src/app.ts`.
- **Database (`apps/api/prisma/schema.prisma`)** — Terdiri dari 5 model utama:
  1. `User`: akun civitas kampus (`@student.pradita.ac.id` / `@pradita.ac.id`).
  2. `Item`: laporan barang hilang/temuan/dikembalikan (`expiresAt`, `archivedAt`, `deletedAt`, `additionalInfo`).
  3. `Inquiry`: pesan pertanyaan atau pengajuan klaim antara dua pengguna terkait sebuah `Item`.
  4. `ActivityLog`: catatan riwayat aktivitas, metadata balasan pesan 2 arah (`type: "inquiry_reply"`), jejak verifikasi email, dan pemakaian token reset password.
  5. `Session`: sesi login server-side menyimpan SHA-256 `tokenHash` dan waktu kedaluwarsa.

**Cara menjelaskan singkat ke dosen:**
> *"Aplikasi ini memakai arsitektur Monorepo: frontend React/Vite memanggil REST API Express melalui `apiRequest` dengan cookie sesi aman, lalu Express memvalidasi input memakai Zod dan menyimpannya ke PostgreSQL melalui Prisma ORM, sedangkan foto barang disimpan di Supabase Storage."*

---

## 2. Alur Request & Lapisan Keamanan (`apps/api`)

Urutan middleware di `apps/api/src/app.ts` berjalan dari atas ke bawah sebelum menyentuh route handler:

1. **Header Keamanan & Cache (`app.ts` L19-27):**
   - `app.disable("x-powered-by")` menyembunyikan teknologi server.
   - `helmet` mengatur header keamanan HTTP standar.
   - Route `/api/auth` dan `/api/profile` dipaksa memakai header `Cache-Control: no-store` agar data akun sensitif tidak ter-cache browser.
2. **CORS Ketat (`apps/api/src/middleware/security.ts` L11-24):**
   - Fungsi `isAllowedOrigin` hanya mengizinkan domain frontend terdaftar (`WEB_ORIGIN`, domain Vercel PraditaFind, dan `localhost`/`127.0.0.1` saat mode non-produksi).
3. **Proteksi Origin & CSRF (`verifyRequestOrigin` di `security.ts` L26-49):**
   - Semua request pengubah data (`POST`, `PUT`, `PATCH`, `DELETE`) wajib memiliki header `Origin` yang valid.
   - Jika user sudah memiliki cookie sesi, frontend wajib mengirim header `x-csrf-token` yang dicocokkan oleh `verifyCsrfToken` (`sessions.ts` L38-50) menggunakan signature HMAC-SHA256 dan `timingSafeEqual` (tahan *timing attack*).
   - Di sisi frontend (`apps/web/src/api/client.ts` L64-67), `apiRequest` otomatis membaca cookie CSRF dan menyisipkannya ke header `x-csrf-token` setiap melakukan mutasi.
4. **Rate Limiter (`app.ts` L44-52 & `auth.routes.ts` L36-45 & `domain.routes.ts` L17-26):**
   - Global API: maks. **300 request / 15 menit**.
   - Auth (`/register`, `/login`, `/forgot-password`, dll.): maks. **10 percobaan / 15 menit**.
   - Kirim pesan/balasan (`inquiryLimiter`): maks. **10 pesan / jam**.
5. **Cleanup Otomatis (`app.ts` L76-82 & `returned-item-cleanup.ts`):**
   - Setiap request `GET /api/*` menjalankan `cleanupExpiredReturnedItems()` yang menghapus otomatis barang berstatus `returned` setelah melewati **3 hari** (`ReturnedItemRetentionDays = 3`).
   - Sementara pada route katalog/dashboard, `archiveExpiredReports()` otomatis mengarsipkan laporan `lost`/`found` yang melewati masa aktif **14 hari** (`ReportRetentionDays = 14` di `services/item-archiving.ts`).

---

## 3. Penjelasan Kodingan Per Fitur Utama

### A. Autentikasi, Sesi, & Anti Race Condition
- **File Backend:** `apps/api/src/routes/auth.routes.ts`, `apps/api/src/lib/sessions.ts`, `apps/api/src/middleware/auth.ts`
- **File Frontend:** `apps/web/src/auth/AuthProvider.tsx`, `apps/web/src/auth/session-state.ts`, `apps/web/src/pages/AuthPage.tsx`

**Cara Kerja & Yang Perlu Dijelaskan:**
- **Registrasi Khusus Kampus (`auth.routes.ts` L63-79):** Password di-hash menggunakan **`bcryptjs` cost factor `12`**. Email dicek akhiran domainnya (`@student.pradita.ac.id` -> role `"student"`, `@pradita.ac.id` -> role `"faculty_staff"`). Dosen/staf ditolak jika mengisi NIM.
- **Session Cookie Server-Side (`sessions.ts` L7-67):**
  - Token acak `32 byte` dikirim ke browser dalam cookie **`HttpOnly`** (`__Host-laf_session` di production, `laf_session` di lokal) agar **tidak bisa dibaca JavaScript / XSS** (lebih aman dari `localStorage` JWT).
  - Di database tabel `Session`, yang disimpan hanya hash **SHA-256** (`tokenHash`) dengan masa berlaku **7 hari**.
- **Anti Race-Condition di Frontend (`session-state.ts` L13-120):**
  - Kelas `SessionController` memakai penghitung generasi (`sessionEvents.advance()`). Jika user baru saja login/logout, respons lama dari `/api/auth/me` yang datang terlambat akan diabaikan dan request mutasi/auth lama dibatalkan lewat `AbortController`.
  - Khusus request katalog publik (`GET /api/dashboard/summary`, `/api/items`, `/api/health`), fungsi `isPublicCatalogRead` di `apps/web/src/api/client.ts` (L34-37) mengecualikannya agar halaman beranda dan peta zona tetap termuat saat pengunjung belum login.

---

### B. Verifikasi Email & Lupa / Reset Kata Sandi
- **File Backend:** `apps/api/src/lib/auth-tokens.ts`, `apps/api/src/lib/verification-status.ts`, `apps/api/src/lib/mailer.ts`, `apps/api/src/routes/auth.routes.ts` (L141-265)
- **File Frontend:** `apps/web/src/pages/VerifyEmailPage.tsx`, `apps/web/src/pages/PasswordRecoveryPage.tsx`, `apps/web/src/components/EmailVerificationNotice.tsx`

**Cara Kerja & Yang Perlu Dijelaskan:**
- **Token Signed HMAC-SHA256 Tanpa Tabel Tambahan (`auth-tokens.ts`):**
  - Token verifikasi email (berlaku **24 jam**) dan token reset password (berlaku **30 menit**) ditandatangani dengan `SESSION_SECRET` + domain pemisah (`laf-email-verify` vs `laf-password-reset`) sehingga token verifikasi tidak bisa disalahgunakan untuk reset password.
  - Token reset password menyertakan `pwdFp` (**password fingerprint** 16 karakter dari hash password lama) serta `jti` unik. Begitu password berhasil direset, `jti` dicatat di `ActivityLog`, semua `Session` user tersebut dihapus (memaksa login ulang di semua perangkat), dan token lama langsung hangus (tidak bisa dipakai ulang / *replay*).
- **Pengiriman Email (`mailer.ts`):** Jika `RESEND_API_KEY` terisi (produksi), email dikirim lewat Resend API. Saat mode dev lokal tanpa API key, server mengembalikan `previewUrl` (`mode: "local_preview"`) agar alur tetap bisa diuji langsung.

---

### C. Katalog Barang & Peta Zona Kampus Interaktif
- **File Frontend:** `apps/web/src/pages/HomePage.tsx`, `apps/web/src/pages/ItemsPage.tsx`, `apps/web/src/components/CampusZoneMap.tsx`, `apps/web/src/components/ItemCard.tsx`
- **File Backend:** `apps/api/src/routes/items.routes.ts` (`GET /api/items`), `apps/api/src/routes/domain.routes.ts` (`GET /api/dashboard/summary`)

**Cara Kerja & Yang Perlu Dijelaskan:**
- **Query Dinamis & Filter (`items.routes.ts` L81-140):** Backend menggabungkan kondisi `activeReportWhere` (kecuali saat user memfilter status `returned`) dengan pencarian teks (`q` di `title`, `description`, `location`, `dropOffPoint` secara *case-insensitive*), filter kategori, lokasi, rentang tanggal (`dateFrom` - `dateTo`), urutan (`newest`/`oldest`), serta pagination (`page`, `pageSize`).
- **Peta Zona Kampus (`CampusZoneMap.tsx`):**
  - Memetakan 7 zona kampus resmi (`CampusLocations` dari `packages/shared`) pada koordinat persentase responsif (`x`, `y`) dan menghitung jumlah laporan aktif per zona secara real-time dengan pencocokan kata kunci lokasi (`keywords`).
  - Mengklik zona langsung menampilkan ringkasan laporan di zona tersebut beserta tombol cepat ke katalog terfilter lokasi atau form **Lapor di Zona Ini**.

---

### D. Pelaporan Barang (Hilang vs Temuan), Upload Foto & Mode Tanpa Foto
- **File Frontend:** `apps/web/src/pages/ReportPage.tsx`, `apps/web/src/pages/demoPresets.ts`, `apps/web/src/components/CategoryPlaceholder.tsx`
- **File Backend:** `apps/api/src/routes/items.routes.ts` (L45-70, L142-357), `apps/api/src/lib/schemas.ts` (L20-52), `apps/api/src/lib/storage.ts`, `apps/api/src/lib/dto.ts`

**Cara Kerja & Yang Perlu Dijelaskan:**
- **Perbedaan Aturan `lost` vs `found`:**
  - **Kehilangan (`lost`):** Kategori, lokasi, dan tanggal kejadian wajib diisi. Foto **opsional** — jika pelapor mencentang *"Saya tidak memiliki foto barang ini"* (tidak ada file foto), frontend mewajibkan kolom **Bukti Kepemilikan / Ciri Verifikasi Pribadi** (`additionalInfo`) agar penemu nanti tetap punya parameter verifikasi. Di katalog, barang tanpa foto otomatis menampilkan ilustrasi ikon kategori (`CategoryPlaceholder`).
  - **Temuan (`found`):** Foto barang **wajib diunggah** (dicek di frontend dan backend dengan kode error `IMAGE_REQUIRED`), dan jika mengisi `meetUpTime` (waktu penyerahan), divalidasi harus berada dalam jam operasional pos kampus **`09:00 - 19:00 WIB`** (`OUTSIDE_OPERATING_HOURS`).
- **Validasi File Upload (`items.routes.ts` L27-69 & `storage.ts`):**
  - `multer` membatasi maksimal **1 file / maks. 5 MB** di memori (`memoryStorage`).
  - Backend tidak percaya ekstensi nama file saja, melainkan memeriksa **magic bytes** buffer gambar dengan **`fileTypeFromBuffer`** (`file-type`) agar hanya gambar asli **JPEG, PNG, atau WebP** yang diterima sebelum diunggah ke **Supabase Storage**.
  - Jika transaksi database gagal setelah gambar terlanjur diunggah, blok `catch` memanggil `removeImage()` agar tidak meninggalkan file yatim (*orphan file*) di storage.
- **Perlindungan Privasi (`dto.ts` L13-26):**
  - Fungsi `itemDto()` secara default **membuang `additionalInfo` dan `reporterId`** dari respons publik. Nilai `additionalInfo` hanya disertakan (`includePrivate: true`) apabila request berasal dari pemilik laporan itu sendiri (`isMine === true`).
- **Edit, Hapus & Perpanjang:**
  - Laporan milik user bisa diubah (`PUT /api/items/:id` selama belum `returned`), dihapus secara *soft delete* (`DELETE /api/items/:id` mengisi `deletedAt`), atau diperpanjang **maksimal 1 kali (14 hari tambahan)** lewat `POST /api/items/:id/renew` (dilacak lewat `ActivityLog` dan dikunci baris transaksinya memakai `FOR UPDATE` agar laporan lama tidak menumpuk di katalog).

---

### E. Matching Engine (Algoritma Pencocokan Barang Otomatis)
- **File Backend:** `apps/api/src/services/matching.ts` (`scoreMatch`), dipanggil di `apps/api/src/routes/domain.routes.ts` (`findMatches` L56-85, endpoint `GET /api/matches`)

**Cara Kerja & Yang Perlu Dijelaskan (Sering Ditanyakan Dosen):**
Algoritma `scoreMatch` membandingkan laporan milik pengguna dengan laporan aktif milik pengguna lain yang **jenis laporannya berlawanan** (`lost` vs `found`), lalu menghitung skor total maksimal **105 poin**:

1. **Kesamaan Kategori (`+40 poin`):** Jika `source.category === candidate.category`.
2. **Kesamaan Kata Kunci (`+20` atau `+40 poin`):**
   - Judul (`title`) dan deskripsi (`description`) dinormalisasi (`NFKC`, huruf kecil), dipecah per kata (`[\p{L}\p{N}]+`), lalu difilter dengan:
     - Panjang minimal **3 karakter**.
     - Membuang **stop words** umum Indonesia/Inggris, kata laporan (*hilang, ditemukan, tertinggal*), kata kampus (*kampus, gedung, pradita*), dan warna umum (*hitam, putih, merah, biru, perak*).
     - Membuang frasa nama lokasi kampus agar kata nama tempat tidak dianggap sebagai nama barang.
   - Jika terdapat **>= 3 kata kunci cocok**, mendapat `+40` poin; jika **1-2 kata cocok**, mendapat `+20` poin.
3. **Kesamaan Lokasi Kampus (`+25 poin`):** Jika `location` yang dinormalisasi sama persis.
4. **Syarat Lolos Ambang Batas (`domain.routes.ts` L74):**
   - Kandidat hanya ditampilkan sebagai rekomendasi bila **`hasIdentityEvidence === true`** (minimal ada kata kunci identitas barang yang cocok pada salah satu `title`, jadi tidak sekadar sama kategori/lokasi) **DAN `score >= 30`**.
   - Persentase kecocokan dihitung dengan `Math.round((score / 105) * 100)`.

---

### F. Klaim Barang, Pesan Dua Arah, Ikon Melayang & Pengembalian
- **File Frontend:** `apps/web/src/pages/ItemDetailPage.tsx`, `apps/web/src/pages/DashboardPage.tsx`, `apps/web/src/components/FloatingInbox.tsx`, `apps/web/src/components/Navbar.tsx`
- **File Backend:** `apps/api/src/routes/domain.routes.ts` (L155-368), `apps/api/src/routes/items.routes.ts` (`POST /api/items/:id/return` L440-532)

**Cara Kerja & Yang Perlu Dijelaskan:**
- **Klaim & Pertanyaan (`POST /api/items/:id/inquiries`):** User tidak boleh menghubungi laporannya sendiri, dan laporan harus masih aktif. Konten pesan tersimpan di tabel `Inquiry` tanpa membocorkan nomor HP/email pelapor secara publik.
- **Balasan Dua Arah (`POST /api/inquiries/:id/replies`):**
  - Baik pengirim maupun penerima pesan bisa saling membalas dalam thread yang sama. Balasan disimpan terstruktur di `ActivityLog` (`metadata: { type: "inquiry_reply", inquiryId, message }`) dan digabungkan kembali lewat `loadRepliesForInquiries()` saat API dibaca.
  - Saat pemilik laporan (`recipient`) membalas pesan berstatus `pending`, status pesan otomatis berubah menjadi `replied`.
- **Ikon Melayang Pesan Masuk (`FloatingInbox.tsx`):**
  - Dipasang secara global di `AppShell` (`App.tsx`) dan hanya dirender bila user sudah login.
  - Memprioritaskan pesan masuk (`recipient.id === user.id`) yang belum dibalas (`pending`), menampilkan kartu pratinjau cepat + badge hitungan, serta saat diklik **langsung membuka isi pesan lengkap** beserta form balas cepat dan tombol **Tandai Selesai** tanpa harus pindah halaman.
  - Tersinkronisasi langsung dengan `Navbar` (badge *Dashboard Saya*) dan `DashboardPage` melalui custom browser event `praditafind:inquiries-updated`.
- **Persetujuan Pengembalian Terhubung (`POST /api/items/:id/return`):**
  - Ketika pelapor menyetujui pengembalian (opsional dengan `inquiryId` pengklaim yang terverifikasi), `prisma.$transaction` secara atomik mengubah status barang menjadi `returned`, mencatat `returnedAt`, mengubah status `Inquiry` terkait menjadi `resolved`, dan menulis `ActivityLog`.

---

## 4. Cara Menjelaskan Kualitas Pengujian (`tests`)

Proyek memiliki **214 unit test** di `apps/api/scripts/test-runner.js` yang dijalankan melalui `npm test` (menggunakan `node:test` / `tsx`):

- **`auth-contract.test.ts` & `auth-session.integration.ts` (`AUT-*`):** Menguji kontrak sesi, pembatalan request race-condition, serta konfigurasi cookie `__Host-` / CSRF.
- **`auth-tokens.test.ts` (`TOK-*`):** Menguji pembuatan/verifikasi token HMAC, pemisahan tujuan token (*cross-purpose rejection*), fingerprint password, dan kedaluwarsa.
- **`dto.test.ts` (`DTO-*`):** Memastikan `passwordHash`, `reporterId`, dan `additionalInfo` pribadi tidak bocor ke DTO publik, serta masking email/telepon/NIM.
- **`matching.test.ts` (`MAT-*`, 50 skenario):** Menguji skor `scoreMatch`, pengabaian stop-words, penolakan kecocokan palsu (misal *MacBook vs earphone* meski lokasi sama), dan simetri skor.
- **`schemas.test.ts`, `validation.test.ts`, `storage.test.ts`, `security.test.ts`, `services.test.ts`:** Menguji validasi Zod (termasuk batas tanggal WIB), whitelist origin CORS/CSRF, aturan ukuran/MIME gambar, retensi 14 hari arsip & 3 hari pembersihan barang selesai.

---

## 5. Cheat Sheet Jawaban Cepat Pertanyaan Dosen

1. **"Kenapa sesi login memakai Cookie `HttpOnly` + CSRF Token, bukan menyimpan JWT di `localStorage`?"**
   > *"Karena `localStorage` rentan dicuri jika terjadi celah XSS. Dengan cookie `HttpOnly` yang menyimpan session token acak (dan hanya SHA-256 hash-nya yang disimpan di tabel `Session` database), JavaScript tidak bisa membaca token sesi. Untuk mencegah serangan CSRF pada cookie, setiap request pengubah data dilindungi pemeriksaan `Origin` dan `x-csrf-token` bertanda tangan HMAC."*

2. **"Bagaimana sistem mencegah orang iseng mengklaim barang yang bukan miliknya?"**
   > *"Kolom `additionalInfo` (bukti kepemilikan / ciri pribadi) dipisahkan dari deskripsi publik dan dibuang oleh fungsi `itemDto` saat katalog dibuka publik. Pengklaim harus mengirimkan ciri khusus melalui form klaim (`Inquiry`), lalu pemilik/penemu mencocokkannya melalui chat dua arah sebelum menekan tombol persetujuan serah terima."*

3. **"Bagaimana jika pelapor kehilangan barang tidak memiliki foto barangnya?"**
   > *"Untuk laporan kehilangan (`lost`), foto bersifat opsional. Sebagai gantinya, sistem memunculkan panel bukti kepemilikan alternatif di `ReportPage.tsx` dan memaksa pengguna mengisi ciri khusus tersembunyi, sementara kartu katalog menampilkan ikon kategori khusus (`CategoryPlaceholder`) dengan label verifikasi ciri khusus."*

4. **"Bagaimana cara kerja fitur pencocokan otomatis (Matching Engine) di aplikasi Anda?"**
   > *"Di `services/matching.ts`, fungsi `scoreMatch` membandingkan laporan aktif yang berlawanan jenis (`lost` vs `found`) memakai tiga bobot: kesamaan kategori (+40), kesamaan kata kunci penting pada judul/deskripsi (+20 atau +40) setelah membuang stop words dan nama zona kampus, serta kesamaan lokasi (+25). Kecocokan hanya ditampilkan jika ada bukti kesamaan identitas barang pada judul (`hasIdentityEvidence`) dan skor minimal 30 dari maksimal 105."*

5. **"Kenapa banyak operasi database menggunakan `prisma.$transaction(...)`?"**
   > *"Untuk menjaga konsistensi data (atomisitas). Contohnya saat user menyetujui pengembalian barang (`POST /api/items/:id/return`), perubahan status `Item` menjadi `returned`, perubahan `Inquiry` menjadi `resolved`, dan penulisan `ActivityLog` harus berhasil semuanya atau dibatalkan semuanya jika terjadi error."*

6. **"Bagaimana memastikan file yang diunggah benar-benar foto yang aman, bukan file berbahaya yang diganti ekstensinya menjadi `.jpg`?"**
   > *"Di `items.routes.ts`, file dibatasi maksimal 5 MB melalui `multer.memoryStorage()`, lalu isinya diperiksa menggunakan `fileTypeFromBuffer` untuk membaca magic bytes biner asli gambar (hanya menerima `image/jpeg`, `image/png`, `image/webp`) sebelum dikirim ke Supabase Storage."*
