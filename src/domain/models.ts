export type ThemeMode = "light" | "dark";
export type LegalKind = "STNK" | "NIB" | "Izin" | "Kontrak" | "Asuransi" | "Surat" | "Dokumen Kendaraan" | "Lainnya";
export type LegalStatus = "expired" | "critical" | "soon" | "safe" | "undetermined";
export type TaskPriority = "Tinggi" | "Sedang" | "Rendah";
export type TaskStatus = "Belum Mulai" | "Berjalan" | "Selesai" | "Ditunda" | "Dibatalkan";
export type TaskCategory = "Operasional" | "Administrasi" | "Follow-up" | "Pemeliharaan" | "Lainnya";

export interface WorkspaceSettings {
  name: string;
  ownerName: string;
  unitName: string;
  signatoryTitle: string;
  address: string;
  timezone: string;
  theme: ThemeMode;
}

export interface LegalRecord {
  id: string;
  workspaceId: string;
  kind: LegalKind;
  name: string;
  number: string;
  vehicleNumber: string;
  owner: string;
  entity: string;
  issuedAt?: string | null;
  expiresAt?: string | null;
  notes?: string;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  files: DocumentFile[];
  renewals: RenewalHistory[];
}

export interface DocumentFile {
  id: string;
  documentId: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: string;
  signedUrl?: string;
}

export interface RenewalHistory {
  id: string;
  documentId: string;
  previousExpiry?: string | null;
  newExpiry?: string | null;
  note: string;
  createdAt: string;
}

export interface TaskRecord {
  id: string;
  workspaceId: string;
  title: string;
  details: string;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  startAt?: string | null;
  dueAt?: string | null;
  notes: string;
  linkedEntityType?: string | null;
  linkedEntityId?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentTemplateRecord {
  id: string;
  workspaceId: string;
  templateKey: string;
  name: string;
  version: number;
  storagePath: string;
  createdAt: string;
}

export interface GeneratedDocument {
  id: string;
  workspaceId: string;
  templateId: string;
  templateName: string;
  templateVersion: number;
  inputSnapshot: Record<string, unknown>;
  fileName: string;
  outputStoragePath?: string | null;
  createdAt: string;
}

export interface ActivityRecord {
  id: string;
  workspaceId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  workspaceId: string;
  eventType: string;
  targetEntityType: string;
  targetEntityId: string;
  plannedAt: string;
  executedAt?: string | null;
  status: "planned" | "shown" | "dismissed" | "cancelled" | "failed";
  attemptCount: number;
  errorMessage?: string | null;
  dedupeKey: string;
}

export interface WorkspaceData {
  workspaceId: string;
  settings: WorkspaceSettings;
  template: DocumentTemplateRecord | null;
  legalRecords: LegalRecord[];
  tasks: TaskRecord[];
  generatedDocuments: GeneratedDocument[];
  activities: ActivityRecord[];
  notifications: NotificationRecord[];
}

export interface LegalFormValues {
  kind: LegalKind;
  name: string;
  number: string;
  vehicleNumber: string;
  owner: string;
  entity: string;
  issuedAt: string;
  expiresAt: string;
  notes: string;
}

export interface TaskFormValues {
  title: string;
  details: string;
  category: TaskCategory;
  priority: TaskPriority;
  startAt: string;
  dueAt: string;
  notes: string;
  linkedEntityType: string;
  linkedEntityId: string;
}
