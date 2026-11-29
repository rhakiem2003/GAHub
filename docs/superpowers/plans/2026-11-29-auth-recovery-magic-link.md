# Lupa Password & Magic Link — Implementation Plan

> For agentic workers: use TDD. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Pengguna GAHub dapat memulihkan akses lewat reset password dan magic link, tanpa pernah membuat akun baru dari layar login.

**Architecture:** Aksi auth ditambahkan ke `AuthProvider`. `LoginPage` menjadi tiga mode (password, magic link, lupa password) dalam satu kartu. `ResetPasswordPage` muncul berdasarkan state `isRecovery` (event `PASSWORD_RECOVERY`), bukan rute. Galat diterjemahkan oleh helper murni yang diuji.

**Tech Stack:** React 19, TypeScript, Supabase JS v2 (implicit flow), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-auth-recovery-magic-link-design.md`

## Global Constraints

- Tidak membuat akun baru: magic link memakai `shouldCreateUser: false`.
- Pesan sukses selalu netral: "Jika email terdaftar, tautan sudah dikirim. Periksa inbox dan spam."
- Tidak ada router URL; layar pemulihan dipicu state auth.
- Tidak menyentuh proyek lain; tidak ada perubahan remote Supabase.
- Teks antarmuka berbahasa Indonesia.

## Files

- Create: `src/features/auth/authErrors.ts` — pemetaan galat + deteksi galat netral + pembaca galat tautan.
- Create: `src/features/auth/authErrors.test.ts` — unit test helper.
- Create: `src/features/auth/ResetPasswordPage.tsx` — layar password baru.
- Modify: `src/app/AuthContext.ts` — signature aksi baru + `isRecovery`, `recoveryLinkError`.
- Modify: `src/app/AuthProvider.tsx` — implementasi aksi dan state.
- Modify: `src/features/auth/LoginPage.tsx` — tiga mode.
- Modify: `src/App.tsx` — render `ResetPasswordPage`.
- Modify: `src/index.css` — gaya tautan auth dan pesan sukses.

## Tasks

### Task 1: Helper galat auth

- [ ] Step 1: Tulis test `authErrors.test.ts` (kode dikenal, kode tak dikenal → fallback, `otp_expired` dari hash, hash kosong → null, `isNeutralAuthError`).
- [ ] Step 2: Jalankan test, pastikan gagal karena modul belum ada.
- [ ] Step 3: Implementasikan `authErrorMessage`, `authLinkError`, `isNeutralAuthError`.
- [ ] Step 4: Jalankan test, pastikan lulus.

### Task 2: AuthProvider & konteks

- [ ] Step 1: Perluas `AuthContextValue`: `isRecovery`, `recoveryLinkError`, `sendMagicLink`, `requestPasswordReset`, `updatePassword`, `dismissRecoveryLinkError`.
- [ ] Step 2: Implementasikan di `AuthProvider` (event `PASSWORD_RECOVERY`/`SIGNED_OUT`, `signInWithOtp` + `shouldCreateUser: false`, `resetPasswordForEmail`, `updateUser`).
- [ ] Step 3: Jalankan `npm run typecheck`.

### Task 3: LoginPage tiga mode

- [ ] Step 1: Tambah mode `password | magic | forgot`, pesan netral, dan tautan pindah mode.
- [ ] Step 2: Galat memakai `authErrorMessage`; galat netral diperlakukan sebagai sukses.

### Task 4: ResetPasswordPage + App wiring

- [ ] Step 1: Buat layar password baru dengan validasi ≥ 8 karakter dan konfirmasi.
- [ ] Step 2: Mode tautan kedaluwarsa: pesan + "Minta tautan baru".
- [ ] Step 3: `AuthenticatedApp` merender layar ini saat `isRecovery` atau `recoveryLinkError`.

### Task 5: Verifikasi

- [ ] Step 1: `npm test`, `npm run lint`, `npm run build`.
- [ ] Step 2: Deploy ulang ke `gahub.pages.dev` hanya setelah build lulus.
- [ ] Step 3: Laporkan langkah dashboard yang tersisa untuk pemilik (SMTP Resend, Site URL, template).