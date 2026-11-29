import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActivityRecord,
  DocumentTemplateRecord,
  NotificationRecord,
  DocumentFile,
  GeneratedDocument,
  LegalFormValues,
  LegalRecord,
  RenewalHistory,
  TaskFormValues,
  TaskRecord,
  WorkspaceData,
  WorkspaceSettings,
} from "../domain/models";
import { supabase } from "../infrastructure/supabase/client";
import {
  BACKUP_FORMAT_VERSION,
  MAX_BACKUP_BINARIES,
  MAX_BACKUP_JSON_BYTES,
  MAX_BACKUP_ROWS_PER_TABLE,
  MAX_BINARY_BYTES,
  MAX_TOTAL_BINARY_BYTES,
  buildStagedStoragePath,
  bytesToBase64,
  createRestorePayload,
  decodeBase64,
  validateWorkspaceBackup,
  type WorkspaceBackup,
} from "../shared/lib/backup";
import { deleteDocumentAndStoredFiles } from "../shared/lib/documentDeletion";
import { useAuth } from "./useAuth";
import { WorkspaceContext } from "./WorkspaceContext";

type DbRow = Record<string, unknown>;

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}
function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}
function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value || 0);
}

function mapFile(row: DbRow): DocumentFile {
  return {
    id: asString(row.id),
    documentId: asString(row.document_id),
    storagePath: asString(row.storage_path),
    fileName: asString(row.file_name),
    mimeType: asString(row.mime_type),
    sizeBytes: asNumber(row.size_bytes),
    createdAt: asString(row.created_at),
    uploadedBy: asString(row.uploaded_by),
  };
}

function mapRenewal(row: DbRow): RenewalHistory {
  return {
    id: asString(row.id),
    documentId: asString(row.document_id),
    previousExpiry: asNullableString(row.previous_expiry),
    newExpiry: asNullableString(row.new_expiry),
    note: asString(row.note),
    createdAt: asString(row.created_at),
  };
}

function mapLegal(row: DbRow, files: DocumentFile[], renewals: RenewalHistory[]): LegalRecord {
  const id = asString(row.id);
  return {
    id,
    workspaceId: asString(row.workspace_id),
    kind: asString(row.document_type, "Lainnya") as LegalRecord["kind"],
    name: asString(row.name),
    number: asString(row.number),
    vehicleNumber: asString(row.vehicle_number),
    owner: asString(row.owner_name),
    entity: asString(row.entity_name),
    issuedAt: asNullableString(row.issued_at),
    expiresAt: asNullableString(row.expires_at),
    notes: asString(row.notes),
    archivedAt: asNullableString(row.archived_at),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
    files: files.filter((item) => item.documentId === id),
    renewals: renewals.filter((item) => item.documentId === id),
  };
}

function mapTask(row: DbRow): TaskRecord {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    title: asString(row.title),
    details: asString(row.details),
    category: asString(row.category, "Operasional") as TaskRecord["category"],
    priority: asString(row.priority, "Sedang") as TaskRecord["priority"],
    status: asString(row.status, "Belum Mulai") as TaskRecord["status"],
    startAt: asNullableString(row.start_at),
    dueAt: asNullableString(row.due_at),
    notes: asString(row.notes),
    linkedEntityType: asNullableString(row.linked_entity_type),
    linkedEntityId: asNullableString(row.linked_entity_id),
    completedAt: asNullableString(row.completed_at),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function mapTemplate(row: DbRow): DocumentTemplateRecord {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    templateKey: asString(row.template_key),
    name: asString(row.name),
    version: asNumber(row.version),
    storagePath: asString(row.storage_path),
    createdAt: asString(row.created_at),
  };
}

function mapGenerated(row: DbRow): GeneratedDocument {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    templateId: asString(row.template_id),
    templateName: asString(row.template_key),
    templateVersion: asNumber(row.template_version || 1),
    inputSnapshot: (row.input_snapshot && typeof row.input_snapshot === "object" ? row.input_snapshot : {}) as Record<string, unknown>,
    fileName: asString(row.file_name),
    outputStoragePath: asNullableString(row.output_storage_path),
    createdAt: asString(row.created_at),
  };
}

function mapActivity(row: DbRow): ActivityRecord {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    action: asString(row.action),
    entity: asString(row.entity),
    entityId: asNullableString(row.entity_id),
    createdAt: asString(row.created_at),
  };
}

function mapNotification(row: DbRow): NotificationRecord {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    eventType: asString(row.event_type),
    targetEntityType: asString(row.target_entity_type),
    targetEntityId: asString(row.target_entity_id),
    plannedAt: asString(row.planned_at),
    executedAt: asNullableString(row.executed_at),
    status: asString(row.status, "planned") as NotificationRecord["status"],
    attemptCount: asNumber(row.attempt_count),
    errorMessage: asNullableString(row.error_message),
    dedupeKey: asString(row.dedupe_key),
  };
}

function safeFileName(value: string): string {
  return value.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(0, 100) || "lampiran";
}

const PRIVATE_BUCKET = "gahub-private";
const PAGE_SIZE = 1000;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
type WorkspaceTable = "document_records" | "document_files" | "renewal_history" | "tasks" | "generated_documents" | "audit_logs" | "notification_events" | "document_templates";
type WorkspaceOrderColumn = "created_at" | "planned_at" | "version";

async function readAllWorkspaceRows(
  client: SupabaseClient,
  table: WorkspaceTable,
  workspaceId: string,
  orderColumn: WorkspaceOrderColumn,
): Promise<DbRow[]> {
  const rows: DbRow[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await client.from(table).select("*")
      .eq("workspace_id", workspaceId)
      .order(orderColumn, { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data || []) as unknown as DbRow[];
    rows.push(...page);
    offset += page.length;
    if (rows.length > MAX_BACKUP_ROWS_PER_TABLE) throw new Error("Data workspace melebihi batas 20.000 baris per tabel.");
    if (page.length === 0) break;
  }
  return rows;
}

async function readActiveMemberships(client: SupabaseClient, userId: string): Promise<Array<{ workspaceId: string; role: string }>> {
  const memberships: Array<{ workspaceId: string; role: string }> = [];
  let offset = 0;
  while (true) {
    const { data, error } = await client.from("workspace_members").select("workspace_id, role")
      .eq("user_id", userId).eq("status", "active")
      .order("workspace_id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data || []) as unknown as Array<{ workspace_id: string; role: string }>;
    memberships.push(...page.map((item) => ({ workspaceId: asString(item.workspace_id), role: asString(item.role) })));
    offset += page.length;
    if (page.length === 0) break;
  }
  return memberships;
}

async function requireSingleActiveWorkspace(client: SupabaseClient, userId: string): Promise<{ workspaceId: string; role: string }> {
  const memberships = await readActiveMemberships(client, userId);
  if (memberships.length === 0) throw new Error("Akun ini belum memiliki workspace GA. Buat workspace melalui proses onboarding terlebih dahulu.");
  if (memberships.length !== 1) throw new Error("Akun ini memiliki lebih dari satu workspace aktif. Restore hanya didukung untuk akun dengan tepat satu workspace.");
  return memberships[0];
}

async function removeStagedFiles(client: SupabaseClient, paths: string[]): Promise<void> {
  for (let index = 0; index < paths.length; index += 100) {
    const { error } = await client.storage.from(PRIVATE_BUCKET).remove(paths.slice(index, index + 100));
    if (error) console.error("GAHub: file staging restore tidak berhasil dibersihkan.", error);
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase || !session?.user.id) {
      setData(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const membership = await requireSingleActiveWorkspace(supabase, session.user.id);
      const workspaceId = membership.workspaceId;
      const [
        workspaceResult,
        profileResult,
        documentsResult,
        filesResult,
        renewalsResult,
        tasksResult,
        generatedResult,
        activitiesResult,
        notificationsResult,
        templateResult,
      ] = await Promise.all([
        supabase.from("workspaces").select("id,name,timezone,settings,created_at,updated_at").eq("id", workspaceId).single(),
        supabase.from("profiles").select("display_name").eq("user_id", session.user.id).maybeSingle(),
        readAllWorkspaceRows(supabase, "document_records", workspaceId, "created_at"),
        readAllWorkspaceRows(supabase, "document_files", workspaceId, "created_at"),
        readAllWorkspaceRows(supabase, "renewal_history", workspaceId, "created_at"),
        readAllWorkspaceRows(supabase, "tasks", workspaceId, "created_at"),
        readAllWorkspaceRows(supabase, "generated_documents", workspaceId, "created_at"),
        readAllWorkspaceRows(supabase, "audit_logs", workspaceId, "created_at"),
        readAllWorkspaceRows(supabase, "notification_events", workspaceId, "planned_at"),
        supabase.from("document_templates").select("id,workspace_id,template_key,name,version,storage_path,created_at").eq("workspace_id", workspaceId).eq("template_key", "surat-pengantar-sik").eq("is_active", true).order("version", { ascending: false }).limit(1).maybeSingle(),
      ]);

      const results = [workspaceResult, profileResult, templateResult];
      for (const result of results) if (result.error) throw result.error;

      const workspace = workspaceResult.data as unknown as DbRow;
      const profile = (profileResult.data || {}) as unknown as DbRow;
      const settings = (workspace.settings && typeof workspace.settings === "object" ? workspace.settings : {}) as DbRow;
      const files = filesResult.map(mapFile);
      const renewals = renewalsResult.map(mapRenewal);
      const documents = documentsResult.map((row) => mapLegal(row, files, renewals));
      const nextData: WorkspaceData = {
        workspaceId,
        template: templateResult.data ? mapTemplate(templateResult.data as unknown as DbRow) : null,
        settings: {
          name: asString(workspace.name, "Workspace GA Saya"),
          ownerName: asString(profile.display_name, session.user.email?.split("@")[0] || "Owner"),
          unitName: asString(settings.unitName, "GENERAL AFFAIR"),
          signatoryTitle: asString(settings.signatoryTitle, "General Affair"),
          address: asString(settings.address),
          timezone: asString(workspace.timezone, "Asia/Jakarta"),
          theme: asString(settings.theme, "light") === "dark" ? "dark" : "light",
        },
        legalRecords: documents,
        tasks: tasksResult.map(mapTask),
        generatedDocuments: generatedResult.map(mapGenerated),
        activities: activitiesResult.map(mapActivity),
        notifications: notificationsResult.map(mapNotification),
      };
      setData(nextData);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Data workspace tidak dapat dimuat.";
      setError(message);
      setData(null);
    } finally {
      setIsLoading(false);
    }
  }, [session]);

  const exportFullBackup = useCallback(async (): Promise<WorkspaceBackup> => {
    if (!supabase || !session?.user.id) throw new Error("Workspace belum siap.");
    const membership = await requireSingleActiveWorkspace(supabase, session.user.id);
    const workspaceId = membership.workspaceId;
    const [
      workspaceResult,
      profileResult,
      documentRows,
      fileRows,
      renewalRows,
      taskRows,
      templateRows,
      generatedRows,
      notificationRows,
      activityRows,
    ] = await Promise.all([
      supabase.from("workspaces").select("id,name,timezone,settings,created_at,updated_at").eq("id", workspaceId).single(),
      supabase.from("profiles").select("display_name").eq("user_id", session.user.id).maybeSingle(),
      readAllWorkspaceRows(supabase, "document_records", workspaceId, "created_at"),
      readAllWorkspaceRows(supabase, "document_files", workspaceId, "created_at"),
      readAllWorkspaceRows(supabase, "renewal_history", workspaceId, "created_at"),
      readAllWorkspaceRows(supabase, "tasks", workspaceId, "created_at"),
      readAllWorkspaceRows(supabase, "document_templates", workspaceId, "version"),
      readAllWorkspaceRows(supabase, "generated_documents", workspaceId, "created_at"),
      readAllWorkspaceRows(supabase, "notification_events", workspaceId, "planned_at"),
      readAllWorkspaceRows(supabase, "audit_logs", workspaceId, "created_at"),
    ]);
    const results = [workspaceResult, profileResult];
    for (const result of results) if (result.error) throw result.error;
    if (!workspaceResult.data) throw new Error("Workspace tidak ditemukan.");

    const workspace = workspaceResult.data as unknown as DbRow;
    const profile = (profileResult.data || {}) as unknown as DbRow;
    const rawSettings = (workspace.settings && typeof workspace.settings === "object" ? workspace.settings : {}) as DbRow;
    const workspaceSettings = {
      unitName: asString(rawSettings.unitName, "GENERAL AFFAIR"),
      signatoryTitle: asString(rawSettings.signatoryTitle, "General Affair"),
      address: asString(rawSettings.address),
      theme: asString(rawSettings.theme, "light") === "dark" ? "dark" as const : "light" as const,
    };
    const settings = {
      name: asString(workspace.name, "Workspace GA Saya"),
      ownerName: asString(profile.display_name, session.user.email?.split("@")[0] || "Owner"),
      ...workspaceSettings,
      timezone: asString(workspace.timezone, "Asia/Jakarta"),
    };
    const attachments = fileRows as unknown as WorkspaceBackup["attachments"];
    const templates = templateRows as unknown as WorkspaceBackup["templates"];
    const generatedDocuments = generatedRows as unknown as WorkspaceBackup["generatedDocuments"];
    const references: Array<{ kind: "attachment" | "template" | "generated"; sourcePath: string; fileName: string; mimeType: string; expectedSize: number | null }> = [
      ...attachments.map((file) => ({
        kind: "attachment" as const,
        sourcePath: file.storage_path,
        fileName: file.file_name,
        mimeType: file.mime_type,
        expectedSize: file.size_bytes,
      })),
      ...templates.flatMap((template) => template.storage_path ? [{
        kind: "template" as const,
        sourcePath: template.storage_path,
        fileName: template.template_key + "-v" + template.version + ".docx",
        mimeType: DOCX_MIME,
        expectedSize: null,
      }] : []),
      ...generatedDocuments.flatMap((generated) => generated.output_storage_path ? [{
        kind: "generated" as const,
        sourcePath: generated.output_storage_path,
        fileName: generated.file_name,
        mimeType: DOCX_MIME,
        expectedSize: null,
      }] : []),
    ];

    const binaryByPath = new Map<string, WorkspaceBackup["binaries"][number]>();
    let totalBinaryBytes = 0;
    for (const reference of references) {
      if (binaryByPath.has(reference.sourcePath)) continue;
      if (binaryByPath.size >= MAX_BACKUP_BINARIES) throw new Error("Jumlah file privat melebihi batas 5.000 biner.");
      const { data: blob, error: downloadError } = await supabase.storage.from(PRIVATE_BUCKET).download(reference.sourcePath);
      if (downloadError) throw downloadError;
      if (!blob) throw new Error("File privat tidak dapat diunduh: " + reference.sourcePath);
      if (blob.size > MAX_BINARY_BYTES) throw new Error("File privat melebihi batas 10 MB: " + reference.fileName);
      if (reference.expectedSize !== null && reference.expectedSize !== blob.size) {
        throw new Error("Ukuran file privat tidak cocok dengan metadata: " + reference.fileName);
      }
      totalBinaryBytes += blob.size;
      if (totalBinaryBytes > MAX_TOTAL_BINARY_BYTES) throw new Error("Total isi file backup melebihi batas 64 MB.");
      const bytes = new Uint8Array(await blob.arrayBuffer());
      binaryByPath.set(reference.sourcePath, {
        id: crypto.randomUUID(),
        kind: reference.kind,
        sourcePath: reference.sourcePath,
        fileName: reference.fileName,
        mimeType: reference.mimeType,
        sizeBytes: bytes.byteLength,
        dataBase64: bytesToBase64(bytes),
      });
    }

    const backup = validateWorkspaceBackup({
      product: "GAHub",
      backupVersion: BACKUP_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      workspaceId,
      workspace: {
        id: asString(workspace.id),
        name: settings.name,
        timezone: settings.timezone,
        settings: workspaceSettings,
        created_at: asString(workspace.created_at),
        updated_at: asString(workspace.updated_at),
      },
      settings,
      records: documentRows as unknown as WorkspaceBackup["records"],
      attachments,
      renewals: renewalRows as unknown as WorkspaceBackup["renewals"],
      tasks: taskRows as unknown as WorkspaceBackup["tasks"],
      templates,
      generatedDocuments,
      notifications: notificationRows as unknown as WorkspaceBackup["notifications"],
      activities: activityRows as unknown as WorkspaceBackup["activities"],
      binaries: Array.from(binaryByPath.values()),
    });
    if (new TextEncoder().encode(JSON.stringify(backup)).byteLength > MAX_BACKUP_JSON_BYTES) {
      throw new Error("Backup JSON melebihi batas 128 MB. Kurangi data workspace sebelum mengekspor.");
    }
    return backup;
  }, [session]);

  const restoreFullBackup = useCallback(async (input: WorkspaceBackup): Promise<void> => {
    const backup = validateWorkspaceBackup(input);
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    if (backup.workspaceId.toLowerCase() !== data.workspaceId.toLowerCase()) {
      throw new Error("Backup berasal dari workspace lain. Restore hanya dapat mengganti data workspace saat ini.");
    }
    const membership = await requireSingleActiveWorkspace(supabase, session.user.id);
    if (membership.workspaceId.toLowerCase() !== data.workspaceId.toLowerCase() || membership.role !== "owner") {
      throw new Error("Hanya owner workspace aktif yang dapat melakukan restore.");
    }

    const restoreId = crypto.randomUUID();
    const payload = createRestorePayload(backup, data.workspaceId, restoreId);
    const stagedPaths: string[] = [];
    try {
      for (const binary of backup.binaries) {
        const bytes = decodeBase64(binary.dataBase64, binary.sizeBytes);
        const path = buildStagedStoragePath(data.workspaceId, restoreId, binary.id);
        const { error: uploadError } = await supabase.storage.from(PRIVATE_BUCKET).upload(
          path,
          new Blob([bytes], { type: binary.mimeType }),
          { contentType: binary.mimeType, upsert: false },
        );
        if (uploadError) throw uploadError;
        stagedPaths.push(path);
      }
      const { error: restoreError } = await supabase.rpc("restore_workspace_backup", { payload });
      if (restoreError) throw restoreError;
    } catch (cause) {
      await removeStagedFiles(supabase, stagedPaths);
      throw cause;
    }
    await refresh();
  }, [session, data, refresh]);

  useEffect(() => {
    const request = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(request);
  }, [refresh]);

  const addActivity = useCallback(async (
    action: string,
    entity: string,
    entityId?: string | null,
    metadata: Record<string, unknown> = {},
  ): Promise<ActivityRecord> => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const { data: row, error: auditError } = await supabase.from("audit_logs").insert({
      workspace_id: data.workspaceId,
      actor_id: session.user.id,
      action,
      entity,
      entity_id: entityId || null,
      metadata,
    }).select("*").single();
    if (auditError) throw auditError;
    const activity = mapActivity(row as unknown as DbRow);
    setData((current) => current ? { ...current, activities: [activity, ...current.activities].slice(0, 50) } : current);
    return activity;
  }, [session, data]);

  const createLegalRecord = useCallback(async (values: LegalFormValues) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const now = new Date().toISOString();
    const { data: row, error: insertError } = await supabase.from("document_records").insert({
      workspace_id: data.workspaceId,
      document_type: values.kind,
      name: values.name.trim(),
      number: values.number.trim(),
      vehicle_number: values.vehicleNumber.trim(),
      owner_name: values.owner.trim(),
      entity_name: values.entity.trim(),
      issued_at: values.issuedAt || null,
      expires_at: values.expiresAt || null,
      notes: values.notes.trim(),
      created_by: session.user.id,
      updated_by: session.user.id,
      created_at: now,
      updated_at: now,
    }).select("*").single();
    if (insertError) throw insertError;
    const record = mapLegal(row as unknown as DbRow, [], []);
    await addActivity("Menambahkan dokumen", "Dokumen", record.id, { name: record.name, type: record.kind });
    await refresh();
    return record;
  }, [session, data, addActivity, refresh]);

  const updateLegalRecord = useCallback(async (id: string, values: LegalFormValues) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const { error: updateError } = await supabase.from("document_records").update({
      document_type: values.kind,
      name: values.name.trim(),
      number: values.number.trim(),
      vehicle_number: values.vehicleNumber.trim(),
      owner_name: values.owner.trim(),
      entity_name: values.entity.trim(),
      issued_at: values.issuedAt || null,
      expires_at: values.expiresAt || null,
      notes: values.notes.trim(),
      updated_by: session.user.id,
      updated_at: new Date().toISOString(),
    }).eq("id", id).eq("workspace_id", data.workspaceId);
    if (updateError) throw updateError;
    await addActivity("Memperbarui dokumen", "Dokumen", id, { name: values.name.trim() });
    await refresh();
  }, [session, data, addActivity, refresh]);

  const archiveLegalRecord = useCallback(async (record: LegalRecord) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const { error: updateError } = await supabase.from("document_records").update({
      archived_at: new Date().toISOString(),
      updated_by: session.user.id,
      updated_at: new Date().toISOString(),
    }).eq("id", record.id).eq("workspace_id", data.workspaceId);
    if (updateError) throw updateError;
    await addActivity("Mengarsipkan dokumen", "Dokumen", record.id, { name: record.name });
    await refresh();
  }, [session, data, addActivity, refresh]);

  const deleteLegalRecord = useCallback(async (record: LegalRecord) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const client = supabase;
    const { cleanupErrors } = await deleteDocumentAndStoredFiles(
      record.files.map((file) => file.storagePath),
      async () => {
        const { error: deleteError } = await client.from("document_records").delete()
          .eq("id", record.id).eq("workspace_id", data.workspaceId);
        if (deleteError) throw deleteError;
      },
      async (paths) => {
        const { error: removeError } = await client.storage.from(PRIVATE_BUCKET).remove(paths);
        if (removeError) throw removeError;
      },
    );
    if (cleanupErrors.length) {
      console.error("GAHub: dokumen dihapus, tetapi file privat belum berhasil dibersihkan.", cleanupErrors);
    }
    await addActivity("Menghapus dokumen", "Dokumen", record.id, { name: record.name });
    await refresh();
  }, [session, data, addActivity, refresh]);

  const uploadDocumentFile = useCallback(async (documentId: string, file: File) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const allowed = new Set([
      "application/pdf",
      "image/jpeg",
      "image/png",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ]);
    if (!allowed.has(file.type)) throw new Error("Format file tidak didukung. Gunakan PDF, JPG, PNG, DOCX, atau XLSX.");
    if (file.size > 10 * 1024 * 1024) throw new Error("Ukuran file melebihi batas 10 MB.");
    const path = data.workspaceId + "/" + documentId + "/" + crypto.randomUUID() + "_" + safeFileName(file.name);
    const { error: storageError } = await supabase.storage.from("gahub-private").upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (storageError) throw storageError;
    const { error: rowError } = await supabase.from("document_files").insert({
      workspace_id: data.workspaceId,
      document_id: documentId,
      storage_path: path,
      file_name: file.name,
      mime_type: file.type,
      size_bytes: file.size,
      uploaded_by: session.user.id,
    });
    if (rowError) {
      await supabase.storage.from("gahub-private").remove([path]);
      throw rowError;
    }
    await addActivity("Mengunggah lampiran", "Dokumen", documentId, { fileName: file.name });
    await refresh();
  }, [session, data, addActivity, refresh]);

  const getDocumentFileUrl = useCallback(async (fileId: string) => {
    if (!supabase || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const file = data.legalRecords.flatMap((record) => record.files).find((item) => item.id === fileId);
    if (!file) throw new Error("Lampiran tidak ditemukan.");
    const { data: signed, error: signError } = await supabase.storage.from("gahub-private")
      .createSignedUrl(file.storagePath, 300);
    if (signError) throw signError;
    return signed.signedUrl;
  }, [data]);

  const currentTemplate = data?.template;
  const getTemplateFile = useCallback(async () => {
    if (!supabase || !currentTemplate) return null;
    const { data: blob, error: downloadError } = await supabase.storage.from("gahub-private").download(currentTemplate.storagePath);
    if (downloadError) throw downloadError;
    return { template: currentTemplate, blob };
  }, [currentTemplate]);

  const uploadTemplateFile = useCallback(async (file: File): Promise<DocumentTemplateRecord> => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    if (!file.name.toLowerCase().endsWith(".docx")) throw new Error("Template harus berupa file DOCX.");
    if (file.size === 0 || file.size > 10 * 1024 * 1024) throw new Error("Ukuran template harus lebih dari 0 dan maksimal 10 MB.");

    const { data: versions, error: versionsError } = await supabase.from("document_templates")
      .select("version")
      .eq("workspace_id", data.workspaceId)
      .eq("template_key", "surat-pengantar-sik")
      .order("version", { ascending: false })
      .limit(1);
    if (versionsError) throw versionsError;
    const nextVersion = asNumber(versions?.[0]?.version) + 1;
    const storagePath = data.workspaceId + "/templates/surat-pengantar-sik/v" + nextVersion + "_" + safeFileName(file.name);
    const { error: uploadError } = await supabase.storage.from("gahub-private").upload(storagePath, file, {
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      upsert: false,
    });
    if (uploadError) throw uploadError;

    const { data: row, error: insertError } = await supabase.from("document_templates").insert({
      workspace_id: data.workspaceId,
      template_key: "surat-pengantar-sik",
      name: "Surat Pengantar SIK",
      version: nextVersion,
      schema: { sourceFileName: file.name },
      storage_path: storagePath,
      is_system: false,
      is_active: true,
      created_by: session.user.id,
    }).select("id,workspace_id,template_key,name,version,storage_path,created_at").single();
    if (insertError) {
      await supabase.storage.from("gahub-private").remove([storagePath]);
      throw insertError;
    }

    const template = mapTemplate(row as unknown as DbRow);
    const { error: deactivateError } = await supabase.from("document_templates").update({ is_active: false })
      .eq("workspace_id", data.workspaceId)
      .eq("template_key", "surat-pengantar-sik")
      .neq("id", template.id);
    if (deactivateError) console.error("GAHub: versi lama template tidak berhasil dinonaktifkan.", deactivateError);

    await addActivity("Memperbarui template surat", "Template", template.id, {
      version: template.version,
      fileName: file.name,
    });
    await refresh();
    return template;
  }, [session, data, addActivity, refresh]);

  const createTask = useCallback(async (values: TaskFormValues) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const now = new Date().toISOString();
    const { data: row, error: insertError } = await supabase.from("tasks").insert({
      workspace_id: data.workspaceId,
      title: values.title.trim(),
      details: values.details.trim(),
      category: values.category,
      priority: values.priority,
      status: "Belum Mulai",
      start_at: values.startAt || null,
      due_at: values.dueAt || null,
      notes: values.notes.trim(),
      linked_entity_type: values.linkedEntityType || null,
      linked_entity_id: values.linkedEntityId || null,
      created_by: session.user.id,
      updated_by: session.user.id,
      created_at: now,
      updated_at: now,
    }).select("*").single();
    if (insertError) throw insertError;
    const task = mapTask(row as unknown as DbRow);
    await addActivity("Membuat tugas", "Tugas", task.id, { title: task.title });
    await refresh();
    return task;
  }, [session, data, addActivity, refresh]);

  const updateTask = useCallback(async (task: TaskRecord) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const { error: updateError } = await supabase.from("tasks").update({
      title: task.title.trim(),
      details: task.details.trim(),
      category: task.category,
      priority: task.priority,
      status: task.status,
      start_at: task.startAt || null,
      due_at: task.dueAt || null,
      notes: task.notes.trim(),
      linked_entity_type: task.linkedEntityType || null,
      linked_entity_id: task.linkedEntityId || null,
      completed_at: task.status === "Selesai" ? (task.completedAt || new Date().toISOString()) : null,
      updated_by: session.user.id,
      updated_at: new Date().toISOString(),
    }).eq("id", task.id).eq("workspace_id", data.workspaceId);
    if (updateError) throw updateError;
    await addActivity("Memperbarui tugas", "Tugas", task.id, { title: task.title, status: task.status });
    await refresh();
  }, [session, data, addActivity, refresh]);

  const deleteTask = useCallback(async (task: TaskRecord) => {
    if (!supabase || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const { error: deleteError } = await supabase.from("tasks").delete()
      .eq("id", task.id).eq("workspace_id", data.workspaceId);
    if (deleteError) throw deleteError;
    await addActivity("Menghapus tugas", "Tugas", task.id, { title: task.title });
    await refresh();
  }, [data, addActivity, refresh]);

  const createGeneratedDocument = useCallback(async (
    values: Omit<GeneratedDocument, "id" | "workspaceId" | "createdAt">,
    file?: Blob,
  ) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    let outputStoragePath = values.outputStoragePath || null;
    if (file) {
      outputStoragePath = data.workspaceId + "/generated/" + crypto.randomUUID() + "_" + safeFileName(values.fileName);
      const { error: uploadError } = await supabase.storage.from("gahub-private").upload(outputStoragePath, file, {
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        upsert: false,
      });
      if (uploadError) throw uploadError;
    }
    const { error: insertError } = await supabase.from("generated_documents").insert({
      workspace_id: data.workspaceId,
      template_id: values.templateId || null,
      template_key: values.templateName,
      template_version: values.templateVersion,
      input_snapshot: values.inputSnapshot,
      file_name: values.fileName,
      output_storage_path: outputStoragePath,
      created_by: session.user.id,
    });
    if (insertError) {
      if (file && outputStoragePath) await supabase.storage.from("gahub-private").remove([outputStoragePath]);
      throw insertError;
    }
    await addActivity("Membuat dokumen", "Generator", null, { template: values.templateName, fileName: values.fileName });
    await refresh();
  }, [session, data, addActivity, refresh]);

  const getGeneratedDocumentUrl = useCallback(async (documentId: string) => {
    if (!supabase || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const record = data.generatedDocuments.find((item) => item.id === documentId);
    if (!record?.outputStoragePath) throw new Error("File output lama belum tersimpan di bucket privat.");
    const { data: signed, error: signError } = await supabase.storage.from("gahub-private")
      .createSignedUrl(record.outputStoragePath, 300, { download: record.fileName });
    if (signError) throw signError;
    return signed.signedUrl;
  }, [data]);

  const saveSettings = useCallback(async (settings: WorkspaceSettings) => {
    if (!supabase || !session?.user.id || !data?.workspaceId) throw new Error("Workspace belum siap.");
    const { error: workspaceError } = await supabase.from("workspaces").update({
      name: settings.name.trim() || "Workspace GA Saya",
      timezone: settings.timezone || "Asia/Jakarta",
      settings: {
        address: settings.address.trim(),
        theme: settings.theme,
        unitName: settings.unitName.trim(),
        signatoryTitle: settings.signatoryTitle.trim(),
      },
      updated_at: new Date().toISOString(),
    }).eq("id", data.workspaceId);
    if (workspaceError) throw workspaceError;
    const { error: profileError } = await supabase.from("profiles").update({
      display_name: settings.ownerName.trim(),
      updated_at: new Date().toISOString(),
    }).eq("user_id", session.user.id);
    if (profileError) throw profileError;
    await addActivity("Memperbarui pengaturan workspace", "Workspace", data.workspaceId);
    await refresh();
  }, [session, data, addActivity, refresh]);

  const reminderWorkspaceId = data?.workspaceId;
  const reminderDocuments = data?.legalRecords;

  const createReminderEvents = useCallback(async (todayISO: string) => {
    if (!supabase || !reminderWorkspaceId) throw new Error("Workspace belum siap.");
    const offsets = new Set([30, 15, 7, 3, 1, 0]);
    const activeDocuments = (reminderDocuments ?? []).filter((record) => !record.archivedAt && record.expiresAt);
    const events = activeDocuments.flatMap((record) => {
      const expiry = record.expiresAt as string;
      const [year, month, day] = expiry.split("-").map(Number);
      const [todayYear, todayMonth, todayDay] = todayISO.split("-").map(Number);
      const difference = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(todayYear, todayMonth - 1, todayDay)) / 86_400_000);
      if (!offsets.has(difference)) return [];
      return [{
        workspace_id: reminderWorkspaceId,
        event_type: "document_expiry",
        target_entity_type: "document",
        target_entity_id: record.id,
        planned_at: new Date().toISOString(),
        status: "planned",
        dedupe_key: "document-expiry:" + record.id + ":" + expiry + ":H-" + difference,
      }];
    });

    if (events.length) {
      const { error: insertError } = await supabase.from("notification_events").upsert(events, {
        onConflict: "workspace_id,dedupe_key",
        ignoreDuplicates: true,
      });
      if (insertError) throw insertError;
    }

    const { data: currentRows, error: readError } = await supabase.from("notification_events")
      .select("*").eq("workspace_id", reminderWorkspaceId)
      .in("status", ["planned", "shown", "dismissed"])
      .eq("event_type", "document_expiry")
      .order("planned_at", { ascending: false }).limit(200);
    if (readError) throw readError;

    const activeById = new Map(activeDocuments.map((record) => [record.id, record]));
    const staleIds = ((currentRows || []) as unknown as DbRow[]).filter((row) => {
      const documentId = asString(row.target_entity_id);
      const document = activeById.get(documentId);
      if (!document?.expiresAt) return true;
      const keyParts = asString(row.dedupe_key).split(":");
      const expiryInKey = keyParts[keyParts.length - 2];
      const offsetInKey = keyParts[keyParts.length - 1] || "";
      if (expiryInKey !== document.expiresAt) return true;
      const [year, month, day] = document.expiresAt.split("-").map(Number);
      const [todayYear, todayMonth, todayDay] = todayISO.split("-").map(Number);
      const difference = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(todayYear, todayMonth - 1, todayDay)) / 86_400_000);
      return !offsets.has(difference) || offsetInKey !== "H-" + difference;
    }).map((row) => asString(row.id));

    if (staleIds.length) {
      const { error: cancelError } = await supabase.from("notification_events").update({
        status: "cancelled",
        executed_at: new Date().toISOString(),
      }).eq("workspace_id", reminderWorkspaceId).in("id", staleIds);
      if (cancelError) throw cancelError;
    }

    const { data: freshRows, error: freshReadError } = await supabase.from("notification_events")
      .select("*").eq("workspace_id", reminderWorkspaceId)
      .in("status", ["planned", "shown", "dismissed"])
      .eq("event_type", "document_expiry")
      .order("planned_at", { ascending: false }).limit(100);
    if (freshReadError) throw freshReadError;
    const notifications = ((freshRows || []) as unknown as DbRow[]).map(mapNotification);
    setData((current) => {
      if (!current) return current;
      const unchanged = current.notifications.length === notifications.length
        && current.notifications.every((item, index) => {
          const next = notifications[index];
          return next
            && item.id === next.id
            && item.status === next.status
            && item.dedupeKey === next.dedupeKey
            && item.executedAt === next.executedAt;
        });
      return unchanged ? current : { ...current, notifications };
    });
  }, [reminderWorkspaceId, reminderDocuments]);

  const currentWorkspaceId = data?.workspaceId;
  const markReminderShown = useCallback(async (dedupeKey: string) => {
    if (!supabase || !currentWorkspaceId) throw new Error("Workspace belum siap.");
    const { error: updateError } = await supabase.from("notification_events").update({
      status: "shown",
      executed_at: new Date().toISOString(),
    }).eq("workspace_id", currentWorkspaceId).eq("dedupe_key", dedupeKey).eq("status", "planned");
    if (updateError) throw updateError;
    setData((current) => current ? {
      ...current,
      notifications: current.notifications.map((item) => item.dedupeKey === dedupeKey
        ? { ...item, status: "shown", executedAt: new Date().toISOString() }
        : item),
    } : current);
  }, [currentWorkspaceId]);

  const value = useMemo(() => ({
    data, isLoading, error, refresh, exportFullBackup, restoreFullBackup, createLegalRecord, updateLegalRecord,
    archiveLegalRecord, deleteLegalRecord, uploadDocumentFile, getDocumentFileUrl,
    uploadTemplateFile, getTemplateFile,
    createTask, updateTask, deleteTask, createGeneratedDocument, getGeneratedDocumentUrl, saveSettings, addActivity,
    createReminderEvents, markReminderShown,
  }), [
    data, isLoading, error, refresh, exportFullBackup, restoreFullBackup, createLegalRecord, updateLegalRecord,
    archiveLegalRecord, deleteLegalRecord, uploadDocumentFile, getDocumentFileUrl,
    uploadTemplateFile, getTemplateFile,
    createTask, updateTask, deleteTask, createGeneratedDocument, getGeneratedDocumentUrl, saveSettings, addActivity,
    createReminderEvents, markReminderShown,
  ]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
