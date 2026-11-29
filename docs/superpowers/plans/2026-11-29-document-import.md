# GAHub Document Import (per-group CSV/XLSX) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import legal documents in bulk from per-profile CSV/XLSX templates, storing profile-specific attributes, renewing matching active documents instead of duplicating them, and carrying both through backup/restore.

**Architecture:** `document_records` gains `document_profile` and `attributes`; a single `security invoker` RPC validates and writes one batch atomically, records one audit row, and returns `{ inserted, renewed }`. The client parses and previews entirely in the browser, classifying each row as new document, renewal of one active document (strictly newer expiry only), or error. Renewal changes only `expires_at`, so the existing trigger writes `renewal_history` and the existing reminder reconciliation reschedules reminders.

**Tech Stack:** React 19, Vite 8, TypeScript 7, Supabase JS 2.119.2, PostgreSQL/RLS/pgTAP, Vitest 5, exceljs 4.4.0 (dynamic import), existing Astryx components and CSS tokens.

**Spec:** `docs/superpowers/specs/2026-11-28-document-import-design.md` (2026-11-28). The renewal-on-import rules in Global Constraints were approved on 2026-11-29 and extend spec Sections 10-11; where they differ, the Global Constraints below are authoritative. The approved visual reference is `mockups/document-import.html`; it is a mockup only and is never shipped or imported by production code.

## Global Constraints

- Modify only `C:\Users\rhaki\GAHub`; do not touch other projects.
- Use TDD: write and run a failing test before production code for every task that has tests.
- Do not apply hosted migrations or modify shared Supabase state without explicit user authorization; verify locally with `supabase start` and `npm run supabase:test`.
- Never expose service-role keys or put secrets in frontend environment variables.
- Follow existing RLS helpers and role names exactly: `owner`, `ga_operator`, `supervisor`, `finance`, `read_only`.
- UI copy and user-facing errors are Indonesian. Preserve existing Indonesian wording where a string already exists.
- Renewal-on-import rules (authoritative):
  - Identity is `jenis_dokumen` + normalized `nomor_dokumen` (whitespace removed, case-insensitive); for vehicle rows with an empty number, the normalized `nomor_kendaraan` is used.
  - Identity matching ignores archived documents when finding a renewal target.
  - Exactly one active match + row expiry strictly after the document expiry = renewal: update only `expires_at`; name, owner, entity, profile, and attributes stay unchanged; one `renewal_history` row is written by the existing trigger.
  - Active match with equal or earlier row expiry = row error; the batch fails. Active match with a missing row or document expiry = warning, row is inserted as a new document. Row marked `Arsip` that matches an active document = warning, new archived row. Multiple active matches = row error. Match only against archived documents = warning, new row.
  - Two rows with the same identity in one file = row error. A repeated import of the same file therefore fails on the renewal rows instead of renewing twice.
  - The import preview states that renewals update the expiry, record history, and reschedule reminders, and never create a duplicate number.
- Backup version: the repository currently exports backup v2 (`src/shared/lib/backup.ts:3`). This plan takes the next free version, **v3**, and keeps restore accepting v2 and v3. If the Inventory plan's backup v3 has already landed (`BACKUP_FORMAT_VERSION === 3`), implement this plan at **v4** instead, restore accepts 2/3/4, and inventory arrays are preserved untouched; the normalization logic in Task 4 is identical. Do not implement the Inventory plan after this one without bumping it to v4.
- One import = one RPC call + one `refresh()`; never call `createLegalRecord` in a loop.
- No attachment upload in import, no new manual form per type, no automatic value inference, no third-party parsing service.
- Maximum 1.000 data rows and 10 MB per file; values are trimmed, NUL characters rejected.
- Out of scope: the mockup's standalone quick "Perpanjang" action on the detail dialog. Production renewal stays available through Edit (which already records history), and through this import flow. Building that quick action is a separate request.
- No git commits unless the user explicitly requests them.

## Review Focus

- A row whose identity matches an active document but whose expiry is not strictly newer must fail the batch with a clear per-row message, not insert a second document and not skip silently; pinned by `documentImport.test.ts` (Task 2) and `document_import.test.sql` (Task 5).
- A renewal must touch only `expires_at` (plus `updated_by`/`updated_at`), write exactly one `renewal_history` row with the import note, and leave name, owner, entity, profile, and attributes byte-identical; pinned by `document_import.test.sql` (Task 5).
- An archived-only identity match must create a new row (archived when requested) and must never revive or renew the archived document; pinned by `documentImport.test.ts` (Task 2) and `document_import.test.sql` (Task 5).
- Old v2 backups must still validate and restore with `general`/`{}` defaults, while v3 exports must round-trip attributes and reject unknown profiles or non-string attribute values; pinned by `backup.test.ts` (Task 4) and `document_import_restore.test.sql` (Task 5).
- XLSX input must reject formula cells, read Excel date cells as dates without time, and keep text numbers intact, while CSV must handle BOM, quotes, and embedded newlines; pinned by `documentImport.test.ts` (Task 2) and `documentImportTemplates.test.ts` (Task 3).

---

### Task 1: Document profile contract and attribute validation

**Files:**
- Create: `src/domain/documentProfiles.ts`
- Create: `src/domain/documentProfiles.test.ts`
- Modify: `src/domain/models.ts:1-2` (add `DocumentProfileId`, `WorkspaceRole`), `src/domain/models.ts:18-35` (`LegalRecord` fields), `src/domain/models.ts:121-130` (`WorkspaceData.role`)

**Interfaces:**
- Consumes: `LegalKind` from `src/domain/models.ts`.
- Produces:
  - `type DocumentProfileId = "company_oss" | "vehicle" | "permit" | "contract" | "insurance" | "certificate" | "general"` (declared in `models.ts`).
  - `type WorkspaceRole = "owner" | "ga_operator" | "supervisor" | "finance" | "read_only"` (declared in `models.ts`).
  - `LegalRecord` gains `documentProfile: DocumentProfileId` and `attributes: Record<string, string>`.
  - `WorkspaceData` gains `role: WorkspaceRole`.
  - `interface DocumentProfileAttribute { key: string; label: string; maxLength: number; format?: "enum" | "date" | "year" | "money"; options?: readonly string[] }`
  - `interface DocumentProfile { id: DocumentProfileId; label: string; description: string; defaultType: LegalKind; allowedTypes: readonly LegalKind[]; attributes: readonly DocumentProfileAttribute[]; numberFallbackAttribute: string | null }`
  - `const DOCUMENT_PROFILES: readonly DocumentProfile[]`
  - `function getDocumentProfile(id: string): DocumentProfile`
  - `function isDocumentProfileId(value: unknown): value is DocumentProfileId`
  - `function validateDocumentAttributes(profile: DocumentProfileId, attributes: Record<string, unknown>): string[]` — empty array means valid.

- [ ] **Step 1: Write the failing profile test**

```ts
it("defines all seven profiles with their spec defaults", () => {
  expect(DOCUMENT_PROFILES.map((profile) => profile.id)).toEqual([
    "company_oss", "vehicle", "permit", "contract", "insurance", "certificate", "general",
  ]);
  expect(getDocumentProfile("vehicle").defaultType).toBe("STNK");
  expect(getDocumentProfile("company_oss").numberFallbackAttribute).toBe("nib");
  expect(getDocumentProfile("insurance").numberFallbackAttribute).toBe("nomor_polis");
  expect(getDocumentProfile("certificate").numberFallbackAttribute).toBe("nomor_sertifikat");
  expect(getDocumentProfile("general").attributes).toEqual([]);
  expect(getDocumentProfile("permit").attributes.find((item) => item.key === "tingkat_risiko")?.options)
    .toEqual(["Usaha Mikro Kecil", "Rendah", "Menengah", "Tinggi"]);
  expect(getDocumentProfile("company_oss").attributes.find((item) => item.key === "alamat_perusahaan")?.maxLength).toBe(2000);
});
```

Also add these tests in the same file:

- `rejects unknown profile ids` — `expect(() => getDocumentProfile("lain")).toThrow("Profil dokumen tidak dikenal.")`.
- `reports attribute errors` — for `company_oss`: `{ nib: 123 }` returns `['atribut "nib" harus berupa teks']`; `{ kbli: "x".repeat(256) }` returns an error containing `kbli`; `{ tidak_ada: "x" }` returns an error containing `tidak_ada`; `general` with `{ a: "b" }` returns an error containing `tidak menerima atribut`.
- `accepts valid attributes` — `validateDocumentAttributes("vehicle", { tahun_pembuatan: "2024", nomor_rangka: "MH1" })` returns `[]`; `tahun_pembuatan: "1899"` returns an error.
- `money must be digits only` — `insurance` with `nilai_pertanggungan: "1.500.000"` errors; `"1500000"` passes; 19 digits errors.
- `dates and years` — `contract` with `tanggal_mulai_berlaku: "2026-02-30"` errors; `"2026-02-28"` passes.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/domain/documentProfiles.test.ts`
Expected: FAIL, cannot resolve `./documentProfiles`.

- [ ] **Step 3: Implement the profiles**

Values are fixed by spec Section 8 and must be copied exactly, including labels in Indonesian and the attribute order below.

| Profile | Label | Default type | Allowed types | Attributes (key, label, format/max) | Fallback |
|---|---|---|---|---|---|
| `company_oss` | Perusahaan / OSS | `NIB` | `NIB`, `Surat`, `Lainnya` | `nib`, `kbli`, `tingkat_risiko` (enum, four options), `npwp`, `alamat_perusahaan` (2000) | `nib` |
| `vehicle` | Kendaraan / STNK | `STNK` | `STNK`, `Dokumen Kendaraan`, `Surat`, `Lainnya` | `nomor_rangka`, `nomor_mesin`, `alamat_pemilik` (2000), `jenis_kendaraan`, `merek_model`, `tahun_pembuatan` (year) | `null` |
| `permit` | Izin / Persetujuan | `Izin` | `Izin`, `Surat`, `Lainnya` | `jenis_izin`, `instansi_penerbit`, `kbli_terkait`, `tingkat_risiko` (enum), `ruang_lingkup_usaha` (2000), `wilayah` | `null` |
| `contract` | Kontrak | `Kontrak` | `Kontrak`, `Surat`, `Lainnya` | `pihak_pertama`, `pihak_kedua`, `nilai_kontrak` (money), `tanggal_mulai_berlaku` (date) | `null` |
| `insurance` | Asuransi | `Asuransi` | `Asuransi`, `Surat`, `Lainnya` | `nomor_polis`, `perusahaan_asuransi`, `objek_tertanggung`, `cakupan` (2000), `nilai_pertanggungan` (money) | `nomor_polis` |
| `certificate` | Sertifikat | `Surat` | `Surat`, `Lainnya` | `nomor_sertifikat`, `standar`, `penerbit`, `ruang_lingkup_sertifikasi` (2000) | `nomor_sertifikat` |
| `general` | Umum | `Lainnya` | all `LegalKind` | none | `null` |

Validation rules in `validateDocumentAttributes`: reject non-object, more than 16 keys, unknown keys, non-string values, and NUL; empty-string values are allowed; default text max 255; the long-text keys `alamat_perusahaan`, `alamat_pemilik`, `ruang_lingkup_usaha`, `cakupan`, and `ruang_lingkup_sertifikasi` max 2000 (spec Section 8); `date` must be a real `YYYY-MM-DD` date; `year` must be 1900-2999 as four digits; `money` must be 1-18 digits; `enum` must be one of `options`. Error messages contain the key name so the caller can prefix the row.

- [ ] **Step 4: Add the model fields**

Add the two types and fields listed in Interfaces. Do not change any existing field. Keep `LegalRecord` consumers compiling by updating only `mapLegal` later (Task 6).

- [ ] **Step 5: Run tests and typecheck**

Run: `npm test -- src/domain/documentProfiles.test.ts` — PASS.
Run: `npm run typecheck` — expect only errors about `LegalRecord` producers (fixed in Task 6). Do not fix them here.

---

### Task 2: CSV/XLSX parsing, row validation, renewal classification

**Files:**
- Create: `src/shared/lib/documentImport.ts`
- Create: `src/shared/lib/documentImport.test.ts`
- Modify: `package.json` (add `"exceljs": "4.4.0"`)

**Interfaces:**
- Consumes: `DOCUMENT_PROFILES`, `getDocumentProfile`, `validateDocumentAttributes`; `LegalKind`, `LegalRecord`, `DocumentProfileId`.
- Produces:
  - `const MAX_IMPORT_ROWS = 1000`, `const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024`.
  - `const CORE_IMPORT_COLUMNS = ["nama_dokumen", "jenis_dokumen", "nomor_dokumen", "pemilik", "entitas", "tanggal_terbit", "tanggal_berakhir", "catatan", "status_arsip"] as const`
  - `type ImportExistingDocument = Pick<LegalRecord, "id" | "name" | "kind" | "number" | "vehicleNumber" | "expiresAt" | "archivedAt">`
  - `interface ImportDocumentInput { document_type: LegalKind; name: string; number: string; vehicle_number: string; owner_name: string; entity_name: string; issued_at: string | null; expires_at: string | null; notes: string; is_archived: boolean; attributes: Record<string, string> }`
  - `interface ImportRowResult { lineNumber: number; input: ImportDocumentInput | null; errors: string[]; warnings: string[]; renewalTargetId: string | null; renewalTargetName: string | null; previousExpiry: string | null }`
  - `interface ImportPreview { rows: ImportRowResult[]; errorCount: number; renewalCount: number; warningCount: number; canImport: boolean }`
  - `function parseCsv(text: string): string[][]`
  - `function parseImportFile(fileName: string, bytes: ArrayBuffer): Promise<string[][]>` — CSV text or first worksheet of XLSX; rejects formula cells.
  - `function classifyImportRows(table: string[][], profile: DocumentProfileId, existing: ImportExistingDocument[]): ImportPreview`
  - `function normalizeIdentity(kind: string, number: string, vehicleNumber: string): string`

- [ ] **Step 1: Install the XLSX library**

Run: `npm install exceljs@4.4.0`
Expected: `package.json` and the lockfile gain `exceljs`; no other dependency changes.

- [ ] **Step 2: Write the failing parsing tests**

```ts
it("parses BOM, quotes, CRLF, and embedded newlines", () => {
  const csv = "\uFEFFnama_dokumen,catatan\r\n\"STNK, Operasional\",\"baris 1\nbaris 2\"\r\n";
  expect(parseCsv(csv)).toEqual([
    ["nama_dokumen", "catatan"],
    ["STNK, Operasional", "baris 1\nbaris 2"],
  ]);
});

it("keeps text numbers and rejects formula cells in XLSX", async () => {
  // Build with exceljs in the test: A1 header, A2 "00123" as text, B2 formula.
  await expect(parseImportFile("x.xlsx", buffer)).rejects.toThrow("Sel formula tidak didukung");
});
```

Add these tests in the same file:

- `rejects missing, duplicate, and unknown headers` — table without `nama_dokumen`, header repeated twice, header `nomor_polisi` → error containing `kolom` and the header name.
- `rejects invalid rows` — one `it` per rule: empty `nama_dokumen`; both `pemilik` and `entitas` empty; `tanggal_terbit = 2024-13-01`; `tanggal_berakhir` before `tanggal_terbit`; `status_arsip = Selesai`; `jenis_dokumen` outside `allowedTypes`; a 256-character `nama_dokumen`; 4001-character `catatan`; a NUL in `catatan`; unknown attribute column for the profile; `tahun_pembuatan = 1899`; `nilai_kontrak = 1.500.000`; 1001 data rows → `Jumlah baris melebihi batas 1.000.`.
- `applies number fallback and rejects conflicts` — `company_oss` with empty `nomor_dokumen` and `nib = 9120001234567` produces `number === "9120001234567"`; `nomor_dokumen = 111` with `nib = 222` errors containing `NIB`; `insurance`/`certificate` behave the same with their keys.
- `maps vehicle number to the generic column` — `vehicle` row with `nomor_kendaraan = B 1234 XYZ` produces `vehicle_number` and no `nomor_kendaraan` attribute.
- `rejects duplicate identity inside the file` — rows 2 and 5 with `B 1234 XYZ` / `B1234xyz` → row 5 error `duplikat identitas dengan baris 2`.
- `classifies renewal, new, and error rows` (fixture doc: `{ id: "d1", name: "STNK Operasional", kind: "STNK", number: "B 1234 XYZ", vehicleNumber: "B 1234 XYZ", expiresAt: "2027-03-31", archivedAt: null }`):
  - expiry `2028-03-30` → no errors, `renewalTargetId === "d1"`, `previousExpiry === "2027-03-31"`, warning contains `akan diperpanjang`.
  - expiry `2027-03-31` → error contains `tanggal berakhir baru harus setelah`.
  - expiry empty → no error, warning contains `isi tanggal berakhir baru`, target `null`.
  - same identity with `status_arsip = Arsip` → no error, warning contains `baris arsip`, target `null`.
  - archived-only fixture → warning contains `dokumen arsip`, target `null`.
  - two active fixtures with the same identity → error contains `2 dokumen aktif`.
  - unknown identity → no errors, no warnings, target `null`.
- `builds a payload shape the RPC accepts` — `classifyImportRows(...).rows[0].input` has exactly the 11 keys in `ImportDocumentInput` and no id, timestamps, user, or service fields.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npm test -- src/shared/lib/documentImport.test.ts`
Expected: FAIL, cannot resolve `./documentImport`.

- [ ] **Step 4: Implement the module**

Implementation decisions fixed here:
- Header rules: trim, exact, unique; required set = `CORE_IMPORT_COLUMNS` plus `nomor_kendaraan` only for `vehicle`, plus that profile's attribute keys; any other column is an error.
- CSV: a small state machine handling `"` doubling, commas, CRLF, LF, embedded newlines, and a leading BOM. All-empty rows are skipped.
- XLSX: `const { default: ExcelJS } = await import("exceljs")`, `workbook.xlsx.load(bytes)`, first worksheet only, skip rows whose cells are all empty. A cell with `.formula` or `.type === ExcelJS.ValueType.Formula` throws `Sel formula tidak didukung.`. `Date` values become `YYYY-MM-DD` using UTC parts; numbers become `String(value)` in text columns; `richText` is joined; booleans/errors throw `Tipe sel tidak didukung.`; objects throw. Text cells keep leading zeros.
- Dates: accept `YYYY-MM-DD` only after trim; reject timestamps; validate real calendar dates with the existing helper style in `src/domain/dates.ts` (do not change that file).
- Values: trim every cell; reject `\u0000`; empty string becomes `""` or `null` for the two date fields.
- `classifyImportRows` must produce Indonesian messages exactly like the mockup: `identitas cocok dengan N dokumen aktif; perpanjang manual dari detail dokumen`, `akan diperpanjang: "<name>" <old> → <new>` (use `formatDate`), `tanggal berakhir baru harus setelah <old> milik dokumen aktif "<name>"`, `nomor sama dengan dokumen aktif "<name>"; baris arsip akan ditambahkan sebagai riwayat`, `identitas sama dengan dokumen aktif "<name>"; isi tanggal berakhir baru untuk memperpanjang`, `nomor sama dengan dokumen arsip "<name>"`, `duplikat identitas dengan baris N di file yang sama`.
- Error/warning counts, `warningCount` excludes renewal warnings only if you also count renewals separately — pin: `renewalCount` counts rows with `renewalTargetId`; `warningCount` counts rows whose `warnings.length > 0 && renewalTargetId === null`; `errorCount` counts rows with errors; `canImport = errorCount === 0 && rows.length > 0`.
- Never send user fields, IDs, timestamps, or tokens in the payload.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- src/shared/lib/documentImport.test.ts`
Expected: PASS, no skipped tests.

---

### Task 3: CSV and XLSX template generation

**Files:**
- Create: `src/shared/lib/documentImportTemplates.ts`
- Create: `src/shared/lib/documentImportTemplates.test.ts`

**Interfaces:**
- Consumes: `DocumentProfile`, `CORE_IMPORT_COLUMNS` (from Task 2).
- Produces:
  - `function templateHeaders(profile: DocumentProfile): string[]` — core columns in order, `nomor_kendaraan` after `nomor_dokumen` for `vehicle`, then attribute keys; `status_arsip` stays after `catatan`.
  - `function buildProfileCsvTemplate(profile: DocumentProfile): string` — `\uFEFF` + one header line + CRLF.
  - `function templateFileName(profile: DocumentProfile, extension: "csv" | "xlsx"): string` — `gahub-impor-<id>.csv`.
  - `async function buildProfileXlsxTemplate(profile: DocumentProfile): Promise<Blob>` — sheet `Data` with the header row and a `Panduan` sheet with `Kolom | Wajib | Keterangan`.

- [ ] **Step 1: Write the failing template test**

```ts
it("writes the CSV header in the fixed order with BOM", () => {
  const csv = buildProfileCsvTemplate(getDocumentProfile("vehicle"));
  expect(csv.startsWith("\uFEFFnama_dokumen,jenis_dokumen,nomor_dokumen,nomor_kendaraan,pemilik,entitas,tanggal_terbit,tanggal_berakhir,catatan,status_arsip,")).toBe(true);
  expect(csv.trimEnd().split(",")).toHaveLength(16);
});
```

Also:

- `xlsx has two sheets and text-formatted identity columns` — load the blob with exceljs; `workbook.worksheets.map((sheet) => sheet.name)` equals `["Data", "Panduan"]`; `worksheet.getRow(1).values.slice(1)` equals `templateHeaders(profile)`; `worksheet.getColumn(positionOf("nomor_dokumen")).numFmt === "@"` and the same for both date columns; every guidance row has three non-empty cells.
- `csv template has no example data rows` — line count equals 2 (header + trailing newline handling decided by implementation; assert exactly one non-empty line).

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- src/shared/lib/documentImportTemplates.test.ts`
Expected: FAIL, cannot resolve `./documentImportTemplates`.

- [ ] **Step 3: Implement**

Dynamic-import exceljs inside `buildProfileXlsxTemplate`. Set `column.numFmt = "@"` for identity, date, and money columns; write headers bold; widths 24; freeze row 1. The guidance sheet explains: `Tanggal memakai format YYYY-MM-DD`, `Nomor identitas disimpan sebagai teks`, `Nilai uang berupa digit tanpa pemisah`, `Baris dengan identitas dan tanggal berakhir lebih baru akan memperpanjang dokumen aktif yang cocok`, `Kosongkan status_arsip untuk dokumen aktif`.

- [ ] **Step 4: Run to verify pass**

Run: `npm test -- src/shared/lib/documentImportTemplates.test.ts`
Expected: PASS.

---

### Task 4: Backup v3 with document profile and attributes

**Files:**
- Modify: `src/shared/lib/backup.ts` (version constant at line 3, `BackupDocumentRecord` at 53-70, `WorkspaceBackup` at 180-196, `DOCUMENT_KEYS` at 406, `validateDocument` at 460-480, `validateWorkspaceBackup` at 731-782, `parseWorkspaceBackup` at 784-794, `createRestorePayload` at 838-865)
- Modify: `src/shared/lib/backup.test.ts` (fixture at 30-... and the 19 existing `it` cases)
- Modify: `src/features/settings/SettingsPage.tsx:118, 234, 258` (v2 copy)

**Interfaces:**
- Consumes: `DocumentProfileId`, `isDocumentProfileId`, `validateDocumentAttributes`.
- Produces: `BACKUP_FORMAT_VERSION = 3`; `BackupDocumentRecord` gains `document_profile: DocumentProfileId` and `attributes: Record<string, string>`; `validateWorkspaceBackup` accepts v2 and normalizes it to the canonical v3 shape; `parseWorkspaceBackup` returns the canonical v3 type; `createRestorePayload` keeps both fields and emits `backupVersion: 3`.

- [ ] **Step 1: Update the fixture to v3 and add compatibility tests**

Change `fixture.backupVersion` to `3` and add to its one record `document_profile: "vehicle", attributes: { nomor_rangka: "MH1", tahun_pembuatan: "2024" }`. Then add:

```ts
it("normalizes a v2 backup to general profile and empty attributes", () => {
  const legacy = structuredClone(fixture) as Record<string, unknown>;
  legacy.backupVersion = 2;
  const records = legacy.records as Array<Record<string, unknown>>;
  delete records[0].document_profile;
  delete records[0].attributes;
  const parsed = validateWorkspaceBackup(legacy);
  expect(parsed.backupVersion).toBe(3);
  expect(parsed.records[0].document_profile).toBe("general");
  expect(parsed.records[0].attributes).toEqual({});
});

it("rejects an invalid profile or non-string attribute in v3", () => {
  const badProfile = structuredClone(fixture);
  (badProfile.records[0] as { document_profile: string }).document_profile = "lain";
  expect(() => validateWorkspaceBackup(badProfile)).toThrow(/document_profile/);
  const badValue = structuredClone(fixture);
  (badValue.records[0].attributes as Record<string, unknown>).tahun_pembuatan = 2024;
  expect(() => validateWorkspaceBackup(badValue)).toThrow(/attributes/);
});
```

Also add: `v3 record without the new keys is rejected`; `restore payload keeps profile and attributes` (assert `payload.records[0].document_profile` and `payload.backupVersion === 3`); `v2 restore payload uses defaults` (normalized v2 input produces `general`/`{}`). Keep all 19 existing tests passing with only fixture-shape edits.

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- src/shared/lib/backup.test.ts`
Expected: FAIL on `backupVersion` (fixture says 3, code says 2) and on the new tests.

- [ ] **Step 3: Implement version 2/3 validation and normalization**

Implementation outline fixed here: read `backupVersion` first; if `2`, validate the envelope and records with a v2 key list (the current `DOCUMENT_KEYS`), then build a copy whose records add `document_profile: "general", attributes: {}` and `backupVersion: 3`, and re-enter the strict v3 path with that copy. If `3`, require the v3 key list including the two new keys and validate the profile with `isDocumentProfileId` and the attributes with `validateDocumentAttributes` (prefix errors with the row path, e.g. `records[0].attributes`). Any other version is an error naming 2 or 3. Never mutate the caller's object.

- [ ] **Step 4: Update the Settings copy**

`SettingsPage.tsx:118` message becomes `"Backup v3 selesai: " + payload.binaries.length + ...`; line 234 `Backup JSON v2 berisi` becomes `Backup JSON v3 berisi`; line 258 success check becomes `backupMessage.startsWith("Backup v3 selesai")`. Change the download file name only if it contains a version (it does not).

- [ ] **Step 5: Run tests and typecheck**

Run: `npm test -- src/shared/lib/backup.test.ts` — PASS.
Run: `npm run typecheck` — only the `LegalRecord` producer errors from Task 1 remain.

---

### Task 5: Migration, import RPC, renewal history note, restore v2/v3

**Files:**
- Create: `supabase/migrations/<timestamp>_document_profiles_and_import.sql` (create with `supabase migration new document_profiles_and_import`; never invent the timestamp)
- Create: `supabase/tests/document_import.test.sql`
- Create: `supabase/tests/document_import_restore.test.sql`

**Interfaces:**
- Consumes: existing `public.is_workspace_member`, `public.has_workspace_role`, `public.record_document_renewal`, `public.restore_workspace_backup`.
- Produces: columns `document_profile`/`attributes`; `gahub_internal.validate_document_attributes(text, jsonb) returns boolean`; `public.import_documents(p_workspace_id uuid, p_document_profile text, p_documents jsonb) returns jsonb` yielding `{"inserted": n, "renewed": m}`; restore accepting `backupVersion` 2 and 3 (or 2/3/4 under the Global Constraints branch).

- [ ] **Step 1: Write the failing pgTAP import test**

Use this setup pattern, then the assertions below it.

```sql
begin;
select plan(20);

create temporary table ids (name text primary key, id uuid);
insert into ids values
  ('owner', '11111111-1111-4111-8111-111111111111'),
  ('viewer', '22222222-2222-4222-8222-222222222222'),
  ('nonmember', '44444444-4444-4444-8444-444444444444'),
  ('workspace', '33333333-3333-4333-8333-333333333333');

set local session_replication_role = replica;
insert into auth.users (id, instance_id, aud, role, email) values
  ((select id from ids where name = 'owner'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test.local'),
  ((select id from ids where name = 'viewer'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'viewer@test.local'),
  ((select id from ids where name = 'nonmember'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@test.local');
insert into public.workspaces (id, name, timezone, settings) values
  ((select id from ids where name = 'workspace'), 'Test GA', 'Asia/Jakarta', '{"unitName":"GA","signatoryTitle":"GA","address":"","theme":"light"}');
insert into public.workspace_members (workspace_id, user_id, role, status) values
  ((select id from ids where name = 'workspace'), (select id from ids where name = 'owner'), 'owner', 'active'),
  ((select id from ids where name = 'workspace'), (select id from ids where name = 'viewer'), 'read_only', 'active');
set local session_replication_role = origin;

create or replace function pg_temp.as_user(target uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', target, 'role', 'authenticated')::text, true);
end $$;

select ok(
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'document_records'
            and column_name = 'document_profile' and column_default = '''general''::text'),
  'document_profile exists with a general default'
);
select ok(
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'document_records'
            and column_name = 'attributes' and column_default = '''{}''::jsonb'),
  'attributes exists with an empty object default'
);
select ok(
  exists (select 1 from pg_constraint
          where conrelid = 'public.document_records'::regclass
            and conname = 'document_records_document_profile_check'),
  'profile check constraint exists'
);
select ok(
  exists (select 1 from pg_constraint
          where conrelid = 'public.document_records'::regclass
            and conname = 'document_records_attributes_check'),
  'attributes validator is enforced by a check constraint'
);
select ok(
  not has_schema_privilege('anon', 'gahub_internal', 'USAGE')
  and has_schema_privilege('authenticated', 'gahub_internal', 'USAGE'),
  'attribute validator schema is internal but usable by authenticated DML'
);
select ok(
  has_function_privilege('authenticated', 'public.import_documents(uuid,text,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.import_documents(uuid,text,jsonb)', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.import_documents(uuid,text,jsonb)', 'EXECUTE'),
  'import RPC is callable only by authenticated users'
);

set local role authenticated;
select pg_temp.as_user((select id from ids where name = 'viewer'));
select throws_ok(
  $$select public.import_documents('33333333-3333-4333-8333-333333333333', 'general', '[{"document_type":"Surat","name":"X","number":"","vehicle_number":"","owner_name":"X","entity_name":"","issued_at":null,"expires_at":null,"notes":"","is_archived":false,"attributes":{}}]'::jsonb)$$,
  '42501', null, 'read-only members cannot import'
);
reset role;
```

- [ ] **Step 2: Add the remaining assertions to reach `plan(20)`**

Write these after the blocks above, using the same `as_user` pattern for owner calls:

1. Owner imports two valid `general` rows → result `inserted = 2`, `renewed = 0` (one `ok` comparing the JSON fields).
2. Exactly one `audit_logs` row exists for the workspace with `action = 'Mengimpor dokumen'` and metadata `source = 'document_import'`, `profile = 'general'`, `importedCount = 2`.
3. A renewal call for one of those rows (same identity, newer `expires_at`) → `inserted = 0`, `renewed = 1`.
4. After renewal, `name`, `owner_name`, `entity_name`, `document_profile`, and `attributes` of the target equal their pre-renewal values, and `expires_at` equals the new date.
5. `renewal_history` has exactly one row for the target with `previous_expiry` = old date, `new_expiry` = new date, and note `Diperpanjang melalui impor dokumen.`
6. Viewer call → `42501` (the example above).
7. Non-member call → `42501`.
8. Owner calling with a random workspace UUID → `42501`.
9. Equal or older expiry → `22023`.
10. After that rejection, `document_records` count equals the count before the call.
11. Two rows with the same identity in one batch → `22023`.
12. A row with `is_archived = true` whose identity matches nothing → stored with `archived_at is not null`.
13. `attributes = '{"tidak_ada":"x"}'` on a `general` row → `23514` (check constraint).
14. 1001 rows → `22023`.

For throw assertions, wrap each call as `set local role authenticated; select pg_temp.as_user(...); select throws_ok('<sql>', '<errcode>', null, '<description>'); reset role;` and count rows as postgres after `reset role` (postgres bypasses RLS).

Assertion budget: Step 1 contains 7 assertions (six `ok` checks plus the viewer `throws_ok`); the list above adds 13 more (items 1-5 and 7-14; item 6 is the Step 1 viewer assertion). Finish the file with `select * from finish();` then `rollback;`.

- [ ] **Step 3: Run to verify failure**

Run: `supabase start` (only if not already running), then `npm run supabase:test -- document_import`
Expected: FAIL, `import_documents` does not exist.

- [ ] **Step 4: Write the migration**

In this exact order:

1. `alter table public.document_records add column document_profile text not null default 'general', add column attributes jsonb not null default '{}'::jsonb;`
2. `alter table ... add constraint document_records_document_profile_check check (document_profile in ('company_oss','vehicle','permit','contract','insurance','certificate','general'));`
3. Create schema `gahub_internal`; `revoke all on schema gahub_internal from public, anon; grant usage on schema gahub_internal to authenticated, service_role;`
4. `gahub_internal.validate_document_attributes(p_profile text, p_attributes jsonb) returns boolean`, `immutable`, `security invoker`, `set search_path = ''`, implementing Task 1's rules in SQL (object type, 16-key cap, per-profile key sets, string values, no NUL, length caps, enum/date/year/money formats). Return false rather than raising. Revoke from public/anon; grant execute to authenticated and service_role.
5. Add the table check `check (gahub_internal.validate_document_attributes(document_profile, attributes))` as `document_records_attributes_check`.
6. Replace `public.record_document_renewal()` so the note is `coalesce(nullif(pg_catalog.current_setting('gahub.renewal_note', true), ''), 'Perubahan tanggal berlaku dicatat otomatis dari form dokumen.')`; keep the trigger, security, and behavior otherwise identical.
7. `public.import_documents(p_workspace_id uuid, p_document_profile text, p_documents jsonb) returns jsonb`, `security invoker`, `set search_path = ''`:
   - Require `auth.uid()`, membership, and role in (`owner`,`ga_operator`,`supervisor`) against `p_workspace_id`; raise `42501` otherwise.
   - Validate array length 1..1000, each row's exact 11 keys, types, lengths, NUL, dates/order, `is_archived` boolean, allowed types for the profile, and attributes via `gahub_internal.validate_document_attributes`; raise `22023` with a `Baris N:` prefix.
   - Resolve number fallback and conflict (`NIB`, `nomor polis`, `nomor sertifikat` differ from `number` after normalization → `22023`).
   - Reject duplicate identity inside the batch (`22023`).
   - Snapshot existing workspace documents (`id, document_type, number, vehicle_number, expires_at, archived_at`) once, before writing.
   - Classify and apply exactly the Global Constraints renewal rules. Renewal update sets only `expires_at`, `updated_by = auth.uid()`, `updated_at = pg_catalog.now()`; set `gahub.renewal_note` to `Diperpanjang melalui impor dokumen.` for that statement and clear it afterwards (`set_config('gahub.renewal_note','',true)`).
   - Insert new rows with `created_by`/`updated_by = auth.uid()`, server timestamps, `archived_at = case when is_archived then now() else null end`.
   - Write one audit row: action `Mengimpor dokumen`, entity `Dokumen`, metadata `{"source":"document_import","profile":p_profile,"importedCount":inserted,"renewedCount":renewed}`.
   - Return `jsonb_build_object('inserted', inserted, 'renewed', renewed)`.
   - `revoke all ... from public, anon, service_role; grant execute ... to authenticated;`
8. Replace `public.restore_workspace_backup(jsonb)`: accept `backupVersion` 2 or 3 (branch note applies), keep the same envelope keys, use the v2 records key list when the version is 2 and the v3 key list otherwise, and insert `case when v2 then 'general' else value->>'document_profile' end` / `case when v2 then '{}'::jsonb else value->'attributes' end`. Leave every other validation and insert unchanged, including `revoke`/`grant` lines.

- [ ] **Step 5: Write the restore pgTAP test**

In `document_import_restore.test.sql`, reuse the setup pattern from Step 1, then:
- A v2 payload (one record without the new keys, empty arrays elsewhere) restores: the stored row has `document_profile = 'general'` and `attributes = '{}'`.
- A v3 payload with `document_profile = 'insurance'` and `attributes = '{"nomor_polis":"POL-1"}'` stores both.
- A v3 payload with `document_profile = 'lain'` raises an error and no rows change (count before equals count after).
- A v3 payload with a non-string attribute value raises an error.
- Assert `has_function_privilege` for `restore_workspace_backup` is unchanged.

- [ ] **Step 6: Run the database tests**

Run: `npm run supabase:test`
Expected: all existing and new tests PASS. If a test reveals a migration defect, fix the migration and rerun; do not weaken the assertion.

---

### Task 6: Provider, context, and role wiring

**Files:**
- Modify: `src/domain/models.ts` (already from Task 1), `src/app/WorkspaceContext.ts:15-39`
- Modify: `src/app/WorkspaceProvider.tsx:73-93` (`mapLegal`), `src/app/WorkspaceProvider.tsx:239-309` (`refresh`), `src/app/WorkspaceProvider.tsx:283-300` (`nextData`), new `importDocuments` near the legal mutations at 501-560
- Test: `src/shared/lib/documentImport.test.ts` already covers payload shape; this task relies on typecheck plus the Task 8 browser scenario because the provider has no test harness.

**Interfaces:**
- Consumes: `DocumentImportInput` (renamed conceptually to a request), `DocumentProfileId`, `WorkspaceRole`.
- Produces:
  - `interface DocumentImportRequest { profile: DocumentProfileId; rows: ImportDocumentInput[] }`
  - `interface DocumentImportResult { inserted: number; renewed: number }`
  - Context method `importDocuments: (request: DocumentImportRequest) => Promise<DocumentImportResult>`.

- [ ] **Step 1: Add mapping and role**

`mapLegal` adds `documentProfile: isDocumentProfileId(row.document_profile) ? row.document_profile : "general"` and `attributes: mapAttributes(row.attributes)` where `mapAttributes` keeps only string values (local helper next to `asString`). `refresh` sets `role: membership.role as WorkspaceRole` in `nextData`. Do not add a second membership query.

- [ ] **Step 2: Implement `importDocuments`**

Validate `rows.length` 1..1000 client-side (`Jumlah baris harus antara 1 dan 1.000.`), then:

```ts
const { data: result, error: rpcError } = await supabase.rpc("import_documents", {
  p_workspace_id: workspaceId,
  p_document_profile: request.profile,
  p_documents: request.rows,
});
if (rpcError) throw rpcError;
await refresh();
return { inserted: Number(result?.inserted ?? 0), renewed: Number(result?.renewed ?? 0) };
```

Use `requireSingleActiveWorkspace` like `createLegalRecord` does. Do not call `addActivity` (the RPC writes the audit). Because `refresh` replaces `legalRecords`, `createReminderEvents` gets a new identity and `ReminderProvider` reconciles reminders for the new expiry automatically; do not add a manual reminder call.

- [ ] **Step 3: Expose it and typecheck**

Add `importDocuments` to the context interface, the provider's `useMemo` value, and its dependency list. Run `npm run typecheck`; expected: PASS. Run `npm run lint`.

---

### Task 7: Import dialog, legal page integration, and attribute display

**Files:**
- Create: `src/features/legal/DocumentImportDialog.tsx`
- Modify: `src/features/legal/LegalPage.tsx:44-49, 190-195, 272-291`
- Modify: `src/features/settings/SettingsPage.tsx:169-184` (`exportDocumentsCsv` gains `kelompok_dokumen`, `atribut_json`)
- Modify: `src/App.css` (import dialog, profile grid, preview table, attribute list, using existing tokens)

**Interfaces:**
- Consumes: `DOCUMENT_PROFILES`, `getDocumentProfile`, `parseImportFile`, `classifyImportRows`, template builders, `useWorkspace().importDocuments`, `data.role`.
- Produces: `<DocumentImportDialog existing={LegalRecord[]} onClose={() => void} onImported={(message: string) => void} />`.

- [ ] **Step 1: Build the dialog**

Three states: choose profile (cards from `DOCUMENT_PROFILES` with label, description, and two download buttons), preview, done. Details fixed here:
- File input accepts `.csv,.xlsx`; reject > 10 MB with `File melebihi batas 10 MB.`; on parse/show errors show `inline-error`.
- Preview header shows file name, profile label, and `N valid · N perpanjangan · N peringatan · N error`; when `errorCount > 0`, the import button is disabled and the copy says `Perbaiki file lalu pilih ulang.`
- When `renewalCount > 0`, show `notice notice-warning`: `N baris akan memperpanjang dokumen aktif. Tanggal berakhir diperbarui, riwayat perpanjangan tercatat, dan pengingat dijadwalkan ulang — bukan membuat nomor duplikat.`
- Table columns: `Baris`, `Nama`, `Nomor`, `Pemilik / Entitas`, `Berakhir`, `Status`, `Masalah`; status badge text `Error`, `Perpanjang`, `Peringatan`, `Baru` using existing badge tones (`danger`, `accent`/`renew`, `warning`, `success`).
- Import button label `Impor N dokumen`; while running `Mengimpor...`. On success call `onImported("N baru · N diperpanjang")`, show facts `N dokumen baru`, `N diperpanjang`, `1 audit batch`, `1 refresh`, and close via `Tutup`. On failure show the RPC message and keep the preview so the user can retry after fixing.
- Render every cell as React text; no `dangerouslySetInnerHTML`.

- [ ] **Step 2: Integrate into the legal page**

Show `Impor dokumen` (icon `UploadCloud`) next to `Tambah dokumen` only when `data.role` is `owner`, `ga_operator`, or `supervisor`. Keep it hidden for viewers. On import success, close the dialog and show the message through the existing `actionError`-style status area or a `notice`; do not refetch manually.

Add a `DETAIL KHUSUS` section in the detail modal, above `Riwayat perpanjangan`: profile label from `getDocumentProfile(detail.documentProfile).label`, then each attribute present in `detail.attributes` with its label, ordering by the profile definition; money formatted with `new Intl.NumberFormat("id-ID").format(Number(value))` prefixed `Rp `; date attributes through `formatDate`. If the document is `general` or has no attributes, render nothing.

- [ ] **Step 3: Extend the CSV export**

`exportDocumentsCsv` rows gain `kelompok_dokumen: record.documentProfile` and `atribut_json: JSON.stringify(record.attributes)` so no attribute is lost silently.

- [ ] **Step 4: Add CSS**

Only new classes scoped to the dialog and detail attributes; reuse `.panel`, `.field`, `.button`, `.table-wrap`, `.data-table`, `.status-badge`, `.notice`. Respect the existing light/dark tokens; no hard-coded colors.

- [ ] **Step 5: Verify build**

Run: `npm run typecheck`, `npm run lint`, `npm run build`
Expected: PASS. The exceljs chunk is separate from the main bundle (check the build output lists a chunk containing exceljs; if it is in the main bundle, move the exceljs import behind `await import(...)` inside the XLSX functions).

---

### Task 8: Full verification and browser golden path

**Files:** none (verification only).

- [ ] **Step 1: Run the full automated suite**

Run: `npm test`
Run: `npm run typecheck`
Run: `npm run lint`
Run: `npm run build`
Run: `npm run supabase:test`
Expected: all PASS. Report any pre-existing failure by name instead of hiding it.

- [ ] **Step 2: Run Supabase advisors for the new migration**

Run the local advisor equivalent available in this CLI (`supabase db advisors --local`, or the dashboard advisor after an approved hosted apply). Fix security or performance findings introduced by the new schema/functions. Do not apply hosted migrations without explicit approval.

- [ ] **Step 3: Browser golden path (local, dummy workspace)**

With `npm run dev` and a local Supabase, using the existing dummy account:
1. Open Legalitas, confirm `Impor dokumen` is visible for the owner and absent for a `read_only` account if one exists.
2. Download the CSV and XLSX templates for `vehicle`, `insurance`, and `general`; confirm headers, guidance sheet, and text-formatted columns.
3. Import a valid vehicle batch where one row has a newer expiry than an active document: preview shows `Perpanjang`, the warning names the target and old → new; after import, the list shows the new expiry, the document name/owner/attributes are unchanged, the detail shows one new history row with `Diperpanjang melalui impor dokumen.`, and `notification_events` has the old H- rows cancelled and new offsets planned.
4. Import a row with an older expiry: the whole batch fails, the error names the row and the active document, and no row is stored.
5. Import a row whose number matches an active document and another row with the same identity in the same file: the second row is an error and nothing is stored.
6. Import an archived row: it appears under `Arsip`, not in the active list.
7. Check the network panel: exactly one `import_documents` RPC and one data refresh per successful import, and no `document_records` insert loop.
8. Export backup, clear a value, restore the file: the profile and attributes come back. Restore an old v2 file: documents come back with profile `general` and no attributes.
9. Confirm the console has no errors and the dialog is usable at 390px width.

- [ ] **Step 4: Stop and report**

Do not commit (no git repository). Record the results, the local migration name, and any deferred item (hosted apply, SMTP, VAPID) in the report.

---

## Self-Review Notes

- Spec coverage: profiles (Task 1), parsing/validation/duplicates (Task 2), templates (Task 3), backup (Task 4), migration/RPC/restore (Task 5), mapping/provider/role (Task 6), UI/detail/CSV export (Task 7), verification (Task 8).
- Renewal rules live in Global Constraints, Task 2 (preview), and Task 5 (enforcement); the mockup is the visual reference only.
- Type names are consistent across tasks: `DocumentProfileId`, `ImportDocumentInput`, `ImportRowResult`, `ImportPreview`, `DocumentImportRequest`, `DocumentImportResult`, `validateDocumentAttributes`.
- Backup version: v3 on the current repository, with the explicit v4 branch if Inventory ships first.