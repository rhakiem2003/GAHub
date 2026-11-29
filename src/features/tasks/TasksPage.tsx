import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  CalendarDays, CalendarRange, Check, Circle, Pencil, Plus,
  Search, SquareCheck, Trash2, X,
} from "lucide-react";
import { useWorkspace } from "../../app/useWorkspace";
import { daysFromToday, formatDate, todayJakartaISO } from "../../domain/dates";
import { isTaskFilter, matchesTaskFilter, TASK_FILTERS, toggleTaskFilter } from "../../domain/taskFilters";
import type { TaskFilter } from "../../domain/taskFilters";
import type { TaskCategory, TaskFormValues, TaskRecord, TaskStatus } from "../../domain/models";
import { EmptyState } from "../../shared/components/EmptyState";
import { Field, Modal } from "../../shared/components/Modal";
import { StatusBadge } from "../../shared/components/StatusBadge";

const emptyForm: TaskFormValues = {
  title: "", details: "", category: "Operasional", priority: "Sedang",
  startAt: "", dueAt: "", notes: "", linkedEntityType: "", linkedEntityId: "",
};
const statuses: TaskStatus[] = ["Belum Mulai", "Berjalan", "Ditunda", "Selesai", "Dibatalkan"];
const categories: TaskCategory[] = ["Operasional", "Administrasi", "Follow-up", "Pemeliharaan", "Lainnya"];
const EMPTY_TASKS: TaskRecord[] = [];
const statusTone = (status: TaskStatus) => status === "Selesai" ? "success" : status === "Ditunda" ? "warning" : status === "Dibatalkan" ? "neutral" : status === "Berjalan" ? "info" : "neutral";

function toForm(task: TaskRecord): TaskFormValues {
  return {
    title: task.title,
    details: task.details,
    category: task.category,
    priority: task.priority,
    startAt: task.startAt || "",
    dueAt: task.dueAt || "",
    notes: task.notes,
    linkedEntityType: task.linkedEntityType || "",
    linkedEntityId: task.linkedEntityId || "",
  };
}

function monthLabel(month: Date): string {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(month);
}

function monthDays(month: Date): string[] {
  const year = month.getUTCFullYear();
  const monthIndex = month.getUTCMonth();
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: string[] = [];
  for (let index = 0; index < mondayOffset; index += 1) cells.push("");
  for (let day = 1; day <= count; day += 1) cells.push([year, String(monthIndex + 1).padStart(2, "0"), String(day).padStart(2, "0")].join("-"));
  return cells;
}

export function TasksPage({ searchQuery = "", focusFilter, focusTaskId, focusRequestId }: { searchQuery?: string; focusFilter?: string; focusTaskId?: string; focusRequestId?: number }) {
  const { data, isLoading, error, createTask, updateTask, deleteTask } = useWorkspace();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<TaskFilter>(() => isTaskFilter(focusFilter) ? focusFilter : "Semua");
  const [appliedFocusFilter, setAppliedFocusFilter] = useState(focusFilter);
  if (focusFilter !== appliedFocusFilter) {
    setAppliedFocusFilter(focusFilter);
    setFilter(isTaskFilter(focusFilter) ? focusFilter : "Semua");
  }
  const [view, setView] = useState<"list" | "calendar">("list");
  const focusedTaskRef = useRef<HTMLElement | null>(null);
  const [month, setMonth] = useState(() => {
    const [year, monthValue] = todayJakartaISO().split("-").map(Number);
    return new Date(Date.UTC(year, monthValue - 1, 1));
  });
  const focusRequestKey = focusTaskId ? focusTaskId + ":" + (focusRequestId ?? "") : "";
  const [appliedFocusRequestKey, setAppliedFocusRequestKey] = useState(focusRequestKey);
  if (focusRequestKey && focusRequestKey !== appliedFocusRequestKey) {
    setAppliedFocusRequestKey(focusRequestKey);
    setFilter("Semua");
    setView("list");
  }
  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<TaskRecord | null>(null);
  const [form, setForm] = useState<TaskFormValues>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const query = (searchQuery || search).trim().toLocaleLowerCase("id-ID");

  const tasks = data?.tasks ?? EMPTY_TASKS;
  const filtered = useMemo(() => tasks.filter((task) => {
    const matchQuery = [task.title, task.details, task.notes, task.category].join(" ").toLocaleLowerCase("id-ID").includes(query);
    return matchQuery && matchesTaskFilter(task, filter);
  }).sort((a, b) => {
    if (a.status === "Selesai" && b.status !== "Selesai") return 1;
    if (a.status !== "Selesai" && b.status === "Selesai") return -1;
    return (a.dueAt || "9999-12-31").localeCompare(b.dueAt || "9999-12-31");
  }), [tasks, query, filter]);

  useEffect(() => {
    if (!focusTaskId || view !== "list") return;
    focusedTaskRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusTaskId, focusRequestId, filtered, view]);

  if (isLoading) return <div className="panel"><p>Memuat tugas...</p></div>;
  if (!data) return <div className="panel"><div className="inline-error">{error || "Workspace belum tersedia."}</div></div>;

  const activeTasks = tasks.filter((task) => !["Selesai", "Dibatalkan"].includes(task.status));
  const doneCount = tasks.filter((task) => task.status === "Selesai").length;
  const overdueCount = tasks.filter((task) => matchesTaskFilter(task, "Terlambat")).length;
  const todayCount = tasks.filter((task) => matchesTaskFilter(task, "Jatuh tempo hari ini")).length;
  const calendarCells = monthDays(month);
  const tasksByDate = new Map<string, TaskRecord[]>();
  for (const task of filtered) {
    if (!task.dueAt) continue;
    tasksByDate.set(task.dueAt, [...(tasksByDate.get(task.dueAt) || []), task]);
  }

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setActionError("");
    setIsOpen(true);
  };

  const openEdit = (task: TaskRecord) => {
    setEditing(task);
    setForm(toForm(task));
    setActionError("");
    setIsOpen(true);
  };

  const saveTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.title.trim()) {
      setActionError("Judul tugas wajib diisi.");
      return;
    }
    if (form.startAt && form.dueAt && form.dueAt < form.startAt) {
      setActionError("Tenggat tidak boleh sebelum tanggal mulai.");
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      if (editing) {
        await updateTask({
          ...editing,
          ...form,
          title: form.title.trim(),
          details: form.details.trim(),
          notes: form.notes.trim(),
          linkedEntityType: form.linkedEntityType || null,
          linkedEntityId: form.linkedEntityId || null,
        });
      } else {
        await createTask(form);
      }
      setIsOpen(false);
      setForm(emptyForm);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Tugas gagal disimpan.");
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (task: TaskRecord, status: TaskStatus) => {
    try {
      await updateTask({ ...task, status, completedAt: status === "Selesai" ? new Date().toISOString() : null });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Status tugas gagal diperbarui.");
    }
  };

  const removeTask = async (task: TaskRecord) => {
    if (!window.confirm("Hapus tugas " + task.title + "? Tindakan ini tidak dapat dibatalkan.")) return;
    try {
      await deleteTask(task);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Tugas gagal dihapus.");
    }
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div><span className="eyebrow">PENGELOLAAN PEKERJAAN</span><h1>Tugas & follow-up</h1><p>Catat pekerjaan, tenggat, catatan, dan tindak lanjut dalam satu daftar.</p></div>
        <button className="button button-primary" onClick={openNew}><Plus size={16} /> Buat tugas</button>
      </div>
      {actionError && <div className="inline-error page-error" role="alert">{actionError}<button className="icon-button" aria-label="Tutup pesan" onClick={() => setActionError("")}><X size={14} /></button></div>}
      <div className="mini-stats" aria-label="Filter cepat daftar tugas">
        <button type="button" aria-pressed={filter === "Belum selesai"} onClick={() => { setView("list"); setFilter((current) => toggleTaskFilter(current, "Belum selesai")); }}><span>Belum selesai</span><strong>{activeTasks.length}</strong></button>
        <button type="button" aria-pressed={filter === "Terlambat"} onClick={() => { setView("list"); setFilter((current) => toggleTaskFilter(current, "Terlambat")); }}><span>Terlambat</span><strong className={overdueCount ? "text-danger" : ""}>{overdueCount}</strong></button>
        <button type="button" aria-pressed={filter === "Jatuh tempo hari ini"} onClick={() => { setView("list"); setFilter((current) => toggleTaskFilter(current, "Jatuh tempo hari ini")); }}><span>Jatuh tempo hari ini</span><strong className={todayCount ? "text-warning" : ""}>{todayCount}</strong></button>
        <button type="button" aria-pressed={filter === "Selesai"} onClick={() => { setView("list"); setFilter((current) => toggleTaskFilter(current, "Selesai")); }}><span>Selesai</span><strong>{doneCount}</strong></button>
      </div>

      <section className="panel">
        <div className="table-toolbar">
          <div className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari judul, detail, atau catatan..." aria-label="Cari tugas" /></div>
          <div className="toolbar-right">
            <div className="filter-group">{TASK_FILTERS.map((value) => <button key={value} className={"filter-chip " + (filter === value ? "active" : "")} onClick={() => setFilter(value)}>{value}</button>)}</div>
            <div className="view-toggle"><button className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-label="Tampilan daftar"><SquareCheck size={15} /></button><button className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")} aria-label="Tampilan kalender"><CalendarRange size={15} /></button></div>
          </div>
        </div>

        {view === "list" ? filtered.length ? (
          <div className="task-list">
            {filtered.map((task) => {
              const days = task.dueAt ? daysFromToday(task.dueAt) : null;
              const overdue = task.status !== "Selesai" && task.status !== "Dibatalkan" && days !== null && days < 0;
              return (
                <article className={"task-row " + (task.status === "Selesai" ? "task-complete" : "") + (task.id === focusTaskId ? " task-row-focused" : "")} ref={task.id === focusTaskId ? focusedTaskRef : undefined} key={task.id}>
                  <button className={"task-check " + (task.status === "Selesai" ? "checked" : "")} aria-label={task.status === "Selesai" ? "Tandai belum selesai" : "Tandai selesai"} onClick={() => void changeStatus(task, task.status === "Selesai" ? "Belum Mulai" : "Selesai")}>{task.status === "Selesai" ? <Check size={15} /> : <Circle size={16} />}</button>
                  <div className="task-copy">
                    <strong>{task.title}</strong>
                    {task.details && <p>{task.details}</p>}
                    <div className="task-meta">
                      <span><CalendarDays size={13} /> {task.dueAt ? formatDate(task.dueAt) : "Tanpa tenggat"}</span>
                      <StatusBadge tone={task.priority === "Tinggi" ? "danger" : task.priority === "Sedang" ? "warning" : "neutral"}>{task.priority}</StatusBadge>
                      <StatusBadge tone={statusTone(task.status)}>{task.status}</StatusBadge>
                      {overdue && <StatusBadge tone="danger">Terlambat</StatusBadge>}
                      <span>{task.category}</span>
                    </div>
                  </div>
                  <select className="status-select" aria-label="Status tugas" value={task.status} onChange={(event) => void changeStatus(task, event.target.value as TaskStatus)}>{statuses.map((status) => <option key={status}>{status}</option>)}</select>
                  <button className="icon-button" aria-label="Edit tugas" onClick={() => openEdit(task)}><Pencil size={15} /></button>
                  <button className="icon-button icon-danger" aria-label="Hapus tugas" onClick={() => void removeTask(task)}><Trash2 size={15} /></button>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={<SquareCheck size={22} />} title={query || filter !== "Semua" ? "Tidak ada tugas yang cocok" : "Belum ada tugas"} description={query || filter !== "Semua" ? "Coba kata kunci, pilih filter lain, atau klik kartu yang aktif sekali lagi untuk mengembalikan daftar." : "Catat pekerjaan atau follow-up pertama yang perlu dilakukan."} action={!query && filter === "Semua" ? <button className="button button-primary button-small" onClick={openNew}><Plus size={15} /> Buat tugas pertama</button> : undefined} />
        ) : (
          <div className="calendar-view">
            <div className="calendar-toolbar"><button className="button button-secondary button-small" onClick={() => setMonth((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1)))}>← Sebelumnya</button><strong>{monthLabel(month)}</strong><button className="button button-secondary button-small" onClick={() => setMonth((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 1)))}>Berikutnya →</button></div>
            <div className="calendar-grid">
              {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((day) => <div className="calendar-day-head" key={day}>{day}</div>)}
              {calendarCells.map((date, index) => {
                const dayTasks = date ? tasksByDate.get(date) || [] : [];
                return <div key={date || "blank-" + index} className={"calendar-cell " + (!date ? "calendar-blank" : date === todayJakartaISO() ? "calendar-today" : "")}>
                  {date && <><span className="calendar-date">{Number(date.slice(-2))}</span>{dayTasks.slice(0, 2).map((task) => <button key={task.id} className={"calendar-task calendar-task-" + task.priority.toLowerCase()} onClick={() => openEdit(task)} title={task.title}>{task.title}</button>)}{dayTasks.length > 2 && <small>+{dayTasks.length - 2} tugas</small>}</>}
                </div>;
              })}
            </div>
            {!filtered.some((task) => task.dueAt?.startsWith(month.toISOString().slice(0, 7))) && <p className="page-footnote">Tidak ada tugas pada bulan ini dengan filter yang dipilih.</p>}
          </div>
        )}
      </section>
      <p className="page-footnote">Perubahan status dan tindakan penting dicatat pada audit log workspace.</p>

      {isOpen && <Modal title={editing ? "Edit tugas" : "Buat tugas"} description="Catat tindakan dan tenggat. Data dapat ditautkan ke dokumen legalitas." onClose={() => !saving && setIsOpen(false)} size="large">
        <form className="form-stack" onSubmit={(event) => void saveTask(event)}>
          <Field label="Judul tugas" required><input required autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Contoh: Perpanjang STNK kendaraan operasional" /></Field>
          <Field label="Detail pekerjaan"><textarea rows={3} value={form.details} onChange={(event) => setForm({ ...form, details: event.target.value })} placeholder="Uraian pekerjaan, langkah berikutnya, atau konteks..." /></Field>
          <div className="form-grid">
            <Field label="Kategori"><select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as TaskCategory })}>{categories.map((category) => <option key={category}>{category}</option>)}</select></Field>
            <Field label="Prioritas"><select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as TaskFormValues["priority"] })}><option>Tinggi</option><option>Sedang</option><option>Rendah</option></select></Field>
            <Field label="Tanggal mulai"><input type="date" value={form.startAt} onChange={(event) => setForm({ ...form, startAt: event.target.value })} /></Field>
            <Field label="Tenggat"><input type="date" value={form.dueAt} onChange={(event) => setForm({ ...form, dueAt: event.target.value })} /></Field>
            <Field label="Tautkan ke dokumen"><select value={form.linkedEntityId} onChange={(event) => setForm({ ...form, linkedEntityType: event.target.value ? "document" : "", linkedEntityId: event.target.value })}><option value="">Tidak ditautkan</option>{data.legalRecords.filter((record) => !record.archivedAt).map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}</select></Field>
          </div>
          <Field label="Catatan"><textarea rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Catatan lanjutan..." /></Field>
          {actionError && <div className="inline-error" role="alert">{actionError}</div>}
          <div className="modal-actions"><button type="button" className="button button-secondary" disabled={saving} onClick={() => setIsOpen(false)}>Batal</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? "Menyimpan..." : editing ? "Simpan perubahan" : "Simpan tugas"}</button></div>
        </form>
      </Modal>}
    </div>
  );
}
