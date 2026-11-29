import type { LegalKind, TaskCategory, TaskPriority, TaskStatus, ThemeMode, WorkspaceSettings } from "../../domain/models";

export const BACKUP_FORMAT_VERSION = 2 as const;
export const MAX_BACKUP_JSON_BYTES = 128 * 1024 * 1024;
export const MAX_BACKUP_ROWS_PER_TABLE = 20_000;
export const MAX_BACKUP_BINARIES = 5_000;
export const MAX_BINARY_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_BINARY_BYTES = 64 * 1024 * 1024;

const MAX_STORAGE_PATH_LENGTH = 1_024;
const MAX_JSON_DEPTH = 24;
const MAX_JSON_NODES = 250_000;
const MAX_TEXT_LENGTH = 100_000;
const MAX_NAME_LENGTH = 255;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  DOCX_MIME,
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);
const LEGAL_KINDS: readonly LegalKind[] = ["STNK", "NIB", "Izin", "Kontrak", "Asuransi", "Surat", "Dokumen Kendaraan", "Lainnya"];
const TASK_CATEGORIES: readonly TaskCategory[] = ["Operasional", "Administrasi", "Follow-up", "Pemeliharaan", "Lainnya"];
const TASK_PRIORITIES: readonly TaskPriority[] = ["Tinggi", "Sedang", "Rendah"];
const TASK_STATUSES: readonly TaskStatus[] = ["Belum Mulai", "Berjalan", "Selesai", "Ditunda", "Dibatalkan"];
const NOTIFICATION_STATUSES = ["planned", "delivering", "shown", "dismissed", "cancelled", "failed"] as const;

type JsonRecord = Record<string, unknown>;
type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
export type BackupBinaryKind = "attachment" | "template" | "generated";

export interface BackupWorkspaceSettings {
  unitName: string;
  signatoryTitle: string;
  address: string;
  theme: ThemeMode;
}

export interface BackupWorkspaceRow {
  id: string;
  name: string;
  timezone: string;
  settings: BackupWorkspaceSettings;
  created_at: string;
  updated_at: string;
}

export interface BackupDocumentRecord {
  id: string;
  workspace_id: string;
  document_type: LegalKind;
  name: string;
  number: string;
  vehicle_number: string;
  owner_name: string;
  entity_name: string;
  issued_at: string | null;
  expires_at: string | null;
  notes: string;
  archived_at: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface BackupDocumentFile {
  id: string;
  workspace_id: string;
  document_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string;
  created_at: string;
}

export interface BackupRenewalHistory {
  id: string;
  workspace_id: string;
  document_id: string;
  previous_expiry: string | null;
  new_expiry: string | null;
  file_id: string | null;
  note: string;
  changed_by: string;
  created_at: string;
}

export interface BackupTask {
  id: string;
  workspace_id: string;
  title: string;
  details: string;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  start_at: string | null;
  due_at: string | null;
  notes: string;
  linked_entity_type: string | null;
  linked_entity_id: string | null;
  completed_at: string | null;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
}

export interface BackupDocumentTemplate {
  id: string;
  workspace_id: string;
  template_key: string;
  name: string;
  version: number;
  schema: JsonRecord;
  storage_path: string | null;
  is_system: boolean;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackupGeneratedDocument {
  id: string;
  workspace_id: string;
  template_id: string | null;
  template_key: string;
  template_version: number;
  input_snapshot: JsonRecord;
  file_name: string;
  output_storage_path: string | null;
  created_by: string;
  created_at: string;
}

export interface BackupNotificationEvent {
  id: string;
  workspace_id: string;
  event_type: string;
  target_entity_type: string;
  target_entity_id: string;
  planned_at: string;
  executed_at: string | null;
  status: NotificationStatus;
  attempt_count: number;
  error_message: string | null;
  dedupe_key: string;
  created_at: string;
}

export interface BackupActivityLog {
  id: string;
  workspace_id: string;
  actor_id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  metadata: JsonRecord;
  created_at: string;
}

export interface BackupBinary {
  id: string;
  kind: BackupBinaryKind;
  sourcePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

export interface WorkspaceBackup {
  product: "GAHub";
  backupVersion: typeof BACKUP_FORMAT_VERSION;
  exportedAt: string;
  workspaceId: string;
  workspace: BackupWorkspaceRow;
  settings: WorkspaceSettings;
  records: BackupDocumentRecord[];
  attachments: BackupDocumentFile[];
  renewals: BackupRenewalHistory[];
  tasks: BackupTask[];
  templates: BackupDocumentTemplate[];
  generatedDocuments: BackupGeneratedDocument[];
  notifications: BackupNotificationEvent[];
  activities: BackupActivityLog[];
  binaries: BackupBinary[];
}

export type WorkspaceRestorePayload = Omit<WorkspaceBackup, "binaries"> & { restoreId: string };

export interface WorkspaceBackupSummary {
  records: number;
  attachments: number;
  renewals: number;
  tasks: number;
  templates: number;
  generatedDocuments: number;
  notifications: number;
  activities: number;
  binaries: number;
  binaryBytes: number;
}

function invalid(path: string, reason: string): never {
  throw new Error("Backup GAHub tidak valid: " + path + " " + reason + ".");
}

function expectRecord(value: unknown, path: string): JsonRecord {
  if (value === null || typeof value !== "object" || Array.isArray(value)) invalid(path, "harus berupa objek");
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) invalid(path, "harus berupa objek JSON biasa");
  return value as JsonRecord;
}

function expectExactKeys(row: JsonRecord, keys: readonly string[], path: string): void {
  const actual = Object.keys(row);
  if (actual.length !== keys.length || keys.some((key) => !Object.hasOwn(row, key))) {
    invalid(path, "memiliki field yang hilang atau tidak dikenal");
  }
}

function expectString(value: unknown, path: string, maxLength = MAX_TEXT_LENGTH): string {
  if (typeof value !== "string") invalid(path, "harus berupa teks");
  if (value.length > maxLength) invalid(path, "melebihi batas teks");
  if (value.includes("\0")) invalid(path, "tidak boleh mengandung karakter NUL");
  return value;
}

function expectNullableString(value: unknown, path: string, maxLength = MAX_TEXT_LENGTH): string | null {
  return value === null ? null : expectString(value, path, maxLength);
}

function expectUuid(value: unknown, path: string): string {
  const text = expectString(value, path, 36);
  if (!UUID_PATTERN.test(text)) invalid(path, "harus berupa UUID");
  return text;
}

function expectNullableUuid(value: unknown, path: string): string | null {
  return value === null ? null : expectUuid(value, path);
}

function expectBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") invalid(path, "harus berupa boolean");
  return value;
}

function expectInteger(value: unknown, path: string, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    invalid(path, "harus berupa bilangan bulat di dalam batas");
  }
  return value;
}

function expectEnum<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  const text = expectString(value, path, MAX_NAME_LENGTH);
  if (!allowed.includes(text as T)) invalid(path, "memiliki nilai yang tidak didukung");
  return text as T;
}

function expectDate(value: unknown, path: string): string {
  const text = expectString(value, path, 10);
  const match = DATE_PATTERN.exec(text);
  if (!match) invalid(path, "harus berupa tanggal YYYY-MM-DD");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) {
    invalid(path, "merupakan tanggal yang tidak mungkin");
  }
  return text;
}

function expectNullableDate(value: unknown, path: string): string | null {
  return value === null ? null : expectDate(value, path);
}

function expectTimestamp(value: unknown, path: string): string {
  const text = expectString(value, path, 40);
  if (!TIMESTAMP_PATTERN.test(text) || !Number.isFinite(Date.parse(text))) invalid(path, "harus berupa timestamp ISO 8601");
  expectDate(text.slice(0, 10), path + " (tanggal)");
  const hour = Number(text.slice(11, 13));
  const minute = Number(text.slice(14, 16));
  const second = Number(text.slice(17, 19));
  if (hour > 23 || minute > 59 || second > 59) invalid(path, "merupakan timestamp yang tidak mungkin");
  return text;
}

function expectNullableTimestamp(value: unknown, path: string): string | null {
  return value === null ? null : expectTimestamp(value, path);
}

function expectJson(value: unknown, path: string, state: { nodes: number }, depth = 0): void {
  state.nodes += 1;
  if (depth > MAX_JSON_DEPTH) invalid(path, "melebihi batas kedalaman JSON");
  if (state.nodes > MAX_JSON_NODES) invalid(path, "melebihi batas simpul JSON");
  if (value === null || typeof value === "boolean") return;
  if (typeof value === "string") {
    expectString(value, path);
    return;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) invalid(path, "harus berupa angka JSON finite");
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_BACKUP_ROWS_PER_TABLE) invalid(path, "melebihi batas elemen JSON");
    value.forEach((item, index) => expectJson(item, path + "[" + index + "]", state, depth + 1));
    return;
  }
  const row = expectRecord(value, path);
  const keys = Object.keys(row);
  if (keys.length > 100) invalid(path, "melebihi batas field JSON");
  keys.forEach((key) => expectJson(row[key], path + "." + key, state, depth + 1));
}

function expectJsonObject(value: unknown, path: string): JsonRecord {
  const row = expectRecord(value, path);
  expectJson(row, path, { nodes: 0 });
  return row;
}

function expectArray<T>(value: unknown, path: string, maximum: number, validate: (item: unknown, index: number) => T): T[] {
  if (!Array.isArray(value)) invalid(path, "harus berupa array");
  if (value.length > maximum) invalid(path, "melebihi batas jumlah baris");
  return value.map((item, index) => validate(item, index));
}

function expectRow(value: unknown, keys: readonly string[], path: string): JsonRecord {
  const row = expectRecord(value, path);
  expectExactKeys(row, keys, path);
  return row;
}

function expectWorkspaceId(value: unknown, workspaceId: string, path: string): string {
  const id = expectUuid(value, path);
  if (id.toLowerCase() !== workspaceId.toLowerCase()) invalid(path, "tidak cocok dengan workspace backup");
  return id;
}

function containsControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function expectStoragePath(value: unknown, workspaceId: string, path: string): string {
  const storagePath = expectString(value, path, MAX_STORAGE_PATH_LENGTH);
  const segments = storagePath.split("/");
  if (
    !storagePath
    || storagePath.startsWith("/")
    || storagePath.endsWith("/")
    || storagePath.includes("\\")
    || containsControlCharacter(storagePath)
    || segments.some((segment) => !segment || segment === "." || segment === "..")
    || segments[0].toLowerCase() !== workspaceId.toLowerCase()
  ) {
    invalid(path, "harus berupa storage path relatif yang aman di workspace ini");
  }
  return storagePath;
}

function expectNullableStoragePath(value: unknown, workspaceId: string, path: string): string | null {
  return value === null ? null : expectStoragePath(value, workspaceId, path);
}

function expectFileName(value: unknown, path: string): string {
  const fileName = expectString(value, path, MAX_NAME_LENGTH);
  if (!fileName.trim() || containsControlCharacter(fileName) || fileName.includes("\\") || fileName.includes("/")) invalid(path, "harus berupa nama file yang aman");
  return fileName;
}

function expectMimeType(value: unknown, path: string, binaryKind: BackupBinaryKind): string {
  const mimeType = expectString(value, path, MAX_NAME_LENGTH);
  if (!ALLOWED_MIME_TYPES.has(mimeType)) invalid(path, "memiliki MIME type yang tidak didukung");
  if (binaryKind !== "attachment" && mimeType !== DOCX_MIME) invalid(path, "harus berupa MIME DOCX");
  return mimeType;
}

function expectUniqueIds(rows: Array<{ id: string }>, path: string): void {
  const ids = new Set<string>();
  for (const row of rows) {
    const key = row.id.toLowerCase();
    if (ids.has(key)) invalid(path, "memiliki ID duplikat");
    ids.add(key);
  }
}

const WORKSPACE_KEYS = ["id", "name", "timezone", "settings", "created_at", "updated_at"] as const;
const WORKSPACE_SETTINGS_KEYS = ["unitName", "signatoryTitle", "address", "theme"] as const;
const SETTINGS_KEYS = ["name", "ownerName", "unitName", "signatoryTitle", "address", "timezone", "theme"] as const;
const DOCUMENT_KEYS = ["id", "workspace_id", "document_type", "name", "number", "vehicle_number", "owner_name", "entity_name", "issued_at", "expires_at", "notes", "archived_at", "created_by", "created_at", "updated_by", "updated_at"] as const;
const ATTACHMENT_KEYS = ["id", "workspace_id", "document_id", "storage_path", "file_name", "mime_type", "size_bytes", "uploaded_by", "created_at"] as const;
const RENEWAL_KEYS = ["id", "workspace_id", "document_id", "previous_expiry", "new_expiry", "file_id", "note", "changed_by", "created_at"] as const;
const TASK_KEYS = ["id", "workspace_id", "title", "details", "category", "priority", "status", "start_at", "due_at", "notes", "linked_entity_type", "linked_entity_id", "completed_at", "created_by", "created_at", "updated_by", "updated_at"] as const;
const TEMPLATE_KEYS = ["id", "workspace_id", "template_key", "name", "version", "schema", "storage_path", "is_system", "is_active", "created_by", "created_at", "updated_at"] as const;
const GENERATED_KEYS = ["id", "workspace_id", "template_id", "template_key", "template_version", "input_snapshot", "file_name", "output_storage_path", "created_by", "created_at"] as const;
const NOTIFICATION_KEYS = ["id", "workspace_id", "event_type", "target_entity_type", "target_entity_id", "planned_at", "executed_at", "status", "attempt_count", "error_message", "dedupe_key", "created_at"] as const;
const ACTIVITY_KEYS = ["id", "workspace_id", "actor_id", "action", "entity", "entity_id", "metadata", "created_at"] as const;
const BINARY_KEYS = ["id", "kind", "sourcePath", "fileName", "mimeType", "sizeBytes", "dataBase64"] as const;
const ENVELOPE_KEYS = ["product", "backupVersion", "exportedAt", "workspaceId", "workspace", "settings", "records", "attachments", "renewals", "tasks", "templates", "generatedDocuments", "notifications", "activities", "binaries"] as const;

function validateWorkspaceSettings(value: unknown, path: string): BackupWorkspaceSettings {
  const row = expectRow(value, WORKSPACE_SETTINGS_KEYS, path);
  return {
    unitName: expectString(row.unitName, path + ".unitName", MAX_NAME_LENGTH),
    signatoryTitle: expectString(row.signatoryTitle, path + ".signatoryTitle", MAX_NAME_LENGTH),
    address: expectString(row.address, path + ".address"),
    theme: expectEnum(row.theme, ["light", "dark"] as const, path + ".theme"),
  };
}

function validateSettings(value: unknown, path: string): WorkspaceSettings {
  const row = expectRow(value, SETTINGS_KEYS, path);
  const timezone = expectString(row.timezone, path + ".timezone", 100);
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone }).format();
  } catch {
    invalid(path + ".timezone", "harus berupa timezone IANA yang valid");
  }
  return {
    name: expectString(row.name, path + ".name", MAX_NAME_LENGTH),
    ownerName: expectString(row.ownerName, path + ".ownerName", MAX_NAME_LENGTH),
    unitName: expectString(row.unitName, path + ".unitName", MAX_NAME_LENGTH),
    signatoryTitle: expectString(row.signatoryTitle, path + ".signatoryTitle", MAX_NAME_LENGTH),
    address: expectString(row.address, path + ".address"),
    timezone,
    theme: expectEnum(row.theme, ["light", "dark"] as const, path + ".theme"),
  };
}

function validateWorkspace(value: unknown, workspaceId: string, path: string): BackupWorkspaceRow {
  const row = expectRow(value, WORKSPACE_KEYS, path);
  const id = expectUuid(row.id, path + ".id");
  if (id.toLowerCase() !== workspaceId.toLowerCase()) invalid(path + ".id", "tidak cocok dengan workspaceId");
  return {
    id,
    name: expectString(row.name, path + ".name", MAX_NAME_LENGTH),
    timezone: expectString(row.timezone, path + ".timezone", 100),
    settings: validateWorkspaceSettings(row.settings, path + ".settings"),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
    updated_at: expectTimestamp(row.updated_at, path + ".updated_at"),
  };
}

function validateDocument(value: unknown, workspaceId: string, path: string): BackupDocumentRecord {
  const row = expectRow(value, DOCUMENT_KEYS, path);
  return {
    id: expectUuid(row.id, path + ".id"),
    workspace_id: expectWorkspaceId(row.workspace_id, workspaceId, path + ".workspace_id"),
    document_type: expectEnum(row.document_type, LEGAL_KINDS, path + ".document_type"),
    name: expectString(row.name, path + ".name", MAX_NAME_LENGTH),
    number: expectString(row.number, path + ".number", MAX_NAME_LENGTH),
    vehicle_number: expectString(row.vehicle_number, path + ".vehicle_number", MAX_NAME_LENGTH),
    owner_name: expectString(row.owner_name, path + ".owner_name", MAX_NAME_LENGTH),
    entity_name: expectString(row.entity_name, path + ".entity_name", MAX_NAME_LENGTH),
    issued_at: expectNullableDate(row.issued_at, path + ".issued_at"),
    expires_at: expectNullableDate(row.expires_at, path + ".expires_at"),
    notes: expectString(row.notes, path + ".notes"),
    archived_at: expectNullableTimestamp(row.archived_at, path + ".archived_at"),
    created_by: expectUuid(row.created_by, path + ".created_by"),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
    updated_by: expectUuid(row.updated_by, path + ".updated_by"),
    updated_at: expectTimestamp(row.updated_at, path + ".updated_at"),
  };
}

function validateAttachment(value: unknown, workspaceId: string, path: string): BackupDocumentFile {
  const row = expectRow(value, ATTACHMENT_KEYS, path);
  return {
    id: expectUuid(row.id, path + ".id"),
    workspace_id: expectWorkspaceId(row.workspace_id, workspaceId, path + ".workspace_id"),
    document_id: expectUuid(row.document_id, path + ".document_id"),
    storage_path: expectStoragePath(row.storage_path, workspaceId, path + ".storage_path"),
    file_name: expectFileName(row.file_name, path + ".file_name"),
    mime_type: expectMimeType(row.mime_type, path + ".mime_type", "attachment"),
    size_bytes: expectInteger(row.size_bytes, path + ".size_bytes", 0, MAX_BINARY_BYTES),
    uploaded_by: expectUuid(row.uploaded_by, path + ".uploaded_by"),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
  };
}

function validateRenewal(value: unknown, workspaceId: string, path: string): BackupRenewalHistory {
  const row = expectRow(value, RENEWAL_KEYS, path);
  return {
    id: expectUuid(row.id, path + ".id"),
    workspace_id: expectWorkspaceId(row.workspace_id, workspaceId, path + ".workspace_id"),
    document_id: expectUuid(row.document_id, path + ".document_id"),
    previous_expiry: expectNullableDate(row.previous_expiry, path + ".previous_expiry"),
    new_expiry: expectNullableDate(row.new_expiry, path + ".new_expiry"),
    file_id: expectNullableUuid(row.file_id, path + ".file_id"),
    note: expectString(row.note, path + ".note"),
    changed_by: expectUuid(row.changed_by, path + ".changed_by"),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
  };
}

function validateTask(value: unknown, workspaceId: string, path: string): BackupTask {
  const row = expectRow(value, TASK_KEYS, path);
  return {
    id: expectUuid(row.id, path + ".id"),
    workspace_id: expectWorkspaceId(row.workspace_id, workspaceId, path + ".workspace_id"),
    title: expectString(row.title, path + ".title", MAX_NAME_LENGTH),
    details: expectString(row.details, path + ".details"),
    category: expectEnum(row.category, TASK_CATEGORIES, path + ".category"),
    priority: expectEnum(row.priority, TASK_PRIORITIES, path + ".priority"),
    status: expectEnum(row.status, TASK_STATUSES, path + ".status"),
    start_at: expectNullableDate(row.start_at, path + ".start_at"),
    due_at: expectNullableDate(row.due_at, path + ".due_at"),
    notes: expectString(row.notes, path + ".notes"),
    linked_entity_type: expectNullableString(row.linked_entity_type, path + ".linked_entity_type", MAX_NAME_LENGTH),
    linked_entity_id: expectNullableUuid(row.linked_entity_id, path + ".linked_entity_id"),
    completed_at: expectNullableTimestamp(row.completed_at, path + ".completed_at"),
    created_by: expectUuid(row.created_by, path + ".created_by"),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
    updated_by: expectUuid(row.updated_by, path + ".updated_by"),
    updated_at: expectTimestamp(row.updated_at, path + ".updated_at"),
  };
}

function validateTemplate(value: unknown, workspaceId: string, path: string): BackupDocumentTemplate {
  const row = expectRow(value, TEMPLATE_KEYS, path);
  if (expectBoolean(row.is_system, path + ".is_system")) invalid(path + ".is_system", "template workspace tidak boleh bertanda system");
  return {
    id: expectUuid(row.id, path + ".id"),
    workspace_id: expectWorkspaceId(row.workspace_id, workspaceId, path + ".workspace_id"),
    template_key: expectString(row.template_key, path + ".template_key", MAX_NAME_LENGTH),
    name: expectString(row.name, path + ".name", MAX_NAME_LENGTH),
    version: expectInteger(row.version, path + ".version", 1, 2_147_483_647),
    schema: expectJsonObject(row.schema, path + ".schema"),
    storage_path: expectNullableStoragePath(row.storage_path, workspaceId, path + ".storage_path"),
    is_system: false,
    is_active: expectBoolean(row.is_active, path + ".is_active"),
    created_by: expectNullableUuid(row.created_by, path + ".created_by"),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
    updated_at: expectTimestamp(row.updated_at, path + ".updated_at"),
  };
}

function validateGeneratedDocument(value: unknown, workspaceId: string, path: string): BackupGeneratedDocument {
  const row = expectRow(value, GENERATED_KEYS, path);
  return {
    id: expectUuid(row.id, path + ".id"),
    workspace_id: expectWorkspaceId(row.workspace_id, workspaceId, path + ".workspace_id"),
    template_id: expectNullableUuid(row.template_id, path + ".template_id"),
    template_key: expectString(row.template_key, path + ".template_key", MAX_NAME_LENGTH),
    template_version: expectInteger(row.template_version, path + ".template_version", 1, 2_147_483_647),
    input_snapshot: expectJsonObject(row.input_snapshot, path + ".input_snapshot"),
    file_name: expectFileName(row.file_name, path + ".file_name"),
    output_storage_path: expectNullableStoragePath(row.output_storage_path, workspaceId, path + ".output_storage_path"),
    created_by: expectUuid(row.created_by, path + ".created_by"),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
  };
}

function validateNotification(value: unknown, workspaceId: string, path: string): BackupNotificationEvent {
  const row = expectRow(value, NOTIFICATION_KEYS, path);
  return {
    id: expectUuid(row.id, path + ".id"),
    workspace_id: expectWorkspaceId(row.workspace_id, workspaceId, path + ".workspace_id"),
    event_type: expectString(row.event_type, path + ".event_type", MAX_NAME_LENGTH),
    target_entity_type: expectString(row.target_entity_type, path + ".target_entity_type", MAX_NAME_LENGTH),
    target_entity_id: expectUuid(row.target_entity_id, path + ".target_entity_id"),
    planned_at: expectTimestamp(row.planned_at, path + ".planned_at"),
    executed_at: expectNullableTimestamp(row.executed_at, path + ".executed_at"),
    status: expectEnum(row.status, NOTIFICATION_STATUSES, path + ".status"),
    attempt_count: expectInteger(row.attempt_count, path + ".attempt_count", 0, 2_147_483_647),
    error_message: expectNullableString(row.error_message, path + ".error_message"),
    dedupe_key: expectString(row.dedupe_key, path + ".dedupe_key", MAX_NAME_LENGTH),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
  };
}

function validateActivity(value: unknown, workspaceId: string, path: string): BackupActivityLog {
  const row = expectRow(value, ACTIVITY_KEYS, path);
  return {
    id: expectUuid(row.id, path + ".id"),
    workspace_id: expectWorkspaceId(row.workspace_id, workspaceId, path + ".workspace_id"),
    actor_id: expectUuid(row.actor_id, path + ".actor_id"),
    action: expectString(row.action, path + ".action", MAX_NAME_LENGTH),
    entity: expectString(row.entity, path + ".entity", MAX_NAME_LENGTH),
    entity_id: expectNullableUuid(row.entity_id, path + ".entity_id"),
    metadata: expectJsonObject(row.metadata, path + ".metadata"),
    created_at: expectTimestamp(row.created_at, path + ".created_at"),
  };
}

function validateBinary(value: unknown, workspaceId: string, path: string): BackupBinary {
  const row = expectRow(value, BINARY_KEYS, path);
  const kind = expectEnum(row.kind, ["attachment", "template", "generated"] as const, path + ".kind");
  const sizeBytes = expectInteger(row.sizeBytes, path + ".sizeBytes", 0, MAX_BINARY_BYTES);
  const dataBase64 = expectString(row.dataBase64, path + ".dataBase64", 4 * Math.ceil(MAX_BINARY_BYTES / 3));
  const bytes = base64ToBytes(dataBase64, MAX_BINARY_BYTES);
  if (bytes.byteLength !== sizeBytes) invalid(path + ".sizeBytes", "tidak cocok dengan ukuran data biner");
  return {
    id: expectUuid(row.id, path + ".id"),
    kind,
    sourcePath: expectStoragePath(row.sourcePath, workspaceId, path + ".sourcePath"),
    fileName: expectFileName(row.fileName, path + ".fileName"),
    mimeType: expectMimeType(row.mimeType, path + ".mimeType", kind),
    sizeBytes,
    dataBase64,
  };
}

function validateReferences(
  backup: WorkspaceBackup,
  records: BackupDocumentRecord[],
  attachments: BackupDocumentFile[],
  renewals: BackupRenewalHistory[],
  tasks: BackupTask[],
  templates: BackupDocumentTemplate[],
  generatedDocuments: BackupGeneratedDocument[],
  notifications: BackupNotificationEvent[],
  binaries: BackupBinary[],
): void {
  const documentIds = new Set(records.map((row) => row.id.toLowerCase()));
  const attachmentIds = new Map(attachments.map((row) => [row.id.toLowerCase(), row]));
  const templateIds = new Map(templates.map((row) => [row.id.toLowerCase(), row]));
  const taskIds = new Set(tasks.map((row) => row.id.toLowerCase()));

  for (const file of attachments) {
    if (!documentIds.has(file.document_id.toLowerCase())) invalid("attachments.document_id", "memiliki referensi dokumen yang tidak ada");
  }
  for (const renewal of renewals) {
    if (!documentIds.has(renewal.document_id.toLowerCase())) invalid("renewals.document_id", "memiliki referensi dokumen yang tidak ada");
    if (renewal.file_id) {
      const file = attachmentIds.get(renewal.file_id.toLowerCase());
      if (!file || file.document_id.toLowerCase() !== renewal.document_id.toLowerCase()) {
        invalid("renewals.file_id", "memiliki referensi lampiran yang tidak cocok");
      }
    }
  }
  for (const task of tasks) {
    if (task.linked_entity_type === null && task.linked_entity_id !== null) invalid("tasks.linked_entity_id", "harus kosong bersama linked_entity_type");
    if (task.linked_entity_type !== null && task.linked_entity_id === null) invalid("tasks.linked_entity_id", "harus ada bersama linked_entity_type");
    if (task.linked_entity_type === "document" && !documentIds.has(task.linked_entity_id?.toLowerCase() || "")) {
      invalid("tasks.linked_entity_id", "memiliki referensi dokumen yang tidak ada");
    }
    if (task.linked_entity_type !== null && task.linked_entity_type !== "document" && task.linked_entity_type !== "task") {
      invalid("tasks.linked_entity_type", "memiliki tipe tautan yang tidak didukung");
    }
    if (task.linked_entity_type === "task" && !taskIds.has(task.linked_entity_id?.toLowerCase() || "")) {
      invalid("tasks.linked_entity_id", "memiliki referensi tugas yang tidak ada");
    }
  }
  const templateVersions = new Set<string>();
  for (const template of templates) {
    const versionKey = template.template_key + ":" + template.version;
    if (templateVersions.has(versionKey)) invalid("templates", "memiliki versi template duplikat");
    templateVersions.add(versionKey);
  }
  for (const generated of generatedDocuments) {
    if (generated.template_id) {
      const template = templateIds.get(generated.template_id.toLowerCase());
      if (!template || template.template_key !== generated.template_key || template.version !== generated.template_version) {
        invalid("generatedDocuments.template_id", "memiliki referensi template yang tidak cocok");
      }
    }
  }
  for (const notification of notifications) {
    if (notification.target_entity_type !== "document" || !documentIds.has(notification.target_entity_id.toLowerCase())) {
      invalid("notifications.target_entity_id", "memiliki referensi dokumen yang tidak ada");
    }
  }
  const notificationKeys = new Set<string>();
  for (const notification of notifications) {
    if (notificationKeys.has(notification.dedupe_key)) invalid("notifications.dedupe_key", "memiliki nilai duplikat");
    notificationKeys.add(notification.dedupe_key);
  }

  const binaryByPath = new Map<string, BackupBinary>();
  for (const binary of binaries) {
    if (binaryByPath.has(binary.sourcePath)) invalid("binaries.sourcePath", "memiliki source path duplikat");
    binaryByPath.set(binary.sourcePath, binary);
  }
  const referencedPaths = new Set<string>();
  const requireBinary = (storagePath: string, kind: BackupBinaryKind, path: string): BackupBinary => {
    const binary = binaryByPath.get(storagePath);
    if (!binary || binary.kind !== kind) invalid(path, "memiliki referensi biner yang tidak cocok");
    referencedPaths.add(storagePath);
    return binary;
  };
  for (const file of attachments) {
    const binary = requireBinary(file.storage_path, "attachment", "attachments.storage_path");
    if (binary.fileName !== file.file_name || binary.mimeType !== file.mime_type || binary.sizeBytes !== file.size_bytes) {
      invalid("attachments.storage_path", "memiliki metadata biner (nama, MIME, atau ukuran) yang tidak cocok");
    }
  }
  for (const template of templates) {
    if (template.storage_path) requireBinary(template.storage_path, "template", "templates.storage_path");
  }
  for (const generated of generatedDocuments) {
    if (!generated.output_storage_path) continue;
    const binary = requireBinary(generated.output_storage_path, "generated", "generatedDocuments.output_storage_path");
    if (binary.fileName !== generated.file_name) invalid("generatedDocuments.output_storage_path", "memiliki nama file biner yang tidak cocok");
  }
  for (const binary of binaries) {
    if (!referencedPaths.has(binary.sourcePath)) invalid("binaries.sourcePath", "memiliki biner tanpa referensi");
  }
  const attachmentPaths = new Set<string>();
  for (const file of attachments) {
    if (attachmentPaths.has(file.storage_path)) invalid("attachments.storage_path", "memiliki storage path duplikat");
    attachmentPaths.add(file.storage_path);
  }
  expectUniqueIds(records, "records");
  expectUniqueIds(attachments, "attachments");
  expectUniqueIds(renewals, "renewals");
  expectUniqueIds(tasks, "tasks");
  expectUniqueIds(templates, "templates");
  expectUniqueIds(generatedDocuments, "generatedDocuments");
  expectUniqueIds(notifications, "notifications");
  expectUniqueIds(backup.activities, "activities");
  expectUniqueIds(binaries, "binaries");
}

export function validateWorkspaceBackup(value: unknown): WorkspaceBackup {
  const row = expectRecord(value, "root");
  expectExactKeys(row, ENVELOPE_KEYS, "root");
  if (row.product !== "GAHub") invalid("product", "harus bernilai GAHub");
  if (row.backupVersion !== BACKUP_FORMAT_VERSION) invalid("backupVersion", "harus bernilai 2");
  const exportedAt = expectTimestamp(row.exportedAt, "exportedAt");
  const workspaceId = expectUuid(row.workspaceId, "workspaceId");
  const workspace = validateWorkspace(row.workspace, workspaceId, "workspace");
  const settings = validateSettings(row.settings, "settings");
  if (
    workspace.name !== settings.name
    || workspace.timezone !== settings.timezone
    || workspace.settings.unitName !== settings.unitName
    || workspace.settings.signatoryTitle !== settings.signatoryTitle
    || workspace.settings.address !== settings.address
    || workspace.settings.theme !== settings.theme
  ) {
    invalid("settings", "tidak cocok dengan pengaturan workspace");
  }

  const records = expectArray(row.records, "records", MAX_BACKUP_ROWS_PER_TABLE, (item, index) => validateDocument(item, workspaceId, "records[" + index + "]"));
  const attachments = expectArray(row.attachments, "attachments", MAX_BACKUP_ROWS_PER_TABLE, (item, index) => validateAttachment(item, workspaceId, "attachments[" + index + "]"));
  const renewals = expectArray(row.renewals, "renewals", MAX_BACKUP_ROWS_PER_TABLE, (item, index) => validateRenewal(item, workspaceId, "renewals[" + index + "]"));
  const tasks = expectArray(row.tasks, "tasks", MAX_BACKUP_ROWS_PER_TABLE, (item, index) => validateTask(item, workspaceId, "tasks[" + index + "]"));
  const templates = expectArray(row.templates, "templates", MAX_BACKUP_ROWS_PER_TABLE, (item, index) => validateTemplate(item, workspaceId, "templates[" + index + "]"));
  const generatedDocuments = expectArray(row.generatedDocuments, "generatedDocuments", MAX_BACKUP_ROWS_PER_TABLE, (item, index) => validateGeneratedDocument(item, workspaceId, "generatedDocuments[" + index + "]"));
  const notifications = expectArray(row.notifications, "notifications", MAX_BACKUP_ROWS_PER_TABLE, (item, index) => validateNotification(item, workspaceId, "notifications[" + index + "]"));
  const activities = expectArray(row.activities, "activities", MAX_BACKUP_ROWS_PER_TABLE, (item, index) => validateActivity(item, workspaceId, "activities[" + index + "]"));
  const binaries = expectArray(row.binaries, "binaries", MAX_BACKUP_BINARIES, (item, index) => validateBinary(item, workspaceId, "binaries[" + index + "]"));
  const totalBinaryBytes = binaries.reduce((total, binary) => total + binary.sizeBytes, 0);
  if (totalBinaryBytes > MAX_TOTAL_BINARY_BYTES) invalid("binaries", "melebihi batas total ukuran biner");

  const backup: WorkspaceBackup = {
    product: "GAHub",
    backupVersion: BACKUP_FORMAT_VERSION,
    exportedAt,
    workspaceId,
    workspace,
    settings,
    records,
    attachments,
    renewals,
    tasks,
    templates,
    generatedDocuments,
    notifications,
    activities,
    binaries,
  };
  validateReferences(backup, records, attachments, renewals, tasks, templates, generatedDocuments, notifications, binaries);
  return backup;
}

export function parseWorkspaceBackup(text: string, maxBytes = MAX_BACKUP_JSON_BYTES): WorkspaceBackup {
  if (typeof text !== "string") invalid("file", "harus berupa teks JSON");
  if (text.length > maxBytes || new TextEncoder().encode(text).byteLength > maxBytes) invalid("file", "melebihi batas ukuran JSON");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    invalid("file", "bukan JSON yang dapat dibaca");
  }
  return validateWorkspaceBackup(parsed);
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (!(bytes instanceof Uint8Array)) invalid("bytes", "harus berupa Uint8Array");
  if (bytes.byteLength > MAX_BINARY_BYTES) invalid("bytes", "melebihi batas ukuran biner");
  const chunks: string[] = [];
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
    const end = Math.min(offset + chunkSize, bytes.byteLength);
    let chunk = "";
    for (let index = offset; index < end; index += 1) chunk += String.fromCharCode(bytes[index]);
    chunks.push(chunk);
  }
  return btoa(chunks.join(""));
}

export function base64ToBytes(value: string, maxBytes = MAX_BINARY_BYTES): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string") invalid("base64", "harus berupa teks");
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) invalid("maxBytes", "harus berupa batas yang valid");
  if (value.length > 4 * Math.ceil(maxBytes / 3) || !BASE64_PATTERN.test(value)) invalid("base64", "memiliki format yang tidak valid");
  if (value.length === 0) return new Uint8Array();
  let binary: string;
  try {
    binary = atob(value);
  } catch {
    invalid("base64", "memiliki format yang tidak valid");
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  if (bytes.byteLength > maxBytes || bytesToBase64(bytes) !== value) invalid("base64", "memiliki padding atau bit yang tidak canonical");
  return bytes;
}

export function decodeBase64(value: string, maxBytes = MAX_BINARY_BYTES): Uint8Array<ArrayBuffer> {
  return base64ToBytes(value, maxBytes);
}

export function buildStagedStoragePath(targetWorkspaceId: string, restoreId: string, binaryId: string): string {
  const workspaceId = expectUuid(targetWorkspaceId, "targetWorkspaceId");
  const restoreUuid = expectUuid(restoreId, "restoreId");
  const id = expectUuid(binaryId, "binaryId");
  return workspaceId + "/restore/" + restoreUuid + "/" + id;
}

export function createRestorePayload(input: WorkspaceBackup, targetWorkspaceId: string, restoreId: string): WorkspaceRestorePayload {
  const backup = validateWorkspaceBackup(input);
  const workspaceId = expectUuid(targetWorkspaceId, "targetWorkspaceId");
  const restoreUuid = expectUuid(restoreId, "restoreId");
  if (backup.workspaceId.toLowerCase() !== workspaceId.toLowerCase()) invalid("targetWorkspaceId", "harus sama dengan workspace backup");
  const pathFor = (sourcePath: string): string => {
    const binary = backup.binaries.find((item) => item.sourcePath === sourcePath);
    if (!binary) invalid("storage path", "memiliki referensi biner yang tidak ada");
    return buildStagedStoragePath(workspaceId, restoreUuid, binary.id);
  };
  return {
    product: backup.product,
    backupVersion: backup.backupVersion,
    exportedAt: backup.exportedAt,
    workspaceId,
    restoreId: restoreUuid,
    workspace: { ...backup.workspace, id: workspaceId },
    settings: backup.settings,
    records: backup.records.map((record) => ({ ...record, workspace_id: workspaceId })),
    attachments: backup.attachments.map((file) => ({ ...file, workspace_id: workspaceId, storage_path: pathFor(file.storage_path) })),
    renewals: backup.renewals.map((renewal) => ({ ...renewal, workspace_id: workspaceId })),
    tasks: backup.tasks.map((task) => ({ ...task, workspace_id: workspaceId })),
    templates: backup.templates.map((template) => ({ ...template, workspace_id: workspaceId, storage_path: template.storage_path ? pathFor(template.storage_path) : null })),
    generatedDocuments: backup.generatedDocuments.map((generated) => ({ ...generated, workspace_id: workspaceId, output_storage_path: generated.output_storage_path ? pathFor(generated.output_storage_path) : null })),
    notifications: backup.notifications.map((notification) => ({ ...notification, workspace_id: workspaceId })),
    activities: backup.activities.map((activity) => ({ ...activity, workspace_id: workspaceId })),
  };
}

export function summarizeWorkspaceBackup(input: WorkspaceBackup): WorkspaceBackupSummary {
  const backup = validateWorkspaceBackup(input);
  return {
    records: backup.records.length,
    attachments: backup.attachments.length,
    renewals: backup.renewals.length,
    tasks: backup.tasks.length,
    templates: backup.templates.length,
    generatedDocuments: backup.generatedDocuments.length,
    notifications: backup.notifications.length,
    activities: backup.activities.length,
    binaries: backup.binaries.length,
    binaryBytes: backup.binaries.reduce((total, binary) => total + binary.sizeBytes, 0),
  };
}
