# Desain Import Dokumen per Kelompok GAHub

- Tanggal: 2026-11-28
- Status: Usulan, belum disetujui
- Ruang lingkup: GAHub di `C:\Users\rhaki\GAHub`

## 1. Maksud dan latar belakang

Pengguna membutuhkan cara memasukkan banyak dokumen legalitas sekaligus tanpa memaksakan semua dokumen ke dalam satu struktur yang tidak cocok. Arah yang disetujui adalah mengelompokkan dokumen menurut bentuk datanya: Perusahaan/OSS, Kendaraan/STNK, Izin/Persetujuan, Kontrak, Asuransi, Sertifikat, dan Umum.

Indonesia tidak memiliki satu format dokumen legalitas universal. NIB dan data OSS, STNK, PB UMKU, kontrak, asuransi, dan sertifikat memiliki informasi berbeda. Karena itu GAHub akan menyimpan metadata inti yang sama, tetapi menerima kolom tambahan sesuai kelompok dokumen.

Hasil yang diinginkan: pengguna mengunduh template kelompok yang tepat, mengisi CSV atau XLSX, melihat pratinjau dan kesalahan, lalu mengimpor seluruh baris valid dalam satu transaksi.

## 2. Kondisi saat ini

- `LegalRecord` hanya memiliki field generik: jenis, nama, nomor, nomor kendaraan, pemilik, entitas, tanggal terbit, tanggal berakhir, catatan, dan status arsip.
- Form tambah/edit dokumen dan API Data API saat ini hanya membaca/menulis field generik.
- Ekspor dokumen yang tersedia adalah CSV generik.
- Backup JSON v2 menyimpan seluruh baris dokumen dengan daftar field yang ketat.
- Restore JSON v2 memvalidasi field secara ketat di client dan SQL, kemudian mengganti data operasional workspace dalam satu transaksi.
- Setiap pembuatan dokumen melalui UI saat ini menulis satu audit dan memuat ulang seluruh workspace. Mengulang proses ini per baris tidak efisien.
- Belum ada parser CSV/XLSX, UI impor, atau RPC impor massal.

## 3. Tujuan

1. Menyediakan template impor berbeda untuk setiap kelompok dokumen.
2. Menerima CSV UTF-8 dan XLSX tanpa macros.
3. Memvalidasi struktur, nilai, tanggal, enum, batas ukuran, dan duplikat sebelum jaringan.
4. Menampilkan pratinjau yang menjelaskan baris valid, baris salah, dan kemungkinan duplikat.
5. Menyimpan seluruh batch atau tidak menyimpan apa pun jika satu baris gagal.
6. Menyimpan atribut khusus per kelompok secara permanen, bukan hanya di state UI.
7. Menampilkan atribut khusus pada detail dokumen.
8. Menjaga atribut khusus tetap ikut dalam backup dan restore.
9. Memakai satu audit batch dan satu refresh workspace setelah impor berhasil.
10. Mempertahankan perilaku dokumen generik yang sudah ada.

## 4. Bukan tujuan pada rilis ini

- Mengimpor file lampiran secara massal. Postgres dan Storage tidak memiliki satu transaksi bersama; lampiran tetap diunggah melalui alur yang sudah ada.
- Membuat ulang seluruh form manual untuk setiap jenis dokumen.
- Mengubah dokumen lama menjadi memiliki atribut khusus yang tidak pernah diisi.
- Menyediakan impor CSV generik lama sebagai pengganti template per kelompok.
- Mengunggah file pengguna ke layanan pihak ketiga untuk parsing.
- Mengubah pengingat, cron, Auth, Storage, atau alur restore di luar kompatibilitas yang dijelaskan di bawah.
- Menambahkan analitik atau perhitungan otomatis dari nilai kontrak/asuransi.

## 5. Pendekatan yang dipertimbangkan

### A. Satu template universal untuk semua dokumen

Ditolak karena menghasilkan banyak kolom kosong dan kembali memaksa struktur yang berbeda menjadi satu. Ini bertentangan dengan umpan balik pengguna.

### B. Satu tabel database untuk setiap kelompok dokumen

Ditolak karena membuat RLS, foreign key, backup, restore, pencarian, dan UI harus mendukung banyak tabel dengan pola yang hampir sama. Kompleksitasnya tidak sebanding dengan kebutuhan.

### C. Kolom inti bersama + profil + atribut JSON

Dipilih. `document_records` tetap menjadi satu tabel yang sudah dikenal. Kolom generik tetap digunakan untuk daftar, pencarian, status, dan pengingat. `document_profile` menandai bentuk atribut, sedangkan `attributes` menyimpan kolom khusus sebagai objek JSON sederhana.

Kelebihan pendekatan C:

- Tidak mengubah alur generik yang sudah berjalan.
- Template per kelompok dapat menggunakan satu definisi schema.
- Backup dan restore hanya perlu menambah dua kolom.
- Atribut khusus dapat ditampilkan tanpa mengubah tabel utama.
- Validasi database dapat membatasi kunci dan nilai atribut.

Kekurangannya: schema profil harus dijaga di client dan SQL, serta atribut JSON tidak sefleksibel tabel khusus untuk kueri analitik. Keduanya dapat diterima untuk cakupan rilis ini.

## 6. Alur pengguna

```text
Dokumen legalitas
  -> Impor dokumen
  -> pilih kelompok
  -> unduh template CSV / XLSX
  -> isi data di Excel atau editor CSV
  -> pilih file
  -> validasi lokal + pratinjau
  -> perbaiki file bila ada baris salah
  -> Impor N dokumen
  -> satu RPC transaksional
  -> daftar dimuat ulang sekali
```

Tombol `Impor dokumen` ditempatkan di sebelah `Tambah dokumen` pada halaman Legalitas & STNK. Dialog memakai `Modal` yang sudah ada.

### Pratinjau

Dialog menampilkan:

- Nama file dan ukuran.
- Kelompok/template yang dipakai.
- Jumlah baris valid, salah, dan peringatan duplikat.
- Tabel pratinjau: nomor baris, nama, nomor, pemilik/entitas, tanggal berakhir, status arsip, dan masalah.
- Daftar error per baris, misalnya `Baris 12: tanggal_berakhir harus YYYY-MM-DD`.
- Peringatan duplikat terhadap data workspace, misalnya `Baris 4: nomor 123 sudah dipakai dokumen "STNK Operasional"`.
- Tombol impor nonaktif jika ada error struktural atau error baris.

Peringatan duplikat tidak memblokir impor terhadap data yang sudah ada karena dokumen lama dapat memiliki nomor yang sama. Pengguna tetap melihat peringatan sebelum menekan tombol impor. Duplikat identitas di dalam batch yang sama diblokir.

## 7. Template dan aturan bersama

Header ditulis dalam `snake_case` Indonesia. Urutan kolom boleh berbeda, tetapi nama header harus tepat, unik, dan lengkap. Kolom tidak dikenal ditolak.

### Kolom inti setiap template

| Kolom | Wajib | Aturan |
|---|---:|---|
| `nama_dokumen` | Ya | Teks, 1–255 karakter setelah trim. |
| `jenis_dokumen` | Tidak | Salah satu jenis legal yang diizinkan profil; kosong memakai jenis default profil. |
| `nomor_dokumen` | Tidak | Teks, maksimal 255 karakter. |
| `pemilik` | Tidak | Teks, maksimal 255 karakter. |
| `entitas` | Tidak | Teks, maksimal 255 karakter. |
| `tanggal_terbit` | Tidak | Tanggal valid `YYYY-MM-DD`. |
| `tanggal_berakhir` | Tidak | Tanggal valid `YYYY-MM-DD`; tidak boleh sebelum `tanggal_terbit`. |
| `catatan` | Tidak | Teks, maksimal 4.000 karakter. |
| `status_arsip` | Tidak | `Aktif` atau `Arsip`; default `Aktif`. |

Setiap baris wajib memiliki `nama_dokumen` dan setidaknya satu dari `pemilik` atau `entitas`, konsisten dengan validasi form manual.

### Aturan file dan sel

- Maksimal 10 MB per file.
- Maksimal 1.000 baris data per batch.
- Baris yang seluruh selnya kosong dilewati.
- CSV memakai koma sebagai delimiter, mendukung kutip ganda, newline di dalam sel, dan UTF-8 BOM.
- XLSX membaca worksheet pertama; worksheet panduan tidak diimpor.
- Sel formula XLSX ditolak agar nilai yang dibaca tidak ambigu.
- Tanggal XLSX dapat berupa tanggal Excel yang valid atau teks `YYYY-MM-DD`; timestamp dengan jam tidak diterima.
- Sel kosong menjadi string kosong atau `null` untuk tanggal.
- Semua teks di-trim; karakter NUL ditolak.
- Nomor identitas, NIB, NPWP, nomor rangka/mesin, polis, dan sertifikat diperlakukan sebagai teks agar leading zero tidak hilang.
- Template XLSX memformat kolom identitas dan tanggal sebagai teks. Panduan mengingatkan pengguna untuk tidak mengubahnya menjadi angka.
- Nilai uang diterima sebagai angka Excel atau teks digit tanpa pemisah, 0–18 digit. Tidak ada tebakan untuk format `1,500` atau `1.500.000`.
- Tahun pembuatan berupa empat digit antara 1900–2999.
- Semua nilai atribut khusus disimpan sebagai string yang sudah dinormalisasi.

## 8. Profil dan kolom khusus

Semua kolom khusus bersifat opsional, tetapi divalidasi bila diisi. Ini memungkinkan impor data yang memang belum lengkap tanpa mengarang nilai.

### 8.1 `company_oss` — Perusahaan / OSS

- Jenis default: `NIB`
- Jenis yang diizinkan: `NIB`, `Surat`, `Lainnya`
- Atribut: `nib`, `kbli`, `tingkat_risiko`, `npwp`, `alamat_perusahaan`
- `tingkat_risiko`: `Usaha Mikro Kecil`, `Rendah`, `Menengah`, `Tinggi`.
- Bila `nomor_dokumen` kosong, `nib` menjadi `number` dokumen.
- Bila keduanya diisi dan berbeda setelah normalisasi, baris ditolak.

### 8.2 `vehicle` — Kendaraan / STNK

- Jenis default: `STNK`
- Jenis yang diizinkan: `STNK`, `Dokumen Kendaraan`, `Surat`, `Lainnya`
- Atribut: `nomor_rangka`, `nomor_mesin`, `alamat_pemilik`, `jenis_kendaraan`, `merek_model`, `tahun_pembuatan`
- Kolom template `nomor_kendaraan` dipetakan ke kolom generik `vehicle_number`, bukan ke `attributes`.

### 8.3 `permit` — Izin / Persetujuan

- Jenis default: `Izin`
- Jenis yang diizinkan: `Izin`, `Surat`, `Lainnya`
- Atribut: `jenis_izin`, `instansi_penerbit`, `kbli_terkait`, `tingkat_risiko`, `ruang_lingkup_usaha`, `wilayah`
- `tingkat_risiko` memakai nilai yang sama dengan profil OSS.
- `nomor_dokumen` adalah nomor izin/persetujuan.

### 8.4 `contract` — Kontrak

- Jenis default: `Kontrak`
- Jenis yang diizinkan: `Kontrak`, `Surat`, `Lainnya`
- Atribut: `pihak_pertama`, `pihak_kedua`, `nilai_kontrak`, `tanggal_mulai_berlaku`
- `tanggal_berakhir` kolom inti dipakai sebagai tanggal berakhir kontrak.
- `tanggal_mulai_berlaku` memakai aturan tanggal yang sama.

### 8.5 `insurance` — Asuransi

- Jenis default: `Asuransi`
- Jenis yang diizinkan: `Asuransi`, `Surat`, `Lainnya`
- Atribut: `nomor_polis`, `perusahaan_asuransi`, `objek_tertanggung`, `cakupan`, `nilai_pertanggungan`
- Bila `nomor_dokumen` kosong, `nomor_polis` menjadi `number` dokumen.
- Bila keduanya diisi dan berbeda, baris ditolak.

### 8.6 `certificate` — Sertifikat

- Jenis default: `Surat`
- Jenis yang diizinkan: `Surat`, `Lainnya`
- Atribut: `nomor_sertifikat`, `standar`, `penerbit`, `ruang_lingkup_sertifikasi`
- Bila `nomor_dokumen` kosong, `nomor_sertifikat` menjadi `number` dokumen.
- Bila keduanya diisi dan berbeda, baris ditolak.

### 8.7 `general` — Umum

- Jenis default: `Lainnya`
- Jenis yang diizinkan: seluruh `LegalKind` yang ada.
- Tidak memiliki atribut khusus.

### Batas atribut

- Maksimal 16 kunci per objek; profil saat ini membutuhkan paling banyak enam.
- Kunci harus berasal dari daftar profil; kunci lain ditolak.
- Nilai harus string, tanpa NUL.
- Teks biasa maksimal 255 karakter; alamat, ruang lingkup, dan cakupan maksimal 2.000 karakter.
- Profil `general` hanya menerima objek `{}`.

## 9. Penyimpanan data

### Kolom baru pada `public.document_records`

```sql
document_profile text not null default 'general'
attributes jsonb not null default '{}'::jsonb
```

- `document_profile` memiliki check constraint untuk tujuh profil di atas.
- `attributes` harus objek JSON dengan nilai string dan schema yang sesuai profil.
- Baris lama dan pembuatan dokumen manual baru memakai `general` + `{}`. Tidak ada inferensi yang dapat mengarang atribut.
- Kolom generik tidak dihapus dan tidak diubah artinya.
- `LegalRecord` mendapat `documentProfile` dan `attributes: Record<string, string>`.
- `mapLegal` membaca kedua kolom baru dengan default aman untuk kompatibilitas saat migrasi belum diterapkan.

### Validasi database

Sebuah fungsi immutable `gahub_internal.validate_document_attributes(document_profile, attributes)` akan:

- Memeriksa tipe objek dan jumlah kunci.
- Mengizinkan hanya kunci profil yang sesuai.
- Mewajibkan nilai string tanpa NUL.
- Menerapkan batas panjang serta format enum, tanggal, tahun, dan uang.

Fungsi dipakai oleh check constraint tabel. PostgreSQL memeriksa hak `EXECUTE` fungsi yang dipanggil check constraint atas role yang melakukan insert/update. Karena itu fungsi ditempatkan di schema baru `gahub_internal` yang tidak diekspos oleh Data API, lalu `EXECUTE` diberikan kepada `authenticated` dan `service_role` agar DML normal dan RPC security invoker tetap bekerja. Hak `PUBLIC` dan `anon` dicabut. Fungsi ini hanya memvalidasi argumen dan tidak membaca data, sehingga dapat dieksekusi role yang memang perlu menulis dokumen tanpa membuka akses baru.

Dengan begitu, insert/update langsung melalui Data API tidak dapat melewati batas atribut.

### Batas invariant profil

`document_profile` menandai bentuk atribut yang tersimpan, bukan kategori yang dikunci. Aturan jenis yang diizinkan, fallback nomor, dan konflik NIB/polis/sertifikat adalah invariant khusus impor dan diterapkan oleh RPC impor.

Edit manual atau Data API tetap boleh mengubah `document_type` dan `number` tanpa menghapus `attributes`. Validasi database tetap memastikan profil dan atribut tersebut sah. Backup/restore v4 juga memvalidasi bentuk profil dan atribut, tetapi tidak menolak baris yang jenis atau nomornya telah diedit setelah impor. Tidak ada trigger tambahan atau pembatasan form manual untuk invariant ini.

## 10. RPC impor massal

RPC baru: `public.import_documents(p_workspace_id uuid, p_document_profile text, p_documents jsonb)`.

### Bentuk input

`p_documents` adalah array berisi 1–1.000 objek dengan field tepat:

```text
document_type, name, number, vehicle_number, owner_name, entity_name,
issued_at, expires_at, notes, is_archived, attributes
```

`document_profile` diberikan sekali di luar array karena satu file selalu memakai satu template.

### Perilaku

1. `security invoker`, `set search_path = ''`, dan semua objek dischema-qualify.
2. Memerlukan `auth.uid()` yang valid.
3. Memeriksa keanggotaan aktif serta role `owner`, `ga_operator`, atau `supervisor` untuk workspace target.
4. Memvalidasi jumlah baris, field tepat, panjang teks, NUL, tanggal, urutan tanggal, enum jenis, status arsip, profil, dan atribut.
5. Menerapkan fallback nomor dari NIB/polis/sertifikat dan menolak konflik nomor.
6. Menolak duplikat identitas dalam batch. Identitas adalah jenis + nomor dokumen; untuk kendaraan tanpa nomor dokumen, digunakan nomor kendaraan. Nomor dinormalisasi dengan menghapus spasi dan mengabaikan kapitalisasi.
7. Meng-insert seluruh dokumen, `created_by`/`updated_by` dari `auth.uid()`, dan waktu server.
8. `is_archived = true` menghasilkan `archived_at = now()`; jika false menjadi `null`.
9. Menulis satu `audit_logs`: action `Mengimpor dokumen`, entity `Dokumen`, metadata `{ source: "document_import", profile, importedCount }`.
10. Mengembalikan jumlah baris yang berhasil di-insert.

Karena RPC dan audit berada dalam transaksi Postgres yang sama, kegagalan pada satu baris atau audit akan membatalkan seluruh batch.

### Hak akses

- `EXECUTE` hanya untuk `authenticated`.
- Dicabut dari `PUBLIC`, `anon`, dan `service_role`.
- Pemeriksaan role tetap dilakukan di dalam fungsi; grant fungsi saja tidak dianggap otorisasi.
- Tidak ada `service_role` key di client.

## 11. Deteksi duplikat

### Di dalam file

Diblokir sebagai error bila dua baris memiliki jenis dan identitas nonkosong yang sama setelah normalisasi. Baris tanpa nomor dokumen dan nomor kendaraan tidak dianggap duplikat hanya berdasarkan nama.

### Terhadap workspace

Peringatan saja bila identitas cocok dengan dokumen yang sudah ada. Peringatan menampilkan nama dokumen yang ditemukan. Ini tidak membuat constraint unik baru karena data lama mungkin sudah mengandung duplikat yang sah.

## 12. Backup dan restore

### Ekspor baru

- Format backup naik dari v3 ke v4 karena v3 sudah dipakai oleh modul Inventaris Multi-Lokasi.
- Setiap record v4 memiliki `document_profile` dan `attributes`; seluruh array inventaris v3 tetap dipertahankan.
- Validator client tetap ketat: v2 hanya menerima field v2, v3 hanya field v3, dan v4 hanya field v4.
- Setelah validasi, v2 dinormalisasi menjadi v4 dengan inventaris kosong serta profil `general` dan atribut `{}`; v3 dinormalisasi menjadi v4 dengan inventaris dipertahankan serta profil `general` dan atribut `{}`.
- Backup v4 baru memuat profil, atribut, dan inventaris apa adanya.

Dengan demikian, UI dan payload restore baru hanya bekerja dengan bentuk v4 yang sudah dinormalisasi, sementara file v2 dan v3 lama tetap dapat dibuka dan dipulihkan.

### Restore SQL

Fungsi `restore_workspace_backup` diperbarui untuk:

- Menerima payload backupVersion 2, 3, atau 4.
- Untuk v2, mengisi inventaris kosong, profil `general`, dan atribut `{}`.
- Untuk v3, mempertahankan inventaris serta mengisi profil `general` dan atribut `{}`.
- Untuk v4, memvalidasi serta menyimpan inventaris, profil, dan atribut.
- Tetap owner-only, tetap transaksional, dan tidak mengubah Auth/keanggotaan.
- Tetap memakai daftar kolom eksplisit; tidak melakukan `INSERT ... SELECT *`.

Validasi v4 hanya memeriksa bahwa inventaris, profil, dan atribut memiliki bentuk yang sah. Nilai `document_type` dan `number` yang telah diedit setelah impor tetap dipertahankan sebagaimana adanya selama lolos validasi backup yang sudah ada.

### Model rilis dan kompatibilitas client

Rilis ini memakai cutover terkoordinasi: migration database dan frontend baru dirilis bersama. Tidak ada jaminan kompatibilitas untuk tab SPA lama yang sudah termuat sebelum migration diterapkan.

Hosted migration tidak diterapkan lebih dahulu sementara frontend lama masih dipakai. Setelah rilis, pengguna harus memuat ulang tab yang masih menjalankan bundle lama. Ini diperlukan karena client lama memakai `select('*')` untuk backup, sedangkan validator versi lama menolak kolom baru. Membuat proyeksi khusus atau mendukung dua versi bundle secara bersamaan adalah pekerjaan rilis terpisah dan bukan bagian dari desain ini.

### Ekspor CSV generik

Ekspor CSV dokumen yang sudah ada tetap tersedia, tetapi mendapat kolom `kelompok_dokumen` dan `atribut_json` agar field khusus tidak hilang secara diam-diam. CSV ini bukan pengganti template impor per kelompok. Backup JSON v4 tetap jalur restore yang lengkap.

## 13. Perubahan UI

- `LegalRecord` menampilkan profil dan atribut pada detail dokumen dalam section `DETAIL KHUSUS`.
- Label atribut diambil dari definisi template agar konsisten dengan impor.
- Nilai uang diformat sebagai Rupiah hanya saat ditampilkan; nilai tersimpan tetap string digit.
- Tanggal atribut diformat memakai formatter tanggal yang sudah ada.
- Form manual yang ada tidak mengubah profil/atribut. Edit field generik tidak menghapus atribut khusus.
- Tombol impor hanya ditampilkan untuk role yang boleh membuat dokumen. `WorkspaceData` mendapat `currentRole` dari keanggotaan yang sudah dibaca saat refresh, tanpa query tambahan.
- Viewer tetap dapat membaca dokumen dan detailnya, tetapi tidak melihat tombol impor.
- Dialog dan tabel pratinjau memakai kelas UI yang sudah ada sebisa mungkin.

## 14. Struktur kode yang diusulkan

- `src/domain/documentProfiles.ts`: definisi profil, header, label, default jenis, jenis yang diizinkan, dan aturan field.
- `src/shared/lib/documentImport.ts`: parser CSV/XLSX, normalisasi, validasi, duplicate detection, dan pembentuk payload RPC.
- `src/shared/lib/documentImportTemplates.ts`: pembuatan template CSV/XLSX.
- `src/features/legal/DocumentImportDialog.tsx`: pemilihan profil, unduh template, pemilihan file, pratinjau, error, dan submit.
- `src/features/legal/LegalPage.tsx`: tombol impor dan dialog.
- `src/domain/models.ts`: tipe profil/atribut pada `LegalRecord`.
- `src/app/WorkspaceContext.ts`: metode `importDocuments`.
- `src/app/WorkspaceProvider.tsx`: mapping kolom baru, `currentRole`, pemanggilan RPC, dan satu refresh.
- `src/shared/lib/backup.ts`: format v4, normalisasi v2/v3, validasi atribut, dan mempertahankan inventaris.
- `supabase/migrations/<timestamp>_document_profiles_and_import.sql`: kolom, constraint, fungsi validasi, RPC impor, dan update restore.

Nama migrasi akan dibuat melalui `supabase migration new`, bukan dikarang manual.

## 15. Keamanan dan privasi

- Parsing dilakukan sepenuhnya di browser; isi file tidak dikirim ke pihak ketiga.
- Ukuran file, jumlah baris, panjang teks, kedalaman JSON, dan jumlah kunci dibatasi sebelum RPC.
- Sel formula ditolak dan objek JSON bersifat datar, bukan HTML.
- Atribut dirender sebagai teks React, bukan `dangerouslySetInnerHTML`.
- RPC memakai security invoker dan pemeriksaan keanggotaan/role eksplisit.
- Check constraint melindungi integritas atribut bahkan ketika RPC dilewati.
- Audit hanya menyimpan jumlah dan profil, bukan menyalin seluruh isi file yang dapat mengandung data sensitif.
- Tidak ada perubahan pada kebijakan RLS selain penyesuaian yang diperlukan untuk fungsi baru.
- Migration dan pengujian database dilakukan lokal terlebih dahulu. Penerapan ke Supabase hosted tidak dilakukan tanpa otorisasi pengguna.

## 16. Strategi pengujian

### Unit Vitest

- Semua profil memiliki header dan daftar jenis yang benar.
- Header hilang, duplikat, atau tidak dikenal ditolak.
- Nama, pemilik/entitas, tanggal, enum, status arsip, panjang teks, NUL, tahun, dan uang divalidasi.
- CSV BOM, kutip ganda, newline, baris kosong, dan batas 1.000 baris.
- XLSX worksheet pertama, sel tanggal, leading zero, dan penolakan formula.
- Fallback NIB/polis/sertifikat dan konflik nomor.
- Duplikat dalam batch dan peringatan duplikat terhadap data yang ada.
- Payload RPC tidak pernah mengandung field pengguna, ID, timestamp, atau service key.
- Backup v2 lama tetap valid dan dinormalisasi menjadi v4 dengan inventaris kosong.
- Backup v3 inventaris tetap valid, dinormalisasi menjadi v4, dan mempertahankan seluruh data inventaris.
- Backup v4 mempertahankan profil/atribut melalui validasi dan `createRestorePayload`.
- Atribut tidak valid atau field asing ditolak.

### pgTAP

- Kolom, default, check constraint, dan fungsi validasi atribut.
- Schema `gahub_internal` tidak diekspos Data API; `anon` tidak dapat mengeksekusi helper, sedangkan DML `authenticated` tetap dapat memakai check constraint.
- Hak eksekusi RPC hanya untuk role yang dimaksud.
- Owner/operator/supervisor dapat mengimpor ke workspace aktif.
- Viewer, pengguna nonmember, dan workspace lain ditolak.
- Jumlah dokumen dan satu audit sesuai hasil.
- Semua baris rollback ketika satu baris tidak valid.
- Fallback nomor, arsip, duplikat batch, dan batas 1.000 baris.
- Restore v2, v3, dan v4 mempertahankan inventaris serta mengisi/mempertahankan atribut dengan benar.
- Pemeriksaan RLS dan privilege yang sudah ada tetap lulus.

### Browser

Menggunakan akun dummy dan workspace testing:

1. Login dan buka halaman Legalitas.
2. Unduh template CSV dan XLSX untuk minimal tiga profil berbeda.
3. Impor satu batch valid termasuk satu baris `Arsip`.
4. Pastikan detail menampilkan atribut khusus dan daftar dimuat ulang.
5. Impor file dengan tanggal salah dan pastikan tidak ada baris tersimpan.
6. Impor nomor yang sudah ada dan pastikan peringatan muncul.
7. Uji role viewer jika akun uji tersedia.
8. Periksa console/network dan pastikan hanya satu RPC impor serta satu refresh data setelah sukses.

## 17. Verifikasi akhir

- `npm test`
- `npm run typecheck`
- `npm run lint`
- `npm run build`
- `npm run supabase:test`
- Supabase advisors untuk migration baru.
- Browser golden path dan edge cases di atas.

Kegagalan yang sudah ada sebelum perubahan juga akan dilaporkan, bukan disembunyikan.

## 18. Urutan perubahan

1. Test untuk schema profil, parser, validasi, dan duplicate detection.
2. Implementasi definisi profil dan parser murni.
3. Test dan implementasi template generator.
4. Test backup v2/v3/v4, lalu implementasi kompatibilitas backup tanpa mengubah data inventaris.
5. Test pgTAP, lalu migration kolom, constraint, RPC, dan restore.
6. Mapping domain/provider dan UI dialog/pratinjau/detail.
7. Test unit penuh, pgTAP, typecheck, lint, dan build.
8. Setelah persetujuan terpisah, apply migration hosted dan uji browser pada workspace dummy.

Tidak ada kode produk, dependency, migration, atau konfigurasi yang diubah pada fase desain ini.

## 19. Keputusan yang masih boleh diambil builder

- Nama file internal dan pemecahan komponen kecil.
- Detail implementasi parser selama perilaku di dokumen ini tetap sama.
- Kelas CSS dan tata letak tabel pratinjau selama memakai komponen yang ada.
- Cara mengorganisasi fixture test dan helper SQL.
- Urutan commit bila repository nantinya menggunakan Git.

Tidak ada keputusan produk yang tertunda yang akan mengubah lingkup desain ini.

## 20. Dasar riset legalitas Indonesia

- OSS: https://oss.go.id/id
- KBLI: https://oss.go.id/id/kbli
- PP 28/2025: https://peraturan.bpk.go.id/Details/319773/pp-no-28-tahun-2025
- Panduan STNK Korlantas: https://korlantas.polri.go.id/panduan-stnk/

Rancangan ini tidak mengklaim satu format wajib untuk semua dokumen. Template GAHub adalah struktur metadata internal untuk pengelolaan, bukan pengganti format resmi masing-masing dokumen.
