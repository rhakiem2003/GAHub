import { createContext } from "react";
import type { WorkspaceBackup } from "../shared/lib/backup";
import type {
  ActivityRecord,
  DocumentTemplateRecord,
  GeneratedDocument,
  LegalFormValues,
  LegalRecord,
  TaskFormValues,
  TaskRecord,
  WorkspaceData,
  WorkspaceSettings,
} from "../domain/models";

export interface WorkspaceContextValue {
  data: WorkspaceData | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  exportFullBackup: () => Promise<WorkspaceBackup>;
  restoreFullBackup: (input: WorkspaceBackup) => Promise<void>;
  createLegalRecord: (values: LegalFormValues) => Promise<LegalRecord>;
  updateLegalRecord: (id: string, values: LegalFormValues) => Promise<void>;
  archiveLegalRecord: (record: LegalRecord) => Promise<void>;
  deleteLegalRecord: (record: LegalRecord) => Promise<void>;
  uploadDocumentFile: (documentId: string, file: File) => Promise<void>;
  getDocumentFileUrl: (fileId: string) => Promise<string>;
  uploadTemplateFile: (file: File) => Promise<DocumentTemplateRecord>;
  getTemplateFile: () => Promise<{ template: DocumentTemplateRecord; blob: Blob } | null>;
  createTask: (values: TaskFormValues) => Promise<TaskRecord>;
  updateTask: (task: TaskRecord) => Promise<void>;
  deleteTask: (task: TaskRecord) => Promise<void>;
  createGeneratedDocument: (values: Omit<GeneratedDocument, "id" | "workspaceId" | "createdAt">, file?: Blob) => Promise<void>;
  getGeneratedDocumentUrl: (documentId: string) => Promise<string>;
  saveSettings: (settings: WorkspaceSettings) => Promise<void>;
  addActivity: (action: string, entity: string, entityId?: string | null, metadata?: Record<string, unknown>) => Promise<ActivityRecord>;
  createReminderEvents: (todayISO: string) => Promise<void>;
  markReminderShown: (dedupeKey: string) => Promise<void>;
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
