import { describe, expect, it } from "vitest";
import {
  MAX_BACKUP_ROWS_PER_TABLE,
  base64ToBytes,
  buildStagedStoragePath,
  bytesToBase64,
  createRestorePayload,
  decodeBase64,
  parseWorkspaceBackup,
  summarizeWorkspaceBackup,
  validateWorkspaceBackup,
  type WorkspaceBackup,
} from "./backup";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_WORKSPACE_ID = "11111111-1111-4111-8111-111111111112";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const RESTORE_ID = "33333333-3333-4333-8333-333333333333";
const DOCUMENT_ID = "44444444-4444-4444-8444-444444444444";
const FILE_ID = "55555555-5555-4555-8555-555555555555";
const RENEWAL_ID = "66666666-6666-4666-8666-666666666666";
const TASK_ID = "77777777-7777-4777-8777-777777777777";
const TEMPLATE_ID = "88888888-8888-4888-8888-888888888888";
const GENERATED_ID = "99999999-9999-4999-8999-999999999999";
const NOTIFICATION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACTIVITY_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ATTACHMENT_BINARY_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TEMPLATE_BINARY_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const GENERATED_BINARY_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const CREATED_AT = "2026-11-01T08:30:00.000Z";
const UPDATED_AT = "2026-11-20T09:45:00.000Z";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const fixture: WorkspaceBackup = {
  product: "GAHub",
  backupVersion: 2,
  exportedAt: "2026-11-27T10:00:00.000Z",
  workspaceId: WORKSPACE_ID,
  workspace: {
    id: WORKSPACE_ID,
    name: "PT Contoh GA",
    timezone: "Asia/Jakarta",
    settings: {
      unitName: "GENERAL AFFAIR",
      signatoryTitle: "GA Manager",
      address: "Jl. Contoh 10",
      theme: "dark",
    },
    created_at: CREATED_AT,
    updated_at: UPDATED_AT,
  },
  settings: {
    name: "PT Contoh GA",
    ownerName: "Rahmat",
    unitName: "GENERAL AFFAIR",
    signatoryTitle: "GA Manager",
    address: "Jl. Contoh 10",
    timezone: "Asia/Jakarta",
    theme: "dark",
  },
  records: [{
    id: DOCUMENT_ID,
    workspace_id: WORKSPACE_ID,
    document_type: "STNK",
    name: "STNK Kendaraan Operasional",
    number: "B-1234-ABC",
    vehicle_number: "B 1234 ABC",
    owner_name: "PT Contoh GA",
    entity_name: "PT Contoh GA",
    issued_at: "2025-11-01",
    expires_at: "2026-11-01",
    notes: "Simpan salinan asli.",
    archived_at: null,
    created_by: USER_ID,
    created_at: CREATED_AT,
    updated_by: USER_ID,
    updated_at: UPDATED_AT,
  }],
  attachments: [{
    id: FILE_ID,
    workspace_id: WORKSPACE_ID,
    document_id: DOCUMENT_ID,
    storage_path: WORKSPACE_ID + "/" + DOCUMENT_ID + "/lampiran.pdf",
    file_name: "STNK.pdf",
    mime_type: "application/pdf",
    size_bytes: 3,
    uploaded_by: USER_ID,
    created_at: CREATED_AT,
  }],
  renewals: [{
    id: RENEWAL_ID,
    workspace_id: WORKSPACE_ID,
    document_id: DOCUMENT_ID,
    previous_expiry: "2025-11-01",
    new_expiry: "2026-11-01",
    file_id: FILE_ID,
    note: "Perpanjangan tahunan.",
    changed_by: USER_ID,
    created_at: CREATED_AT,
  }],
  tasks: [{
    id: TASK_ID,
    workspace_id: WORKSPACE_ID,
    title: "Perbarui STNK",
    details: "Hubungi kantor SAMSAT.",
    category: "Administrasi",
    priority: "Tinggi",
    status: "Berjalan",
    start_at: "2026-10-01",
    due_at: "2026-11-01",
    notes: "Bawa dokumen asli.",
    linked_entity_type: "document",
    linked_entity_id: DOCUMENT_ID,
    completed_at: null,
    created_by: USER_ID,
    created_at: CREATED_AT,
    updated_by: USER_ID,
    updated_at: UPDATED_AT,
  }],
  templates: [{
    id: TEMPLATE_ID,
    workspace_id: WORKSPACE_ID,
    template_key: "surat-pengantar-sik",
    name: "Surat Pengantar SIK",
    version: 2,
    schema: { sourceFileName: "template-v2.docx" },
    storage_path: WORKSPACE_ID + "/templates/surat-pengantar-sik/v2.docx",
    is_system: false,
    is_active: true,
    created_by: USER_ID,
    created_at: CREATED_AT,
    updated_at: UPDATED_AT,
  }],
  generatedDocuments: [{
    id: GENERATED_ID,
    workspace_id: WORKSPACE_ID,
    template_id: TEMPLATE_ID,
    template_key: "surat-pengantar-sik",
    template_version: 2,
    input_snapshot: { companyName: "PT Contoh GA", items: [{ name: "Kertas A4", quantity: 2 }] },
    file_name: "Surat-Pengantar-SIK.docx",
    output_storage_path: WORKSPACE_ID + "/generated/surat.docx",
    created_by: USER_ID,
    created_at: CREATED_AT,
  }],
  notifications: [{
    id: NOTIFICATION_ID,
    workspace_id: WORKSPACE_ID,
    event_type: "document_expiry",
    target_entity_type: "document",
    target_entity_id: DOCUMENT_ID,
    planned_at: CREATED_AT,
    executed_at: UPDATED_AT,
    status: "cancelled",
    attempt_count: 1,
    error_message: null,
    dedupe_key: "document-expiry:" + DOCUMENT_ID + ":2026-11-01:H-0",
    created_at: CREATED_AT,
  }],
  activities: [{
    id: ACTIVITY_ID,
    workspace_id: WORKSPACE_ID,
    actor_id: USER_ID,
    action: "Memperbarui dokumen",
    entity: "Dokumen",
    entity_id: DOCUMENT_ID,
    metadata: { source: "settings" },
    created_at: CREATED_AT,
  }],
  binaries: [
    {
      id: ATTACHMENT_BINARY_ID,
      kind: "attachment",
      sourcePath: WORKSPACE_ID + "/" + DOCUMENT_ID + "/lampiran.pdf",
      fileName: "STNK.pdf",
      mimeType: "application/pdf",
      sizeBytes: 3,
      dataBase64: "AAEC",
    },
    {
      id: TEMPLATE_BINARY_ID,
      kind: "template",
      sourcePath: WORKSPACE_ID + "/templates/surat-pengantar-sik/v2.docx",
      fileName: "template-v2.docx",
      mimeType: DOCX_MIME,
      sizeBytes: 3,
      dataBase64: "AAEC",
    },
    {
      id: GENERATED_BINARY_ID,
      kind: "generated",
      sourcePath: WORKSPACE_ID + "/generated/surat.docx",
      fileName: "Surat-Pengantar-SIK.docx",
      mimeType: DOCX_MIME,
      sizeBytes: 3,
      dataBase64: "AAEC",
    },
  ],
};

function cloneFixture(): WorkspaceBackup {
  return structuredClone(fixture);
}

describe("GAHub backup v2 validation", () => {
  it("accepts a complete binary-inclusive v2 backup without dropping fields", () => {
    const parsed = parseWorkspaceBackup(JSON.stringify(fixture));
    expect(parsed).toEqual(fixture);
    expect(parsed.backupVersion).toBe(2);
    expect(parsed.notifications[0].status).toBe("cancelled");
    expect(parsed.binaries).toHaveLength(3);
  });

  it("accepts the in-flight notification status from the web push migration", () => {
    const backup = cloneFixture();
    backup.notifications[0].status = "delivering";
    expect(validateWorkspaceBackup(backup).notifications[0].status).toBe("delivering");
  });

  it.each([
    ["product", { product: "OtherProduct" }],
    ["version", { backupVersion: 1 }],
    ["missing records", { records: undefined }],
    ["unknown secret field", { serviceRoleKey: "must-not-be-exported" }],
  ])("rejects an invalid envelope: %s", (_name, override) => {
    expect(() => validateWorkspaceBackup({ ...fixture, ...override })).toThrow();
  });

  it("rejects malformed JSON before it can reach a network client", () => {
    expect(() => parseWorkspaceBackup('{"product":"GAHub",')).toThrow();
    expect(() => parseWorkspaceBackup(JSON.stringify(fixture), 10)).toThrow();
  });

  it("rejects rows belonging to another workspace", () => {
    const backup = cloneFixture();
    backup.records[0].workspace_id = OTHER_WORKSPACE_ID;
    expect(() => validateWorkspaceBackup(backup)).toThrow(/workspace/i);
  });

  it("rejects inconsistent workspace settings", () => {
    const backup = cloneFixture();
    backup.settings.name = "Nama berbeda";
    expect(() => validateWorkspaceBackup(backup)).toThrow(/pengaturan|settings/i);
  });

  it("rejects invalid enum values and impossible dates", () => {
    const badKind = cloneFixture();
    badKind.records[0].document_type = "TidakValid" as WorkspaceBackup["records"][number]["document_type"];
    expect(() => validateWorkspaceBackup(badKind)).toThrow();

    const badDate = cloneFixture();
    badDate.records[0].expires_at = "2026-02-30";
    expect(() => validateWorkspaceBackup(badDate)).toThrow();
  });

  it("rejects duplicate IDs", () => {
    const backup = cloneFixture();
    backup.tasks.push(structuredClone(backup.tasks[0]));
    expect(() => validateWorkspaceBackup(backup)).toThrow(/duplikat|duplicate/i);
  });

  it("rejects dangling document, renewal, task, and template references", () => {
    const attachment = cloneFixture();
    attachment.attachments[0].document_id = OTHER_WORKSPACE_ID;
    expect(() => validateWorkspaceBackup(attachment)).toThrow(/referensi|reference/i);

    const renewal = cloneFixture();
    renewal.renewals[0].file_id = TEMPLATE_ID;
    expect(() => validateWorkspaceBackup(renewal)).toThrow(/referensi|reference/i);

    const task = cloneFixture();
    task.tasks[0].linked_entity_id = OTHER_WORKSPACE_ID;
    expect(() => validateWorkspaceBackup(task)).toThrow(/referensi|reference/i);

    const generated = cloneFixture();
    generated.generatedDocuments[0].template_id = OTHER_WORKSPACE_ID;
    expect(() => validateWorkspaceBackup(generated)).toThrow(/referensi|reference/i);
  });

  it("rejects a notification whose target document is missing", () => {
    const backup = cloneFixture();
    backup.notifications[0].target_entity_id = OTHER_WORKSPACE_ID;
    expect(() => validateWorkspaceBackup(backup)).toThrow(/referensi|reference/i);
  });

  it("rejects missing, mismatched, or unreferenced binary payloads", () => {
    const missing = cloneFixture();
    missing.binaries = [];
    expect(() => validateWorkspaceBackup(missing)).toThrow(/biner|binary/i);

    const wrongKind = cloneFixture();
    wrongKind.binaries[0].kind = "template";
    wrongKind.binaries[0].mimeType = DOCX_MIME;
    expect(() => validateWorkspaceBackup(wrongKind)).toThrow(/biner|binary/i);

    const unreferenced = cloneFixture();
    unreferenced.binaries.push({
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      kind: "attachment",
      sourcePath: WORKSPACE_ID + "/unused.pdf",
      fileName: "unused.pdf",
      mimeType: "application/pdf",
      sizeBytes: 3,
      dataBase64: "AAEC",
    });
    expect(() => validateWorkspaceBackup(unreferenced)).toThrow(/referensi|reference/i);

    const wrongSize = cloneFixture();
    wrongSize.attachments[0].size_bytes = 4;
    expect(() => validateWorkspaceBackup(wrongSize)).toThrow(/ukuran|size/i);

    const wrongMime = cloneFixture();
    wrongMime.binaries[0].mimeType = "image/png";
    expect(() => validateWorkspaceBackup(wrongMime)).toThrow(/biner|binary/i);

    const wrongGeneratedName = cloneFixture();
    wrongGeneratedName.binaries[2].fileName = "other.docx";
    expect(() => validateWorkspaceBackup(wrongGeneratedName)).toThrow(/biner|binary/i);
  });

  it("rejects invalid base64 and a decoded size that disagrees with metadata", () => {
    expect(() => decodeBase64("YR==")).toThrow();
    expect(() => decodeBase64("YQ")).toThrow();
    expect(() => decodeBase64("AAEC", 2)).toThrow();

    const backup = cloneFixture();
    backup.binaries[0].sizeBytes = 4;
    expect(() => validateWorkspaceBackup(backup)).toThrow(/ukuran|size/i);
  });

  it("rejects unsafe or cross-workspace storage paths", () => {
    const backup = cloneFixture();
    backup.attachments[0].storage_path = WORKSPACE_ID + "/../secret.pdf";
    backup.binaries[0].sourcePath = backup.attachments[0].storage_path;
    expect(() => validateWorkspaceBackup(backup)).toThrow(/path|jalur/i);

    const foreign = cloneFixture();
    foreign.attachments[0].storage_path = OTHER_WORKSPACE_ID + "/file.pdf";
    foreign.binaries[0].sourcePath = foreign.attachments[0].storage_path;
    expect(() => validateWorkspaceBackup(foreign)).toThrow(/workspace/i);
  });

  it("bounds table sizes and nested JSON", () => {
    const tooManyRows = cloneFixture();
    tooManyRows.records = Array.from({ length: MAX_BACKUP_ROWS_PER_TABLE + 1 }, () => structuredClone(fixture.records[0]));
    expect(() => validateWorkspaceBackup(tooManyRows)).toThrow(/batas|limit/i);

    const tooDeep = cloneFixture();
    let nested: Record<string, unknown> = { nested: "leaf" };
    for (let depth = 0; depth < 40; depth += 1) nested = { nested };
    tooDeep.activities[0].metadata = nested;
    expect(() => validateWorkspaceBackup(tooDeep)).toThrow(/kedalaman|depth/i);
  });
});

describe("GAHub backup binary encoding", () => {
  it("round trips arbitrary bytes and uses canonical base64", () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 254, 255]);
    const encoded = bytesToBase64(bytes);
    expect(encoded).toBe("AAECf4D+/w==");
    expect(base64ToBytes(encoded)).toEqual(bytes);
    expect(base64ToBytes("")).toEqual(new Uint8Array());
  });

  it("rejects malformed or non-canonical base64", () => {
    expect(() => base64ToBytes("not base64")).toThrow();
    expect(() => base64ToBytes("YR==")).toThrow();
    expect(() => base64ToBytes("YQ")).toThrow();
  });
});

describe("GAHub restore path mapping", () => {
  it("builds a deterministic path inside the unique restore prefix", () => {
    expect(buildStagedStoragePath(WORKSPACE_ID, RESTORE_ID, ATTACHMENT_BINARY_ID))
      .toBe(WORKSPACE_ID + "/restore/" + RESTORE_ID + "/" + ATTACHMENT_BINARY_ID);
    expect(() => buildStagedStoragePath(WORKSPACE_ID, "not-a-uuid", ATTACHMENT_BINARY_ID)).toThrow();
    expect(() => buildStagedStoragePath("../workspace", RESTORE_ID, ATTACHMENT_BINARY_ID)).toThrow();
  });

  it("remaps every storage reference while preserving IDs, relations, and dates", () => {
    const backup = cloneFixture();
    const payload = createRestorePayload(backup, WORKSPACE_ID, RESTORE_ID);
    const prefix = WORKSPACE_ID + "/restore/" + RESTORE_ID + "/";

    expect(payload).not.toHaveProperty("binaries");
    expect(payload.restoreId).toBe(RESTORE_ID);
    expect(payload.attachments[0].storage_path).toBe(prefix + ATTACHMENT_BINARY_ID);
    expect(payload.templates[0].storage_path).toBe(prefix + TEMPLATE_BINARY_ID);
    expect(payload.generatedDocuments[0].output_storage_path).toBe(prefix + GENERATED_BINARY_ID);
    expect(payload.records[0]).toEqual(backup.records[0]);
    expect(payload.renewals[0]).toEqual(backup.renewals[0]);
    expect(payload.records[0].created_at).toBe(CREATED_AT);
    expect(payload.generatedDocuments[0].template_id).toBe(TEMPLATE_ID);
  });

  it("rejects a different target workspace before producing a restore payload", () => {
    expect(() => createRestorePayload(cloneFixture(), OTHER_WORKSPACE_ID, RESTORE_ID)).toThrow(/workspace/i);
  });
});

describe("GAHub backup preview", () => {
  it("reports all operational counts and decoded binary size", () => {
    expect(summarizeWorkspaceBackup(cloneFixture())).toEqual({
      records: 1,
      attachments: 1,
      renewals: 1,
      tasks: 1,
      templates: 1,
      generatedDocuments: 1,
      notifications: 1,
      activities: 1,
      binaries: 3,
      binaryBytes: 9,
    });
  });
});
