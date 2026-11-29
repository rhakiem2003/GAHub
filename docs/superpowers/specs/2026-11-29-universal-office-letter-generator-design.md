# Universal Office Letter Generator Design

**Date:** 2026-11-29
**Status:** Ready for approval
**Decision:** Built-in template catalogue with optional workspace DOCX overrides

## Intent

Turn GAHub's SIK-specific document generator into a reusable office-letter generator. Users should be able to choose a common Indonesian office document, complete only the fields relevant to that document, preview a real DOCX, and save it to private history without uploading a template first. No default user-facing copy, field, filename, or workflow may require SIK terminology.

## Goals

- Provide 24 useful built-in office-document templates across routine correspondence, instructions, decisions, requests, meetings, and disposition.
- Use one common data core with template-specific fields, paragraphs, and optional tables.
- Generate valid A4 DOCX files entirely in the browser with the existing `docx` dependency.
- Preserve DOCX preview, browser print/Save as PDF, private output storage, and re-download history.
- Allow a workspace owner to upload a custom DOCX for an individual template type while keeping all other built-in templates available.
- Keep existing generated documents re-downloadable and custom template versions downloadable from Settings.
- Remove SIK-specific wording from the generator, dashboard shortcut, and settings UI.
- Preserve legacy rows/files in place without silently converting their business-specific values into the generic forms.

## Non-goals

- This is not a claim that every government or company regulation has been reproduced. The catalogue is a broad generic starting set, not a set of official legal forms.
- No AI writing, e-signature, digital certificate, mail merge, email delivery, or server-side PDF conversion.
- No redesign of legal-document import, inventory, reminders, authentication, or Supabase RLS.
- No automatic remote migration, production deployment, or modification of another project.
- No requirement to use goods rows for letters that do not need them.

## Current State and Constraints

- `DocumentGeneratorPage.tsx` hard-codes Surat Pengantar SIK fields, filename, template loading, validation, and history defaults.
- `docxTemplate.ts` patches a private DOCX using SIK-specific tags and a goods-table loop.
- `WorkspaceProvider.tsx` loads and uploads only the active `surat-pengantar-sik` template.
- `WorkspaceData.template` represents only one active template.
- The `document_templates` table already supports multiple `template_key` values and versions per workspace. No schema change is required.
- The `generated_documents` table already stores `template_key`, version, input snapshot, filename, and private output path.
- Existing preview hardening, private Storage bucket, signed URLs, A4 print CSS, and browser-based DOCX rendering should be reused.

## Approaches Considered

1. **Built-in catalogue plus per-type custom DOCX override — selected.**
   - Works immediately without an upload.
   - Supports the broadest document set with one shared generator.
   - Keeps custom letterheads available where needed.
   - More catalogue and form-schema work than a single fixed form, but avoids fragile conditional DOCX logic.
2. **One master DOCX with conditional sections.**
   - One custom file could cover all types.
   - Rejected because Word conditionals, optional tables, and 24 layouts are harder to maintain and preview reliably.
3. **Upload-only template library.**
   - Maximum format control.
   - Rejected because it does not satisfy the request for a universal catalogue available inside GAHub.

## Template Catalogue

The initial catalogue contains 24 definitions. Keys are stable English slugs; display names and generated wording are Indonesian.

### Correspondence and administration

1. `surat-dinas` — Surat Dinas
2. `surat-undangan` — Surat Undangan
3. `surat-permohonan` — Surat Permohonan
4. `surat-pemberitahuan` — Surat Pemberitahuan
5. `surat-pengumuman` — Surat Pengumuman
6. `surat-penawaran` — Surat Penawaran
7. `surat-pesanan` — Surat Pesanan
8. `surat-keterangan` — Surat Keterangan
9. `surat-pengantar` — Surat Pengantar
10. `surat-balasan` — Surat Balasan
11. `surat-permintaan-data` — Surat Permintaan Data
12. `surat-edaran` — Surat Edaran

### Instructions, assignments, and decisions

13. `surat-keputusan` — Surat Keputusan
14. `surat-perintah` — Surat Perintah
15. `surat-penugasan` — Surat Penugasan
16. `surat-tugas` — Surat Tugas
17. `surat-kuasa` — Surat Kuasa
18. `surat-pernyataan` — Surat Pernyataan
19. `surat-rekomendasi` — Surat Rekomendasi
20. `surat-pengaduan` — Surat Pengaduan

### Internal notes and records

21. `nota-dinas` — Nota Dinas
22. `memorandum` — Memorandum
23. `berita-acara` — Berita Acara
24. `lembar-disposisi` — Lembar Disposisi

## Information Architecture

The generator page has three areas:

```text
Generator Surat
[Search] [Category]

01  PILIH JENIS SURAT
[Template cards, selected state, "Bawaan" or "DOCX kantor vN"]

02  LENGKAPI DATA
[Common fields]
[Fields specific to the selected type]
[Body editor]
[Optional attachment / table / event / assignment blocks]
[Output filename]

03  PRATINJAU
[Real DOCX preview]
[Update preview] [Unduh DOCX] [Cetak / Save as PDF]

RIWAYAT DOKUMEN
[Template name] [Filename] [Created] [Version] [Re-download]
```

Template search and category filtering affect only the catalogue, not saved history. The preview remains stale whenever the selected key, relevant input, filename-independent form data, or custom template version changes.

## Domain Model

Create a pure catalogue module with a discriminated field and layout schema.

```ts
type OfficeLetterCategory = "Korespondensi" | "Instruksi & Keputusan" | "Catatan Internal";
type OfficeLetterFieldType = "text" | "textarea" | "date" | "time" | "select";
type OfficeLetterLayout =
  | "letter"
  | "instruction"
  | "assignment"
  | "authorization"
  | "statement"
  | "memo"
  | "record"
  | "disposition";

interface OfficeLetterFieldDefinition {
  key: string;
  label: string;
  type: OfficeLetterFieldType;
  required?: boolean;
  placeholder?: string;
  help?: string;
  fullWidth?: boolean;
  options?: string[];
}

interface OfficeLetterItemValues {
  name: string;
  unit: string;
  quantity: string;
  notes: string;
}

interface OfficeLetterFormValues {
  letterNumber: string;
  date: string;
  place: string;
  recipient: string;
  recipientAddress: string;
  subject: string;
  salutation: string;
  body: string;
  attachmentLabel: string;
  cc: string;
  signatoryName: string;
  signatoryTitle: string;
  details: Record<string, string>;
  items: OfficeLetterItemValues[];
}

interface OfficeLetterTemplateDefinition {
  key: string;
  name: string;
  category: OfficeLetterCategory;
  layout: OfficeLetterLayout;
  description: string;
  commonFields: OfficeLetterFieldDefinition[];
  specificFields: OfficeLetterFieldDefinition[];
  itemsMode?: "optional" | "required";
  supportsAttachment: boolean;
  supportsCc: boolean;
  defaultSalutation?: string;
  defaultBody(values: OfficeLetterFormValues): string;
  defaultDetails?(values: OfficeLetterFormValues): Record<string, string>;
}
```

All form values are strings while editing. `items` is a separate repeated-row array; selecting a new template starts it empty unless `itemsMode` is set. Date/time values remain ISO or `HH:mm` until rendering.

### Shared field dictionary

The matrix below marks required fields with `*`. A field not shown for a template is not rendered or persisted for that template.

| Key | Label | Type |
| --- | --- | --- |
| `letterNumber` | Nomor surat | text |
| `date` | Tanggal surat | date |
| `place` | Tempat surat | text |
| `recipient` | Penerima / instansi tujuan | text |
| `recipientAddress` | Alamat penerima | textarea |
| `subject` | Perihal | text |
| `salutation` | Salam pembuka | text |
| `body` | Isi / catatan tambahan | textarea |
| `attachmentLabel` | Lampiran | text |
| `cc` | Tembusan | textarea |
| `signatoryName` | Nama penandatangan dokumen | text |
| `signatoryTitle` | Jabatan penandatangan dokumen | text |

The two signatory fields are optional overrides. Their help text says that blank values use Pengaturan. The actual fallback is defined under “Signatory resolution” below.

### Per-template field and layout matrix

Specific field keys in the matrix use these labels:

| Field group | Keys and labels |
| --- | --- |
| Event | `eventName` Kegiatan; `eventDate` Tanggal kegiatan; `startTime` Waktu mulai; `endTime` Waktu selesai; `eventPlace` Tempat kegiatan; `confirmationDeadline` Batas konfirmasi |
| Contact | `contactName` Narahubung; `contactDetail` Kontak / detail narahubung |
| Request | `referenceNumber` Nomor surat referensi; `referenceDate` Tanggal surat referensi; `applicantName` Nama pemohon; `requestSummary` Ringkasan permohonan; `requestedDate` Tanggal yang dimohon; `requestedData` Data yang diminta; `dataPeriod` Periode data; `responseDeadline` Batas jawaban; `deliveryMethod` Metode pengiriman |
| Administration | `effectiveDate` Tanggal berlaku; `effectiveStartDate` Mulai berlaku; `effectiveEndDate` Akhir berlaku; `validUntil` Berlaku sampai; `informationSummary` Ringkasan informasi; `announcementScope` Cakupan pengumuman; `distributionScope` Cakupan edaran |
| Commercial | `paymentTerms` Ketentuan pembayaran; `deliveryTerms` Ketentuan pengiriman; `orderReference` Nomor referensi pesanan; `deliveryDate` Tanggal pengiriman; `deliveryAddress` Alamat pengiriman |
| Certification | `subjectName` Nama yang diketerangkan; `identityType` Jenis identitas (`KTP`, `SIM`, `Paspor`, `Lainnya`); `identityNumber` Nomor identitas; `issuedFor` Keperluan; `introducedPerson` Nama orang / pihak yang diperkenalkan; `destinationOffice` Instansi tujuan; `purpose` Keperluan pengantar; `responseSummary` Ringkasan balasan |
| Decision | `decidingAuthority` Pejabat / lembaga yang menetapkan; `considerations` Pertimbangan; `legalBasis` Dasar hukum / acuan; `decisionText` Putusan / ketentuan; `commandText` Isi perintah; `responsibleUnit` Unit penanggung jawab |
| Assignment | `assigneeName` Nama penerima tugas; `assigneeUnit` Unit penerima tugas; `assignmentDescription` Uraian tugas; `startDate` Tanggal mulai; `endDate` Tanggal selesai; `assignmentLocation` Tempat pelaksanaan; `reportTo` Melapor kepada; `deliverable` Hasil yang harus diserahkan; `assignmentNotes` Catatan pelaksanaan |
| Authority | `grantorName` Pemberi kuasa; `granteeName` Penerima kuasa; `authorityScope` Ruang lingkup kuasa; `validFrom` Mulai berlaku; `relatedDocument` Dokumen terkait; `authorityLimitations` Batasan kuasa |
| Statement | `declarantName` Nama pembuat pernyataan; `statementText` Isi pernyataan; `witnessName` Nama saksi; `witnessTitle` Jabatan / kedudukan saksi |
| Recommendation | `recommendedPerson` Nama pihak yang direkomendasikan; `recommendationFor` Tujuan rekomendasi; `qualifications` Pertimbangan / kualifikasi; `validUntil` Berlaku sampai |
| Complaint | `complainantName` Nama pelapor; `reportedParty` Pihak yang dilaporkan; `incidentDate` Tanggal kejadian; `incidentPlace` Tempat kejadian; `incidentDescription` Uraian kejadian; `requestedAction` Tindakan yang diminta |
| Internal note | `senderUnit` Unit pengirim; `recipientUnit` Unit penerima; `priority` Prioritas (`Biasa`, `Penting`, `Segera`) |
| Record | `participants` Peserta / pihak yang hadir; `eventStatement` Pernyataan / kesepakatan; `counterpartyName` Nama pihak kedua; `counterpartyTitle` Jabatan / kedudukan pihak kedua |
| Disposition | `receivedDate` Tanggal diterima; `incomingLetterDate` Tanggal surat masuk; `sender` Pengirim; `confidentiality` Tingkat kerahasiaan (`Umum`, `Terbatas`, `Rahasia`); `instruction` Instruksi (`Biasa`, `Selesaikan`, `Koordinasikan`, `Tindak Lanjuti`, `Arsipkan`, `Perhatikan`); `followUpTo` Penerima tindak lanjut; `followUpDeadline` Batas tindak lanjut; `dispositionNotes` Catatan disposisi |

| Key / name | Layout | Common fields | Specific required fields | Other supported blocks |
| --- | --- | --- | --- | --- |
| `surat-dinas` / Surat Dinas | `letter` | `letterNumber* date* place* recipient* recipientAddress subject* salutation body* signatoryName signatoryTitle attachmentLabel cc` | None | Lampiran, tembusan |
| `surat-undangan` / Surat Undangan | `letter` | Same common fields as Surat Dinas | `eventName* eventDate* eventPlace*` | `startTime`, `endTime`, `confirmationDeadline`, `contactName`, `contactDetail`, detail block, lampiran, tembusan |
| `surat-permohonan` / Surat Permohonan | `letter` | Same common fields as Surat Dinas | `applicantName* requestSummary*` | `referenceNumber`, `referenceDate`, `requestedDate`, contact, detail block, lampiran, tembusan |
| `surat-pemberitahuan` / Surat Pemberitahuan | `letter` | Same common fields as Surat Dinas | `effectiveDate* informationSummary*` | Contact, detail block, lampiran, tembusan |
| `surat-pengumuman` / Surat Pengumuman | `letter` | `letterNumber* date* place* recipient recipientAddress subject* salutation body* signatoryName signatoryTitle attachmentLabel cc` | `effectiveStartDate* announcementScope*` | `effectiveEndDate`, contact, detail block, lampiran, tembusan |
| `surat-penawaran` / Surat Penawaran | `letter` | Same common fields as Surat Dinas | `validUntil* deliveryTerms*` | `paymentTerms`, contact, required item table, lampiran, tembusan |
| `surat-pesanan` / Surat Pesanan | `letter` | Same common fields as Surat Dinas | `deliveryDate* deliveryAddress*` | `orderReference`, `paymentTerms`, `deliveryTerms`, contact, required item table, lampiran, tembusan |
| `surat-keterangan` / Surat Keterangan | `letter` | `letterNumber* date* place* recipient recipientAddress subject* salutation body* signatoryName signatoryTitle attachmentLabel` | `subjectName* issuedFor*` | `identityType`, `identityNumber`, `validUntil`, detail block, lampiran |
| `surat-pengantar` / Surat Pengantar | `letter` | Same common fields as Surat Dinas | `introducedPerson* purpose*` | `destinationOffice`, `validUntil`, optional item table, lampiran, tembusan |
| `surat-balasan` / Surat Balasan | `letter` | Same common fields as Surat Dinas | `referenceNumber* referenceDate* responseSummary*` | Detail block, lampiran, tembusan |
| `surat-permintaan-data` / Surat Permintaan Data | `letter` | Same common fields as Surat Dinas | `requestedData* responseDeadline*` | `dataPeriod`, `deliveryMethod`, contact, detail block, lampiran, tembusan |
| `surat-edaran` / Surat Edaran | `letter` | Same common fields as Surat Dinas | `effectiveDate* distributionScope*` | `contactName`, detail block, lampiran, tembusan |
| `surat-keputusan` / Surat Keputusan | `instruction` | `letterNumber* date* place* recipient subject* body signatoryName signatoryTitle attachmentLabel cc` | `decidingAuthority* legalBasis* decisionText* effectiveDate*` | `considerations`, `effectiveEndDate`, decision block, lampiran, tembusan |
| `surat-perintah` / Surat Perintah | `instruction` | Same common fields as Surat Keputusan | `decidingAuthority* legalBasis* commandText* effectiveDate*` | `responsibleUnit`, instruction block, lampiran, tembusan |
| `surat-penugasan` / Surat Penugasan | `assignment` | Same common fields as Surat Keputusan | `assigneeName* assignmentDescription* startDate* endDate* reportTo* deliverable*` | `assigneeUnit`, `assignmentLocation`, `assignmentNotes`, assignment table, lampiran, tembusan |
| `surat-tugas` / Surat Tugas | `assignment` | Same common fields as Surat Penugasan | `assigneeName* assignmentDescription* startDate* endDate* reportTo* deliverable*` | `assigneeUnit`, `assignmentLocation`, `assignmentNotes`, assignment table, lampiran, tembusan |
| `surat-kuasa` / Surat Kuasa | `authorization` | `letterNumber* date* place* subject* body signatoryName signatoryTitle attachmentLabel cc` | `grantorName* granteeName* authorityScope* validFrom* validUntil*` | `relatedDocument`, `authorityLimitations`, parties/scope block, lampiran, tembusan |
| `surat-pernyataan` / Surat Pernyataan | `statement` | `letterNumber* date* place* subject* body signatoryName signatoryTitle witnessName witnessTitle attachmentLabel` | `declarantName* statementText*` | `identityType`, `identityNumber`, optional witness block, lampiran |
| `surat-rekomendasi` / Surat Rekomendasi | `letter` | Same common fields as Surat Dinas | `recommendedPerson* recommendationFor* qualifications*` | `validUntil`, contact, detail block, lampiran, tembusan |
| `surat-pengaduan` / Surat Pengaduan | `letter` | Same common fields as Surat Dinas | `complainantName* reportedParty* incidentDate* incidentPlace* incidentDescription* requestedAction*` | Complaint detail block, lampiran, tembusan |
| `nota-dinas` / Nota Dinas | `memo` | `date* place subject* body* signatoryName signatoryTitle attachmentLabel cc` | `senderUnit* recipientUnit*` | `referenceNumber`, `priority`, memo header, lampiran, tembusan |
| `memorandum` / Memorandum | `memo` | Same common fields as Nota Dinas | `senderUnit* recipientUnit*` | `referenceNumber`, `priority`, `effectiveDate`, memo header, lampiran, tembusan |
| `berita-acara` / Berita Acara | `record` | `letterNumber* date* place* subject* body signatoryName signatoryTitle attachmentLabel` | `eventName* eventDate* eventPlace* participants* eventStatement* counterpartyName* counterpartyTitle*` | `startTime`, `endTime`, `witnessName`, `witnessTitle`, optional item table, dual signature block, lampiran |
| `lembar-disposisi` / Lembar Disposisi | `disposition` | `letterNumber* subject*` | `receivedDate* incomingLetterDate* sender* instruction* followUpTo*` | `confidentiality`, `followUpDeadline`, `dispositionNotes`, disposition table; no salutation, issued signature, lampiran, or tembusan |

“Same common fields” means the identical keys, labels, and required flags from the referenced row. `surat-penugasan` and `surat-tugas` deliberately share a layout but retain separate keys, names, and neutral default wording.

Template defaults provide neutral, editable Indonesian wording. They never insert a real company's regulation, official logo, SIK number, or a claim of legal validity.

### Workspace identity and signatory resolution

Company name, unit, and address always come from `WorkspaceSettings` (`name`, `unitName`, `address`). They are not repeated in each form.

For single-signature layouts, the resolved signatory is:

1. `signatoryName` / `signatoryTitle` entered on the document, when present.
2. Otherwise, the layout fallback below.
3. Otherwise, `settings.ownerName` / `settings.signatoryTitle`.

Layout fallbacks are `declarantName` + “Pembuat pernyataan” for `statement`, and `grantorName` + “Pemberi kuasa” for `authorization`. All other single-signature layouts use the workspace settings directly. `settings.ownerName` must contain an explicitly saved profile/workspace name: the provider's current email-prefix and literal `Owner` fallbacks are removed from both normal loading and backup mapping. If no non-empty name can be resolved, generation fails with an instruction to complete the document signatory or Pengaturan; no placeholder person is printed.

`record` uses two signature columns: the resolved single signatory on the left and required `counterpartyName` / `counterpartyTitle` on the right, with optional witness lines. `disposition` has no issued signature block.

## DOCX Generation

### Built-in templates

Use `docx` primitives to build an A4 document with:

- Company name, unit, and address from workspace settings.
- A restrained double-rule letterhead and document title.
- Letter number and place/date block.
- Recipient and subject.
- Salutation, user-editable body paragraphs, and template-specific detail/table blocks.
- Optional attachment and carbon-copy labels.
- Right-aligned signature block with workspace signatory and title.
- Page numbering only where it helps multi-page records.
- Times New Roman body text, consistent spacing, and A4 margins.

The document must remain editable in Word. Preview uses the generated DOCX itself rather than an HTML approximation.

The layout profile fixes the following visible order:

- `letter`: letterhead → document title → number/place/date → recipient/address → subject → salutation → body → detail block → optional item table → signature → attachment/cc.
- `instruction`: letterhead → title → number/place/date → optional recipient → subject → basis/considerations → decision or command block → additional body → signature → attachment/cc.
- `assignment`: letterhead → title → number/place/date → subject → assignment table (person, unit, dates, place, report-to) → description/deliverable → additional body/notes → signature → attachment/cc.
- `authorization`: letterhead → title → number/place/date → subject → grantor/grantee → scope → validity → additional body/limitations → signature → attachment/cc.
- `statement`: letterhead → title → number/place/date → subject → declarant identity → statement → additional body → signature → optional witness → attachment.
- `memo`: letterhead → title → date/place → To/From/Reference/Priority header → subject → body → signature → attachment/cc.
- `record`: letterhead → title → number/place/date → subject → event details → participants → statement → additional body → optional item table → two signatures → optional witnesses → attachment.
- `disposition`: letterhead → title → incoming-letter/received-date/sender table → subject/confidentiality → instruction → follow-up person/deadline → notes. It omits ordinary salutation, body editor, issued signature, attachment, and cc.

Empty optional detail values do not create empty headings or rows. Required item tables contain at least one complete row; optional tables disappear entirely when empty.

### Custom DOCX overrides

Each uploaded override follows one generic tag contract:

```text
{{nama_perusahaan}}
{{nama_unit}}
{{alamat_perusahaan}}
{{nomor_surat}}
{{tanggal_surat}}
{{tempat_surat}}
{{penerima}}
{{alamat_penerima}}
{{perihal}}
{{salam_pembuka}}
{{isi_surat}}
{{lampiran}}
{{tembusan}}
{{nama_penandatangan}}
{{jabatan_penandatangan}}
{{nama_pihak_kedua}}
{{jabatan_pihak_kedua}}
{{nama_saksi}}
{{jabatan_saksi}}
{{detail.<field_key>}}
```

There is no signature-image or digital-signature tag. The document is signed after download/print in the normal office workflow.

Dates are rendered in Indonesian, times as `HH:mm`, and multiline text uses line breaks. Company tags are optional because a custom letterhead may already contain that identity. Every required form field in the selected matrix must have its corresponding tag: `letterNumber → nomor_surat`, `date → tanggal_surat`, `place → tempat_surat`, `recipient → penerima`, `subject → perihal`, `body → isi_surat`, and each required specific field → `{{detail.<field_key>}}`. A single-signature layout additionally requires `nama_penandatangan` and `jabatan_penandatangan` even when the form uses a fallback signatory. `record` additionally requires `nama_pihak_kedua` and `jabatan_pihak_kedua`. Disposition requires `nomor_surat`, `perihal`, `detail.receivedDate`, `detail.incomingLetterDate`, `detail.sender`, `detail.instruction`, and `detail.followUpTo`; its deadline remains optional.

Optional blocks use Docxtemplater conditional sections so they disappear completely when empty:

```text
{{#lampiran}}Lampiran: {{lampiran}}{{/lampiran}}
{{#tembusan}}Tembusan: {{tembusan}}{{/tembusan}}
{{#detail.contactName}}Narahubung: {{detail.contactName}}{{/detail.contactName}}
{{#saksi}}Saksi: {{nama_saksi}} — {{jabatan_saksi}}{{/saksi}}
```

`saksi` is true only when `witnessName` is non-empty. Witness tags are allowed only for the `record` layout.

An item table uses exactly one data-row loop. The opening loop and `{{nomor}}` are in the first data cell; the last data cell contains the final item tag followed by `{{/items}}`:

```text
Cell 1: {{#items}}{{nomor}}
Cell 2: {{nama}}
Cell 3: {{satuan}}
Cell 4: {{jumlah}}{{/items}}
```

When an item-notes column is present, the final cell is `{{keterangan}}{{/items}}` instead. The header row is outside the data-row loop. Tags must remain contiguous within a Word text run; split loop markers and a loop around the whole table are rejected. Every visible item row requires `nama`, `satuan`, and `jumlah`; `keterangan` is optional.

For an optional item table, the entire table must be wrapped in the boolean `hasItems` condition so an empty table disappears completely. The single permitted nested-loop pattern is this exact wrapper plus the data-row loop:

```text
{{#hasItems}}
[table with one header row and one {{#items}}...{{/items}} data row]
{{/hasItems}}
```

`hasItems` is true only when at least one valid visible row exists. A required item table does not need the wrapper. Any other nested loop or a `hasItems` wrapper without exactly one item data-row loop is rejected.

Author-only instructions use Docxtemplater comments such as `{{! Petunjuk: jangan hapus baris ini }}`. Comments are removed from the output. Arbitrary unmarked text is never guessed to be an instruction and remains visible.

Preflight validation runs both when a file is selected in Settings and immediately before rendering. It checks that the DOCX contains `word/document.xml`, required tags are present for the selected template, all tags/conditions are known and balanced, and the item loop has the required structure when items are supported. Unknown tags, malformed sections/loops, missing required tags, and unresolved tags after rendering fail with an actionable Indonesian message listing the affected tag or row. The renderer preserves the uploaded letterhead/styles and never falls back silently to a built-in layout. Uploaded files remain private and versioned.

### Legacy compatibility

- Existing generated-document history remains visible and re-downloadable. Rows whose saved key is not in the new catalogue display the neutral label “Dokumen lama” while retaining the original filename, date, and version.
- Existing `surat-pengantar-sik` rows and storage files are not deleted, renamed, rewritten, or mapped into `surat-pengantar`. The generic form cannot safely infer the old business-specific ND/PIC values, so silent conversion would risk changing meaning.
- Legacy override rows stay out of the 24-type selector and are preserved by the existing full-backup/restore flow. The old renderer and its isolated fixtures may remain as internal compatibility code, but no new user-facing flow calls it.
- Owners who still need that letterhead can upload the file again as the generic `surat-pengantar` override and adapt it to the universal tag contract.
- New custom uploads must use the generic contract; old SIK-specific tags are not accepted by the universal renderer.
- No data rewrite or remote migration is required for compatibility.

## Workspace Data and Persistence

Replace the single active `data.template` with `data.templates: DocumentTemplateRecord[]` containing every custom template row for the workspace, including inactive versions. Add `isActive: boolean` to `DocumentTemplateRecord`. The active override for a catalogue key is the active row with the highest version; generation never selects an inactive row.

Provider changes:

- Load all template rows across all keys, ordered by key/version. Unknown legacy keys remain in this collection but are excluded from the catalogue UI.
- Map a missing profile `display_name` to an empty `settings.ownerName` in both `refresh` and `exportFullBackup`; do not derive a signatory from email or print a generic `Owner` name.
- `getTemplateFile(templateKey: string, version?: number)` returns the active override when `version` is omitted, or the exact version when supplied. A missing requested version is an error; no active override returns `null`.
- `uploadTemplateFile(file: File, templateKey: string)` validates the key against the 24-entry catalogue, validates the DOCX contract for that definition, keeps the current 10 MB/non-empty/extension checks, uploads a new immutable version, and deactivates older versions only for that key.
- If inserting or deactivating rows fails after upload, remove the new row/file where possible and report the failure. Do not leave a partially active version silently selected.
- Preserve per-key/version storage paths and private Storage access. Existing 300-second signed URLs are reused for version downloads.
- Previous-version lifecycle for this iteration is download-only: Settings lists prior versions with version/date/source filename and an “Unduh DOCX” action. There is no old-version preview, regeneration, deletion, or reactivation button.

Generated-document persistence:

- Store stable `template_key` in `generated_documents.template_key`.
- Store the display-name snapshot in `input_snapshot.template_name`.
- Built-in output uses `template_id: null`, version `1`, and the catalogue key.
- Custom output stores its template row ID and actual version.
- Change `GeneratedDocument.templateId` to `string | null`; add `templateKey: string`. Keep `templateName` as a mapped compatibility property, resolved from `input_snapshot.template_name`, then the catalogue, then “Dokumen lama”.
- Continue saving the generated DOCX to `gahub-private` before adding history so re-download works.
- Full backup/restore already carries every template row and its binaries. Its format and SQL are unchanged; tests must still prove multiple keys/versions survive export and restore.

No SQL migration or RLS change is expected. If local schema verification finds a mismatch, implementation stops and reports it rather than applying a remote change.

## UI Changes

### Generator page

- Rename the page to **Generator Surat**.
- Add searchable, category-filtered template cards. This local catalogue search is separate from the existing global `searchQuery`, which continues to filter saved history.
- Show selected template source: `Bawaan` or `DOCX kantor vN`.
- Replace SIK-specific fields with common and type-specific fields.
- Keep body text editable and prefill a neutral draft for each template.
- Show optional sections only when supported. Show the two signatory override fields only for layouts with a signature block, with the resolved fallback explained inline.
- On template switch, preserve only shared common values that exist in both definitions: `letterNumber`, `date`, `place`, `recipient`, `recipientAddress`, `subject`, `signatoryName`, `signatoryTitle`, `attachmentLabel`, and `cc`. Reset `salutation`, `body`, all specific details, items, filename, and preview to the new definition's defaults. If there is meaningful unsaved content, ask for confirmation before discarding the values that cannot be preserved.
- Use universal filenames such as `20261129_001_GA_Surat_Undangan.docx`.
- Keep preview, DOCX download, print/Save as PDF, and history.
- Explain that generic templates should be checked before official use.

### Settings page

- Rename the template section to **Template Surat Perkantoran**.
- Add a template-type selector before upload. The selected key is always passed explicitly to the provider.
- Show active custom version per type and identify types currently using built-in layouts.
- Provide a concise generic tag reference and an “Unduh contoh DOCX” action generated for the selected type. The sample contains its required tags, optional sections, and an item-row loop when supported; optional item tables use the required `hasItems` wrapper.
- List previous versions for the selected catalogue type with version/date/source filename and download-only actions. Unknown legacy keys are not listed in this section.
- Never require a custom upload to use the generator.

### Dashboard

- Change the shortcut description from SIK-specific copy to a universal description such as “Buat surat kantor dari 24 template”.

## Validation and Safety

- Required fields are derived from the selected definition and validated again in the renderer. Layout-required signatories and required item rows are validated in addition to visible fields.
- Select fields accept only their declared options. Unknown field keys are ignored when loading an old snapshot; they are never written into a new document as active values.
- Date ranges reject an end/start earlier than their start when both are present (`effectiveEndDate`, `endDate`, `validUntil`). Time ranges reject an end earlier than the start for a same-day event.
- Dates remain ISO values in state and are formatted in Indonesian for DOCX output; times remain `HH:mm`.
- User text is passed through DOCX serialization; custom templates use the existing hardened DOCX preview.
- Filenames use the shared safe-name helper and always end in `.docx`. Changing only the filename does not stale the content preview, but the final filename is captured when history is saved.
- Preview cannot be downloaded or printed after relevant input changes until regenerated.
- Template switching follows the exact preserve/reset rules in the Generator page section and removes the old preview. Confirmation is required only when meaningful unsaved content would be discarded.
- Custom overrides are owner-workspace data through existing RLS and private Storage rules. No override is executed as a macro or script; only DOCX data rendering is performed.
- No credentials, remote writes, or deployment are needed for local implementation and verification.

## Test and Verification Plan

### Domain tests

- Exactly 24 unique stable keys and user-facing names.
- No catalogue definition, default form copy, visible validation message, or dashboard/settings label contains SIK.
- Required fields, select options, layout, item mode, attachment/cc capability, and signatory behavior match every row of the approved matrix.
- Neutral default body/detail generation includes the relevant type-specific values without inventing legal authority.
- Required-field and date/time-range validation cover each layout, including disposition's non-letter fields.
- Category and local search filtering behave predictably without changing history filtering.

### DOCX tests

- Every built-in template produces a valid DOCX ZIP and document XML.
- Company, required common fields, layout-specific blocks, and resolved signatories appear in the order defined by each layout.
- Required item tables repeat complete rows; optional item tables disappear when empty.
- Empty optional detail/attachment/cc/witness blocks disappear, while required empty values fail validation.
- User XML characters, quotes, and multiline text survive safely.
- Generic custom-tag rendering works for each layout and leaves no unresolved tags or author comments.
- An empty optional custom item table disappears through `hasItems`; required and populated item tables retain one header and repeat only complete data rows.
- Missing required tags, unknown tags, malformed conditions, split item loops, unsupported nested loops, and incomplete item rows fail with clear Indonesian errors.
- Signatory override, statement/authority fallback, dual record signature (including required custom counterparty tags), optional custom witness block, no-signature disposition, and missing-profile-name failure are each pinned by tests; email/`Owner` values never become printed signatories.
- A custom override never silently falls back to a built-in layout when rendering fails.
- Legacy compatibility tests use isolated fixtures without adding SIK to the UI; legacy keys are not mapped to catalogue keys.

### Integration/browser tests

- Dashboard shortcut reaches the renamed universal generator.
- Search/category selection finds templates and updates the form; local catalogue search does not filter history.
- Built-in templates generate previews without a custom upload, including Undangan, Keputusan, Penugasan, Berita Acara, and Disposisi as layout representatives.
- Template switching preserves compatible common values, confirms before discarding meaningful unsaved content, and clears stale previews.
- DOCX download and history recording are exercised with the mock workspace; built-in rows use a null template ID and stable catalogue key; custom rows use the actual ID/version. No remote writes.
- Settings can choose a template key, download a matching sample, upload a valid override, display built-in/custom status, and download a prior version.
- Full-backup tests prove multiple template keys and inactive versions remain present.
- Responsive layout, keyboard focus, and print preview are inspected.
- No browser runtime or console errors.

### Final checks

- `npm test`
- `npm run lint`
- `npm run typecheck`
- `npm run build`

Deployment to Cloudflare remains a separate explicit action after review of the local result.

## Builder Review Resolutions

The independent builder review found five planning gaps. They are resolved as follows:

1. **Per-template fields/layouts:** the shared dictionary and 24-row matrix above are authoritative.
2. **Custom DOCX contract:** the corrected one-row item loop, conditional optional blocks, required-tag rules, and preflight failure behavior above are authoritative.
3. **Legacy override:** legacy rows/files are preserved but not mapped, relabelled, or exposed in the new selector; old history uses a neutral display label.
4. **Signatory identity:** document overrides → layout fallback → workspace settings, with the special statement/authority and record rules above.
5. **Version lifecycle:** all versions load for Settings, active versions drive generation, prior versions are download-only, and backup/restore remains unchanged.

These are design calls made to keep the universal UI coherent and avoid silently changing old documents.

## Open Builder Decisions

Nothing important is left open for the user. The implementer may choose internal file names and component boundaries, but must preserve the catalogue keys, matrix, generic DOCX contract, version lifecycle, private-history behavior, and non-goals above.
