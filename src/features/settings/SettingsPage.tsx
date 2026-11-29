import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Database, Download, FileDown, Moon, Sun, UploadCloud } from "lucide-react";
import { useWorkspace } from "../../app/useWorkspace";
import { formatDateTime } from "../../domain/dates";
import {
  MAX_BACKUP_JSON_BYTES,
  parseWorkspaceBackup,
  summarizeWorkspaceBackup,
  type WorkspaceBackup,
  type WorkspaceBackupSummary,
} from "../../shared/lib/backup";
import { StatusBadge } from "../../shared/components/StatusBadge";
import { PushNotificationSettings } from "./PushNotificationSettings";

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadJson(payload: unknown, fileName: string) {
  downloadBlob(new Blob([JSON.stringify(payload)], { type: "application/json;charset=utf-8" }), fileName);
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return '"' + text.replaceAll('"', '""') + '"';
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return "";
  const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  return [columns.map(csvCell).join(","), ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(","))].join("\r\n");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

interface BackupPreview {
  fileName: string;
  fileSize: number;
  backup: WorkspaceBackup;
  summary: WorkspaceBackupSummary;
}

export function SettingsPage({ onToast }: { onToast: (message: string) => void }) {
  const { data, isLoading, error, saveSettings, uploadTemplateFile, exportFullBackup, restoreFullBackup } = useWorkspace();
  const templateFileRef = useRef<HTMLInputElement>(null);
  const restoreFileRef = useRef<HTMLInputElement>(null);
  const [uploadingTemplate, setUploadingTemplate] = useState(false);
  const [templateMessage, setTemplateMessage] = useState("");
  const [exportingBackup, setExportingBackup] = useState(false);
  const [loadingBackup, setLoadingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [backupMessage, setBackupMessage] = useState("");
  const [restoreConfirmation, setRestoreConfirmation] = useState("");
  const [workspaceName, setWorkspaceName] = useState(data?.settings.name ?? "");
  const [ownerName, setOwnerName] = useState(data?.settings.ownerName ?? "");
  const [unitName, setUnitName] = useState(data?.settings.unitName ?? "GENERAL AFFAIR");
  const [signatoryTitle, setSignatoryTitle] = useState(data?.settings.signatoryTitle ?? "General Affair");
  const [address, setAddress] = useState(data?.settings.address ?? "");
  const timezone = data?.settings.timezone ?? "Asia/Jakarta";
  const [theme, setTheme] = useState<"light" | "dark">(data?.settings.theme ?? "light");
  const [saving, setSaving] = useState(false);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await saveSettings({
        name: workspaceName.trim() || "Workspace GA Saya",
        ownerName: ownerName.trim(),
        unitName: unitName.trim(),
        signatoryTitle: signatoryTitle.trim(),
        address: address.trim(),
        timezone,
        theme,
      });
      onToast("Pengaturan workspace berhasil disimpan.");
    } catch (cause) {
      onToast(cause instanceof Error ? cause.message : "Pengaturan gagal disimpan.");
    } finally {
      setSaving(false);
    }
  };

  const handleTemplateUpload = async (file?: File) => {
    if (!file) return;
    setUploadingTemplate(true);
    setTemplateMessage("");
    try {
      const template = await uploadTemplateFile(file);
      setTemplateMessage("Template privat tersimpan sebagai versi " + template.version + ".");
      onToast("Template Surat Pengantar SIK berhasil diunggah ke bucket privat.");
    } catch (cause) {
      setTemplateMessage(cause instanceof Error ? cause.message : "Template gagal diunggah.");
    } finally {
      setUploadingTemplate(false);
      if (templateFileRef.current) templateFileRef.current.value = "";
    }
  };

  const exportBackup = async () => {
    if (!data) return;
    setExportingBackup(true);
    setBackupMessage("");
    try {
      const payload = await exportFullBackup();
      downloadJson(payload, "GAHub_Backup_" + new Date().toISOString().slice(0, 10).replaceAll("-", "") + ".json");
      setBackupMessage("Backup v2 selesai: " + payload.binaries.length + " file privat disertakan sebagai base64.");
      onToast("Backup JSON lengkap beserta isi file privat berhasil dibuat.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Backup lengkap gagal dibuat.";
      setBackupMessage(message);
      onToast(message);
    } finally {
      setExportingBackup(false);
    }
  };

  const selectRestoreFile = async (file?: File) => {
    if (!file) return;
    setLoadingBackup(true);
    setBackupMessage("");
    setBackupPreview(null);
    setRestoreConfirmation("");
    try {
      if (!file.name.toLowerCase().endsWith(".json")) throw new Error("Pilih file backup GAHub dengan ekstensi .json.");
      if (file.size > MAX_BACKUP_JSON_BYTES) throw new Error("File backup melebihi batas 128 MB.");
      const backup = parseWorkspaceBackup(await file.text());
      const summary = summarizeWorkspaceBackup(backup);
      setBackupPreview({ fileName: file.name, fileSize: file.size, backup, summary });
      setBackupMessage("File valid. Periksa jumlah data lalu ketik PULIHKAN untuk mengganti workspace saat ini.");
    } catch (cause) {
      setBackupMessage(cause instanceof Error ? cause.message : "File backup tidak valid.");
    } finally {
      setLoadingBackup(false);
      if (restoreFileRef.current) restoreFileRef.current.value = "";
    }
  };

  const restoreBackup = async () => {
    if (!backupPreview || restoreConfirmation !== "PULIHKAN") return;
    setRestoringBackup(true);
    setBackupMessage("Menyiapkan file privat dan memvalidasi payload di server...");
    try {
      await restoreFullBackup(backupPreview.backup);
      setBackupMessage("Pemulihan berhasil. Seluruh data operasional dan file privat telah diganti dari backup.");
      onToast("Restore backup berhasil dan data workspace telah dimuat ulang.");
      setBackupPreview(null);
      setRestoreConfirmation("");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Restore gagal. Data tidak dianggap dipulihkan.";
      setBackupMessage(message);
      onToast(message);
    } finally {
      setRestoringBackup(false);
    }
  };

  const exportDocumentsCsv = () => {
    if (!data) return;
    const rows = data.legalRecords.map((record) => ({
      jenis: record.kind,
      nama: record.name,
      nomor: record.number,
      nomor_kendaraan: record.vehicleNumber,
      pemilik: record.owner,
      entitas: record.entity,
      tanggal_terbit: record.issuedAt || "",
      tanggal_berakhir: record.expiresAt || "",
      catatan: record.notes || "",
      status_arsip: record.archivedAt ? "Arsip" : "Aktif",
    }));
    downloadBlob(new Blob(["\uFEFF" + toCsv(rows)], { type: "text/csv;charset=utf-8" }), "GAHub_Dokumen.csv");
  };

  const exportTasksCsv = () => {
    if (!data) return;
    const rows = data.tasks.map((task) => ({
      judul: task.title,
      detail: task.details,
      kategori: task.category,
      prioritas: task.priority,
      status: task.status,
      tanggal_mulai: task.startAt || "",
      tenggat: task.dueAt || "",
      catatan: task.notes,
    }));
    downloadBlob(new Blob(["\uFEFF" + toCsv(rows)], { type: "text/csv;charset=utf-8" }), "GAHub_Tugas.csv");
  };

  if (isLoading) return <div className="panel"><p>Memuat pengaturan...</p></div>;
  if (!data) return <div className="panel"><div className="inline-error">{error || "Workspace belum tersedia."}</div></div>;

  return (
    <div className="page-stack">
      <div className="page-header"><div><span className="eyebrow">PREFERENSI WORKSPACE</span><h1>Pengaturan</h1><p>Identitas perusahaan, tampilan dokumen, dan pengelolaan data pribadi.</p></div></div>
      <div className="settings-grid">
        <section className="panel settings-panel">
          <div className="panel-heading"><div><span className="eyebrow">PROFIL PERUSAHAAN</span><h2>Identitas workspace</h2></div></div>
          <form className="form-stack" onSubmit={(event) => void saveProfile(event)}>
            <label className="field"><span className="field-label">Nama perusahaan / workspace</span><input required value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} placeholder="Nama perusahaan" /></label>
            <label className="field"><span className="field-label">Nama penanggung jawab</span><input value={ownerName} onChange={(event) => setOwnerName(event.target.value)} placeholder="Nama pemilik workspace" /></label>
            <div className="form-grid">
              <label className="field"><span className="field-label">Unit / departemen</span><input value={unitName} onChange={(event) => setUnitName(event.target.value)} placeholder="GENERAL AFFAIR" /></label>
              <label className="field"><span className="field-label">Jabatan penandatangan</span><input value={signatoryTitle} onChange={(event) => setSignatoryTitle(event.target.value)} placeholder="General Affair" /></label>
            </div>
            <label className="field"><span className="field-label">Alamat perusahaan</span><textarea rows={3} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Alamat pada kop / identitas dokumen..." /></label>
            <div className="settings-actions"><button type="submit" className="button button-primary" disabled={saving}>{saving ? "Menyimpan..." : "Simpan profil"}</button></div>
          </form>
        </section>

        <section className="panel settings-panel">
          <div className="panel-heading"><div><span className="eyebrow">TAMPILAN</span><h2>Tema aplikasi</h2></div></div>
          <p className="settings-copy">Tema tersimpan pada pengaturan workspace dan digunakan di perangkat yang login.</p>
          <div className="theme-options">
            <button type="button" className={"theme-option " + (theme === "light" ? "selected" : "")} onClick={() => setTheme("light")}><Sun size={20} /><span><strong>Terang</strong><small>Abu hangat dan putih</small></span></button>
            <button type="button" className={"theme-option " + (theme === "dark" ? "selected" : "")} onClick={() => setTheme("dark")}><Moon size={20} /><span><strong>Gelap</strong><small>Kontras lembut untuk malam</small></span></button>
          </div>
          <p className="page-footnote">Simpan profil untuk menerapkan perubahan tema ke akun dan perangkat lain.</p>
        </section>

        <section className="panel settings-panel">
          <div className="panel-heading"><div><span className="eyebrow">EKSPOR & PEMULIHAN</span><h2>Cadangan data</h2></div><Database size={19} /></div>
          <p className="settings-copy">Backup JSON v2 berisi seluruh baris workspace, semua versi template, riwayat perpanjangan, notifikasi, audit, dan isi file privat (lampiran, template DOCX, serta hasil DOCX) dalam base64. Simpan dengan aman karena file ini sensitif.</p>
          <div className="backup-actions">
            <button className="button button-primary" disabled={exportingBackup || restoringBackup} onClick={() => void exportBackup()}><Download size={16} /> {exportingBackup ? "Mengunduh semua data..." : "Unduh backup lengkap"}</button>
            <button className="button button-secondary" onClick={exportDocumentsCsv}><FileDown size={16} /> Ekspor dokumen CSV</button>
            <button className="button button-secondary" onClick={exportTasksCsv}><FileDown size={16} /> Ekspor tugas CSV</button>
          </div>

          <div className="panel-heading"><div><span className="eyebrow">RESTORE PENUH</span><h2>Pulihkan dari JSON</h2></div><UploadCloud size={19} /></div>
          <div className="notice notice-warning"><UploadCloud size={17} /><span>Restore hanya untuk owner dan melakukan PENGGANTIAN PENUH data operasional workspace <strong>{data.settings.name}</strong>. Akun login dan keanggapan tidak diubah. File distaging terlebih dahulu; data hanya dinyatakan pulih setelah transaksi database berhasil.</span></div>
          <input ref={restoreFileRef} hidden type="file" accept=".json,application/json" disabled={loadingBackup || restoringBackup} onChange={(event) => void selectRestoreFile(event.target.files?.[0])} />
          <div className="backup-actions"><button className="button button-secondary" disabled={loadingBackup || restoringBackup || exportingBackup} onClick={() => restoreFileRef.current?.click()}><UploadCloud size={16} /> {loadingBackup ? "Memvalidasi file..." : "Pilih backup .json"}</button></div>

          {backupPreview && (
            <div className="form-stack" aria-label="Pratinjau backup">
              <p className="settings-copy"><strong>{backupPreview.fileName}</strong> · {formatBytes(backupPreview.fileSize)}</p>
              <div className="connection-row"><span>Dokumen / tugas</span><strong>{backupPreview.summary.records} / {backupPreview.summary.tasks}</strong></div>
              <div className="connection-row"><span>Lampiran / riwayat perpanjangan</span><strong>{backupPreview.summary.attachments} / {backupPreview.summary.renewals}</strong></div>
              <div className="connection-row"><span>Versi template / dokumen hasil</span><strong>{backupPreview.summary.templates} / {backupPreview.summary.generatedDocuments}</strong></div>
              <div className="connection-row"><span>Notifikasi / audit</span><strong>{backupPreview.summary.notifications} / {backupPreview.summary.activities}</strong></div>
              <div className="connection-row"><span>File privat / ukuran isi</span><strong>{backupPreview.summary.binaries} / {formatBytes(backupPreview.summary.binaryBytes)}</strong></div>
              <label className="field"><span className="field-label">Ketik PULIHKAN untuk konfirmasi penggantian penuh</span><input value={restoreConfirmation} disabled={restoringBackup} onChange={(event) => setRestoreConfirmation(event.target.value)} autoComplete="off" placeholder="PULIHKAN" /></label>
              <div className="backup-actions"><button className="button button-primary" disabled={restoreConfirmation !== "PULIHKAN" || restoringBackup || exportingBackup} onClick={() => void restoreBackup()}><UploadCloud size={16} /> {restoringBackup ? "Memulihkan..." : "Ganti data dan pulihkan"}</button></div>
            </div>
          )}
          {backupMessage && <div className={backupMessage.startsWith("Backup v2 selesai") || backupMessage.startsWith("File valid") || backupMessage.startsWith("Pemulihan berhasil") || backupMessage.startsWith("Menyiapkan") ? "notice" : "inline-error"} role="status" aria-live="polite">{backupMessage}</div>}
        </section>

        <section className="panel settings-panel">
          <div className="panel-heading"><div><span className="eyebrow">TEMPLATE DOKUMEN</span><h2>Template Surat Pengantar SIK</h2></div><FileDown size={19} /></div>
          <div className="connection-row"><span>Template aktif</span><StatusBadge tone={data.template ? "success" : "warning"}>{data.template ? "Versi " + data.template.version + " · Privat" : "Belum diunggah"}</StatusBadge></div>
          <p className="settings-copy">Pilih file DOCX resmi perusahaan. File disimpan di bucket privat workspace dan hanya dapat diambil oleh anggota yang diizinkan. Versi sebelumnya tidak ditimpa.</p>
          <input ref={templateFileRef} hidden type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => void handleTemplateUpload(event.target.files?.[0])} />
          <div className="backup-actions"><button className="button button-primary" disabled={uploadingTemplate} onClick={() => templateFileRef.current?.click()}><UploadCloud size={16} /> {uploadingTemplate ? "Mengunggah..." : data.template ? "Unggah versi baru" : "Pilih template DOCX"}</button></div>
          {data.template && <p className="page-footnote">Template aktif: {data.template.name} · v{data.template.version}</p>}
          {templateMessage && <div className={templateMessage.startsWith("Template privat") ? "notice" : "inline-error"} role="status">{templateMessage}</div>}
        </section>

        <PushNotificationSettings onToast={onToast} />

        <section className="panel settings-panel">
          <div className="panel-heading"><div><span className="eyebrow">KONEKSI & KEAMANAN</span><h2>Database dan akun</h2></div><Database size={19} /></div>
          <div className="connection-row"><span>Status koneksi</span><StatusBadge tone="success">Supabase terhubung</StatusBadge></div>
          <div className="connection-row"><span>Zona waktu workspace</span><strong>{data.settings.timezone}</strong></div>
          <div className="connection-row"><span>Jumlah record legalitas</span><strong>{data.legalRecords.length}</strong></div>
          <div className="connection-row"><span>Jumlah tugas</span><strong>{data.tasks.length}</strong></div>
          <div className="connection-row"><span>Aktivitas terakhir</span><strong>{data.activities[0] ? formatDateTime(data.activities[0].createdAt) : "Belum ada"}</strong></div>
          <div className="notice"><Database size={17} /><span>Data operasional menggunakan workspace_id dan kebijakan Row Level Security. Lampiran disimpan di bucket privat dengan signed URL sementara.</span></div>
          <p className="page-footnote">Supabase Free tidak menggantikan backup eksternal dan tidak menjanjikan ketersediaan layanan tanpa batas. Pantau kuota serta status proyek.</p>
        </section>
      </div>
    </div>
  );
}
