import { useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  Archive, CalendarDays, Download, Eye, FilePlus2, FileText, Paperclip,
  Pencil, Plus, Search, ShieldCheck, Trash2, UploadCloud, X,
} from "lucide-react";
import { useWorkspace } from "../../app/useWorkspace";
import { deadlineLabel, formatDate, legalStatus } from "../../domain/dates";
import { isLegalFilter, LEGAL_FILTERS, matchesLegalFilter, toggleLegalFilter } from "../../domain/legalFilters";
import type { LegalStatusFilter } from "../../domain/legalFilters";
import type { LegalFormValues, LegalKind, LegalRecord, LegalStatus } from "../../domain/models";
import { EmptyState } from "../../shared/components/EmptyState";
import { Field, Modal } from "../../shared/components/Modal";
import { StatusBadge } from "../../shared/components/StatusBadge";

const emptyForm: LegalFormValues = {
  kind: "STNK", name: "", number: "", vehicleNumber: "", owner: "", entity: "",
  issuedAt: "", expiresAt: "", notes: "",
};

const kinds: LegalKind[] = ["STNK", "NIB", "Izin", "Kontrak", "Asuransi", "Surat", "Dokumen Kendaraan", "Lainnya"];
const EMPTY_LEGAL_RECORDS: LegalRecord[] = [];

function statusBadge(status: LegalStatus) {
  if (status === "expired") return <StatusBadge tone="danger">Expired</StatusBadge>;
  if (status === "critical") return <StatusBadge tone="danger">Kritis</StatusBadge>;
  if (status === "soon") return <StatusBadge tone="warning">Segera</StatusBadge>;
  if (status === "undetermined") return <StatusBadge tone="neutral">Belum ditentukan</StatusBadge>;
  return <StatusBadge tone="success">Aman</StatusBadge>;
}

function toForm(record: LegalRecord): LegalFormValues {
  return {
    kind: record.kind,
    name: record.name,
    number: record.number,
    vehicleNumber: record.vehicleNumber,
    owner: record.owner,
    entity: record.entity,
    issuedAt: record.issuedAt || "",
    expiresAt: record.expiresAt || "",
    notes: record.notes || "",
  };
}

export function LegalPage({ searchQuery = "", focusFilter, focusRecordId, focusRequestId }: { searchQuery?: string; focusFilter?: string; focusRecordId?: string; focusRequestId?: number }) {
  const {
    data, isLoading, error, createLegalRecord, updateLegalRecord,
    archiveLegalRecord, deleteLegalRecord, uploadDocumentFile, getDocumentFileUrl,
  } = useWorkspace();
  const focusedRecord = focusRecordId ? data?.legalRecords.find((record) => record.id === focusRecordId) : undefined;
  const focusRequestKey = focusRecordId ? focusRecordId + ":" + (focusRequestId ?? "") : "";
  const [appliedFocusRequestKey, setAppliedFocusRequestKey] = useState(() => focusRequestKey && focusedRecord ? focusRequestKey : "");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<LegalStatusFilter>(() => isLegalFilter(focusFilter) ? focusFilter : focusedRecord?.archivedAt ? "Arsip" : "Aktif");
  const [appliedFocusFilter, setAppliedFocusFilter] = useState(focusFilter);
  if (focusFilter !== appliedFocusFilter) {
    setAppliedFocusFilter(focusFilter);
    setStatusFilter(isLegalFilter(focusFilter) ? focusFilter : "Aktif");
  }
  const [isOpen, setIsOpen] = useState(false);
  const [detail, setDetail] = useState<LegalRecord | null>(() => focusedRecord ?? null);
  const [editing, setEditing] = useState<LegalRecord | null>(null);
  const [form, setForm] = useState<LegalFormValues>(emptyForm);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [uploadingFileId, setUploadingFileId] = useState("");

  const query = (searchQuery || search).trim().toLocaleLowerCase("id-ID");

  const records = data?.legalRecords ?? EMPTY_LEGAL_RECORDS;

  if (focusRequestKey && focusRequestKey !== appliedFocusRequestKey && focusedRecord) {
    setAppliedFocusRequestKey(focusRequestKey);
    setStatusFilter(focusedRecord.archivedAt ? "Arsip" : "Aktif");
    setEditing(null);
    setIsOpen(false);
    setDetail(focusedRecord);
  }

  const filtered = useMemo(() => {
    return records.filter((record) => {
      const matchesQuery = [record.name, record.number, record.vehicleNumber, record.owner, record.entity, record.kind]
        .join(" ").toLocaleLowerCase("id-ID").includes(query);
      return matchesQuery && matchesLegalFilter(record, statusFilter);
    }).sort((a, b) => {
      if (!a.expiresAt) return 1;
      if (!b.expiresAt) return -1;
      return a.expiresAt.localeCompare(b.expiresAt);
    });
  }, [records, statusFilter, query]);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setSelectedFiles([]);
    setActionError("");
    setIsOpen(true);
  };

  const openEdit = (record: LegalRecord) => {
    setEditing(record);
    setForm(toForm(record));
    setSelectedFiles([]);
    setActionError("");
    setIsOpen(true);
  };

  const onFilesSelected = (event: ChangeEvent<HTMLInputElement>) => {
    setSelectedFiles(Array.from(event.target.files || []));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.name.trim() || (!form.owner.trim() && !form.entity.trim())) {
      setActionError("Lengkapi nama dokumen dan pemilik atau entitas.");
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      let recordId = editing?.id;
      if (editing) {
        await updateLegalRecord(editing.id, form);
      } else {
        const created = await createLegalRecord(form);
        recordId = created.id;
      }
      if (recordId && selectedFiles.length) {
        for (const file of selectedFiles) await uploadDocumentFile(recordId, file);
      }
      setIsOpen(false);
      setSelectedFiles([]);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Dokumen gagal disimpan.");
    } finally {
      setSaving(false);
    }
  };

  const archive = async (record: LegalRecord) => {
    if (!window.confirm("Arsipkan " + record.name + "? Dokumen tetap tersimpan dan tidak ditampilkan di daftar aktif.")) return;
    try {
      await archiveLegalRecord(record);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Dokumen gagal diarsipkan.");
    }
  };

  const permanentlyDelete = async (record: LegalRecord) => {
    const approved = window.confirm("Hapus permanen " + record.name + " beserta metadata lampirannya? Tindakan ini tidak dapat dibatalkan.");
    if (!approved) return;
    try {
      await deleteLegalRecord(record);
      setDetail(null);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Dokumen gagal dihapus.");
    }
  };

  const openFile = async (record: LegalRecord, fileId: string) => {
    setUploadingFileId(fileId);
    try {
      const url = await getDocumentFileUrl(fileId);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Lampiran tidak dapat dibuka.");
    } finally {
      setUploadingFileId("");
    }
    void record;
  };

  if (isLoading) return <div className="panel"><p>Memuat dokumen legalitas...</p></div>;
  if (!data) return <div className="panel"><div className="inline-error">{error || "Workspace belum tersedia."}</div></div>;

  const activeRecords = records.filter((record) => !record.archivedAt);
  const counts = {
    active: activeRecords.length,
    expired: activeRecords.filter((record) => legalStatus(record.expiresAt) === "expired").length,
    critical: activeRecords.filter((record) => legalStatus(record.expiresAt) === "critical").length,
    soon: activeRecords.filter((record) => legalStatus(record.expiresAt) === "soon").length,
    undetermined: activeRecords.filter((record) => legalStatus(record.expiresAt) === "undetermined").length,
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div><span className="eyebrow">PENGELOLAAN DOKUMEN</span><h1>Legalitas & STNK</h1><p>Kelola identitas, tanggal penting, lampiran privat, dan riwayat perpanjangan dokumen.</p></div>
        <button className="button button-primary" onClick={openNew}><Plus size={16} /> Tambah dokumen</button>
      </div>

      {actionError && <div className="inline-error page-error" role="alert">{actionError}<button className="icon-button" aria-label="Tutup pesan" onClick={() => setActionError("")}><X size={14} /></button></div>}
      <div className="mini-stats" aria-label="Filter cepat daftar dokumen">
        <button type="button" aria-pressed={statusFilter === "Aktif"} onClick={() => setStatusFilter((current) => toggleLegalFilter(current, "Aktif"))}><span>Dokumen aktif</span><strong>{counts.active}</strong></button>
        <button type="button" aria-pressed={statusFilter === "Expired"} onClick={() => setStatusFilter((current) => toggleLegalFilter(current, "Expired"))}><span>Expired</span><strong className="text-danger">{counts.expired}</strong></button>
        <button type="button" aria-pressed={statusFilter === "Kritis"} onClick={() => setStatusFilter((current) => toggleLegalFilter(current, "Kritis"))}><span>Kritis · 0–7 hari</span><strong className="text-danger">{counts.critical}</strong></button>
        <button type="button" aria-pressed={statusFilter === "Segera"} onClick={() => setStatusFilter((current) => toggleLegalFilter(current, "Segera"))}><span>Segera · 8–30 hari</span><strong className="text-warning">{counts.soon}</strong></button>
      </div>

      <section className="panel">
        <div className="table-toolbar">
          <div className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama, nomor, pemilik, kendaraan..." aria-label="Cari dokumen legalitas" /></div>
          <div className="filter-group">
            {LEGAL_FILTERS.map((filter) => <button key={filter} className={"filter-chip " + (statusFilter === filter ? "active" : "")} onClick={() => setStatusFilter(filter)}>{filter}</button>)}
          </div>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Dokumen</th><th>Nomor / Kendaraan</th><th>Pemilik / Entitas</th><th>Berakhir</th><th>Lampiran</th><th>Status</th><th className="cell-actions">Aksi</th></tr></thead>
              <tbody>
                {filtered.map((record) => {
                  const status = legalStatus(record.expiresAt);
                  return (
                    <tr key={record.id}>
                      <td><button className="table-link primary-cell" onClick={() => setDetail(record)}><strong>{record.name}</strong><small>{record.kind}</small></button></td>
                      <td><div className="primary-cell"><strong>{record.number || "—"}</strong><small>{record.vehicleNumber || " "}</small></div></td>
                      <td><div className="primary-cell"><strong>{record.owner || "—"}</strong><small>{record.entity || ""}</small></div></td>
                      <td><div className="primary-cell"><strong>{formatDate(record.expiresAt)}</strong><small>{deadlineLabel(record.expiresAt)}</small></div></td>
                      <td><span className="attachment-count"><Paperclip size={13} /> {record.files.length}</span></td>
                      <td>{statusBadge(status)}</td>
                      <td className="cell-actions">
                        <button className="icon-button" aria-label="Lihat dokumen" onClick={() => setDetail(record)}><Eye size={15} /></button>
                        <button className="icon-button" aria-label="Edit dokumen" onClick={() => openEdit(record)}><Pencil size={15} /></button>
                        {statusFilter === "Arsip" ? <button className="icon-button icon-danger" aria-label="Hapus permanen dokumen" onClick={() => void permanentlyDelete(record)}><Trash2 size={15} /></button> : <button className="icon-button" aria-label="Arsipkan dokumen" onClick={() => void archive(record)}><Archive size={15} /></button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<ShieldCheck size={22} />}
            title={query || statusFilter !== "Aktif" ? "Tidak ada dokumen yang cocok" : "Belum ada dokumen legalitas"}
            description={query || statusFilter !== "Aktif" ? "Coba kata kunci, pilih filter lain, atau klik kartu yang aktif sekali lagi untuk mengembalikan daftar." : "Tambahkan STNK, NIB, izin, kontrak, atau dokumen kendaraan untuk mulai memantau masa berlakunya."}
            action={statusFilter === "Aktif" && !query ? <button className="button button-primary button-small" onClick={openNew}><FilePlus2 size={15} /> Tambah dokumen pertama</button> : undefined}
          />
        )}
      </section>
      <p className="page-footnote">Status dihitung menurut Asia/Jakarta. Dokumen tanpa tanggal berakhir berstatus “Belum ditentukan”; lampiran disimpan privat dan hanya dibuka melalui signed URL sementara.</p>

      {isOpen && <Modal title={editing ? "Edit dokumen" : "Tambah dokumen"} description="Isi informasi yang tersedia. Tanggal berakhir boleh dikosongkan untuk dokumen tanpa masa berlaku." onClose={() => !saving && setIsOpen(false)} size="large">
        <form className="form-stack" onSubmit={(event) => void save(event)}>
          <div className="form-grid">
            <Field label="Jenis dokumen" required><select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as LegalKind })}>{kinds.map((kind) => <option key={kind}>{kind}</option>)}</select></Field>
            <Field label="Nama dokumen" required><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Contoh: STNK kendaraan operasional" /></Field>
            <Field label="Nomor dokumen"><input value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} placeholder="Nomor dokumen / kontrak" /></Field>
            <Field label="Nomor kendaraan"><input value={form.vehicleNumber} onChange={(event) => setForm({ ...form, vehicleNumber: event.target.value })} placeholder="B 1234 XYZ (bila terkait)" /></Field>
            <Field label="Pemilik"><input value={form.owner} onChange={(event) => setForm({ ...form, owner: event.target.value })} placeholder="Nama pemilik / penanggung jawab" /></Field>
            <Field label="Entitas / perusahaan"><input value={form.entity} onChange={(event) => setForm({ ...form, entity: event.target.value })} placeholder="Perusahaan / cabang / unit" /></Field>
            <Field label="Tanggal terbit"><input type="date" value={form.issuedAt} onChange={(event) => setForm({ ...form, issuedAt: event.target.value })} /></Field>
            <Field label="Tanggal berakhir"><input type="date" value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} /></Field>
          </div>
          <Field label="Catatan"><textarea rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Catatan, informasi perpanjangan, atau detail tambahan..." /></Field>
          <Field label="Lampiran dokumen (opsional)" hint="PDF, JPG, PNG, DOCX, XLSX · Maksimal 10 MB per file. Lampiran privat.">
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx" onChange={onFilesSelected} />
          </Field>
          {selectedFiles.length > 0 && <div className="selected-files">{selectedFiles.map((file) => <span key={file.name + file.size}><Paperclip size={13} /> {file.name}</span>)}</div>}
          {editing?.renewals.length ? <div className="notice"><CalendarDays size={17} /><span>Riwayat perubahan masa berlaku: {editing.renewals.length} event. Tanggal lama tidak ditimpa tanpa jejak.</span></div> : null}
          {actionError && <div className="inline-error" role="alert">{actionError}</div>}
          <div className="modal-actions"><button type="button" className="button button-secondary" disabled={saving} onClick={() => setIsOpen(false)}>Batal</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? "Menyimpan..." : editing ? "Simpan perubahan" : "Simpan dokumen"}</button></div>
        </form>
      </Modal>}

      {detail && <Modal title={detail.name} description={detail.kind + (detail.number ? " · " + detail.number : "")} onClose={() => setDetail(null)} size="large">
        <div className="detail-grid">
          <div><span>Pemilik</span><strong>{detail.owner || "—"}</strong></div>
          <div><span>Entitas</span><strong>{detail.entity || "—"}</strong></div>
          <div><span>Nomor kendaraan</span><strong>{detail.vehicleNumber || "—"}</strong></div>
          <div><span>Tanggal terbit</span><strong>{formatDate(detail.issuedAt)}</strong></div>
          <div><span>Tanggal berakhir</span><strong>{formatDate(detail.expiresAt)}</strong></div>
          <div><span>Status</span>{statusBadge(legalStatus(detail.expiresAt))}</div>
        </div>
        {detail.notes && <div className="detail-notes"><strong>Catatan</strong><p>{detail.notes}</p></div>}
        <div className="detail-section">
          <div className="panel-heading"><div><span className="eyebrow">FILE PRIVAT</span><h2>Lampiran ({detail.files.length})</h2></div><button className="button button-secondary button-small" onClick={() => { openEdit(detail); setDetail(null); }}><UploadCloud size={14} /> Tambah lampiran</button></div>
          {detail.files.length ? <div className="attachment-list">{detail.files.map((file) => <div className="attachment-row" key={file.id}><FileText size={16} /><span><strong>{file.fileName}</strong><small>{Math.max(1, Math.round(file.sizeBytes / 1024))} KB · {formatDate(file.createdAt.slice(0, 10))}</small></span><button className="icon-button" aria-label="Unduh / buka lampiran" disabled={uploadingFileId === file.id} onClick={() => void openFile(detail, file.id)}><Download size={15} /></button></div>)}</div> : <p className="settings-copy">Belum ada lampiran untuk dokumen ini.</p>}
        </div>
        <div className="detail-section">
          <div className="panel-heading"><div><span className="eyebrow">AUDIT MASA BERLAKU</span><h2>Riwayat perpanjangan</h2></div></div>
          {detail.renewals.length ? <div className="renewal-list">{detail.renewals.map((item) => <div className="renewal-row" key={item.id}><strong>{formatDate(item.previousExpiry)} → {formatDate(item.newExpiry)}</strong><small>{formatDate(item.createdAt.slice(0, 10))} · {item.note}</small></div>)}</div> : <p className="settings-copy">Belum ada perubahan tanggal masa berlaku yang tercatat.</p>}
        </div>
        <div className="modal-actions"><button className="button button-secondary" onClick={() => { openEdit(detail); setDetail(null); }}><Pencil size={14} /> Edit</button><button className="button button-secondary" onClick={() => void archive(detail)}><Archive size={14} /> Arsipkan</button></div>
      </Modal>}
    </div>
  );
}
