# GAHub — Lupa Password & Magic Link (Design)

**Tanggal:** 2026-11-29
**Status:** Menunggu persetujuan
**Ukuran:** Perubahan kecil

## Intent

GAHub dipakai oleh beberapa pengguna, bukan hanya pemilik. Saat ini satu-satunya jalan masuk adalah email + password yang dibuat manual oleh pemilik; jika password hilang, tidak ada pemulihan di aplikasi. Tujuan: pengguna bisa memulihkan akses sendiri, dan pemilik tetap memegang kendali atas siapa yang punya akun.

## Tujuan

- Tautan "Lupa password?" → email reset → layar "Buat password baru" → langsung masuk.
- Opsi "Masuk dengan tautan email" (magic link) sebagai jalan darurat tanpa password.
- Tidak pernah membuat akun baru dari layar login.
- Pesan netral agar tidak bisa dipakai menebak email mana yang terdaftar.
- Seluruh teks dan email berbahasa Indonesia.

## Non-tujuan

- Pendaftaran publik, undangan anggota, atau OAuth (Google dll).
- Layar "ganti password" di Pengaturan — bisa ditambah nanti.
- Router URL penuh; navigasi tetap berbasis state.

## Batasan

- Supabase Auth memakai alur *implicit* bawaan `supabase-js` v2 dengan `detectSessionInUrl: true` (sudah aktif di [client.ts](../../../src/infrastructure/supabase/client.ts)). Tautan email mengembalikan token di URL, bukan `?code=`, sehingga tidak perlu penukaran kode dan tetap berfungsi lintas perangkat.
- Aplikasi merender berdasarkan sesi, bukan URL ([App.tsx](../../../src/App.tsx)). Layar pemulihan harus dipicu oleh event auth, bukan rute.
- Pengiriman email memerlukan SMTP pihak ketiga; layanan bawaan Supabase (±2 email/jam) tidak layak. Rekomendasi: Resend.
- Hanya mengubah `C:\Users\rhaki\GAHub`.

## Pendekatan yang Dipertimbangkan

| Opsi | Isi | Keputusan |
|---|---|---|
| A | Magic link saja | Ditolak: login selalu bergantung email, lebih lambat |
| B | Reset password saja | Ditolak: tidak ada jalan masuk saat email lambat |
| **C** | **Reset password + magic link** | **Dipilih** — saling menutupi kelemahan |

## Desain

### 1. `AuthProvider` / `AuthContext`
Fungsi baru: `sendMagicLink(email)`, `requestPasswordReset(email)`, `updatePassword(password)`, dan state `isRecovery`.
`isRecovery` di-set `true` saat event `PASSWORD_RECOVERY` diterima dari `onAuthStateChange`, dan di-set `false` setelah `updatePassword` berhasil atau setelah keluar.

### 2. `LoginPage`
Dua mode dalam satu kartu:
- **Password** (default): email, password, tombol Masuk, tautan "Lupa password?".
- **Magic link**: email, tombol "Kirim tautan masuk".
- **Lupa password**: email, tombol "Kirim tautan reset".
Semua mode memakai pesan sukses netral: "Jika email terdaftar, tautan sudah dikirim. Periksa inbox dan spam."
Magic link memakai `shouldCreateUser: false`; email tak dikenal tidak menghasilkan akun dan tetap menampilkan pesan netral.

### 3. `ResetPasswordPage` (baru)
Ditampilkan menggantikan seluruh aplikasi selama `isRecovery === true`: field password baru + konfirmasi, validasi minimal 8 karakter dan harus sama, tombol "Simpan password baru". Setelah `updateUser({ password })` berhasil, `isRecovery` dimatikan dan pengguna masuk ke workspace. Tautan kedaluwarsa/tidak valid ditangani dengan pesan dan tombol "Minta tautan baru".

### 4. Pemetaan galat
Helper murni `authErrorMessage(code, message)` menerjemahkan galat umum Supabase (rate limit, tautan kedaluwarsa, password lemah, email tidak valid) ke kalimat Indonesia; galat tak dikenal memakai pesan umum. Helper ini diuji unit.

### 5. Konfigurasi hosted (tindakan pemilik, bukan kode)
Di dashboard Supabase:
- SMTP Resend (host, port, user, key, pengirim).
- Site URL `https://gahub.pages.dev`; tambahkan `http://localhost:5173` dan `http://127.0.0.1:5173` ke redirect allowlist.
- Template "Reset Password" dan "Magic Link" diterjemahkan; tautan memakai `{{ .ConfirmationURL }}`.
- `config.toml` lokal ikut diperbarui agar redirect konsisten saat pengembangan.

## Risiko

- **Deliverability:** tanpa domain terverifikasi (SPF/DKIM) email masuk spam. Mitigasi: verifikasi domain di Resend, kirim dari subdomain.
- **Token di URL:** alur implicit menaruh token di fragment; standar untuk SPA Supabase dan tidak dikirim ke server.
- **Rate limit Supabase:** batasi permintaan per email; pesan netral mencegah penyalahgunaan untuk enumerasi.

## Urutan Peluncuran

1. Implementasi kode + unit test, build, deploy ulang ke Pages.
2. Pemilik mengaktifkan SMTP, redirect, dan template di dashboard.
3. Uji nyata: reset ke email pemilik, magic link, set password baru, login dengan password baru.

## Yang Diserahkan ke Pelaksana

- Nama file dan signature tepat ditentukan di rencana implementasi.
- Gaya visual mengikuti kartu auth yang ada; tanpa komponen baru di luar pola `auth-card`.