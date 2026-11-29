import { useEffect, useState } from "react";
import {
  ArrowUpRight, CalendarClock, FileCheck2, FileWarning, Plus, ShieldAlert,
  SquareCheck, Sparkles, UserCheck,
} from "lucide-react";
import { useWorkspace } from "../../app/useWorkspace";
import { daysFromToday, deadlineLabel, formatDate, formatDateTime, getJakartaGreeting, formatJakartaDate, legalStatus } from "../../domain/dates";
import { EmptyState } from "../../shared/components/EmptyState";
import { StatusBadge } from "../../shared/components/StatusBadge";

interface DashboardPageProps {
  onNavigate: (page: string, filter?: string) => void;
  onCreateLegal: () => void;
  onCreateTask: () => void;
}

export function DashboardPage({ onNavigate, onCreateLegal, onCreateTask }: DashboardPageProps) {
  const { data, isLoading } = useWorkspace();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  if (isLoading || !data) {
    return <div className="page-stack"><div className="panel"><p>Memuat ringkasan workspace...</p></div></div>;
  }

  const activeTasks = data.tasks.filter((task) => !["Selesai", "Dibatalkan"].includes(task.status));
  const completedTasks = data.tasks.filter((task) => task.status === "Selesai");
  const overdueTasks = activeTasks.filter((task) => task.dueAt && (daysFromToday(task.dueAt) ?? 0) < 0);
  const todayTasks = activeTasks.filter((task) => task.dueAt && daysFromToday(task.dueAt) === 0);
  const activeDocuments = data.legalRecords.filter((record) => !record.archivedAt);
  const expiredDocs = activeDocuments.filter((record) => legalStatus(record.expiresAt) === "expired");
  const criticalDocs = activeDocuments.filter((record) => legalStatus(record.expiresAt) === "critical");
  const soonDocs = activeDocuments.filter((record) => legalStatus(record.expiresAt) === "soon");
  const undeterminedDocs = activeDocuments.filter((record) => legalStatus(record.expiresAt) === "undetermined");

  const deadlineRows = [
    ...activeDocuments.filter((record) => record.expiresAt && legalStatus(record.expiresAt) !== "safe").map((record) => ({
      id: record.id,
      title: record.name,
      subtitle: record.number || record.kind,
      date: record.expiresAt as string,
      type: "Dokumen",
      status: legalStatus(record.expiresAt),
    })),
    ...activeTasks.filter((task) => task.dueAt).map((task) => ({
      id: task.id,
      title: task.title,
      subtitle: "Tugas · " + task.status,
      date: task.dueAt as string,
      type: "Tugas",
      status: (daysFromToday(task.dueAt) ?? 31) < 0 ? "expired" : (daysFromToday(task.dueAt) ?? 31) <= 7 ? "critical" : (daysFromToday(task.dueAt) ?? 31) <= 30 ? "soon" : "safe",
    })),
  ].filter((item) => item.status !== "safe").sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);

  const reminders = data.notifications.filter((item) => item.status === "planned" && item.eventType === "document_expiry").length;
  const greeting = getJakartaGreeting(now);

  return (
    <div className="page-stack">
      <section className="welcome-panel">
        <div>
          <div className="eyebrow"><Sparkles size={14} /> PERSONAL-FIRST GENERAL AFFAIR</div>
          <h1>{greeting}{data.settings.ownerName ? ", " + data.settings.ownerName : ""}.</h1>
          <p>Ini daftar tindakan yang perlu Anda perhatikan hari ini. Semua ringkasan berasal dari data workspace.</p>
          <div className="welcome-actions">
            <button className="button button-primary" onClick={onCreateLegal}><Plus size={16} /> Tambah dokumen</button>
            <button className="button button-secondary" onClick={onCreateTask}><SquareCheck size={16} /> Buat tugas</button>
          </div>
        </div>
        <div className="welcome-date">
          <span>HARI INI</span>
          <strong>{formatJakartaDate(now)}</strong>
          <small>{new Intl.DateTimeFormat("id-ID", { weekday: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(now)}</small>
        </div>
      </section>

      <section className="stats-grid">
        <button type="button" className="stat-card" onClick={() => onNavigate("legal", "Aktif")}>
          <div className="stat-top"><span>Dokumen aktif</span><FileCheck2 size={18} /></div>
          <strong>{activeDocuments.length}</strong>
          <small>{expiredDocs.length + criticalDocs.length + soonDocs.length} butuh perhatian · {undeterminedDocs.length} tanpa tanggal</small>
          <span className="stat-link">Buka legalitas <ArrowUpRight size={14} /></span>
        </button>
        <button type="button" className="stat-card" onClick={() => onNavigate("tasks", "Belum selesai")}>
          <div className="stat-top"><span>Tugas belum selesai</span><SquareCheck size={18} /></div>
          <strong>{activeTasks.length}</strong>
          <small>{overdueTasks.length} terlambat · {todayTasks.length} jatuh tempo hari ini</small>
          <span className="stat-link">Buka tugas <ArrowUpRight size={14} /></span>
        </button>
        <button type="button" className="stat-card" onClick={() => onNavigate("legal", "Perlu perhatian")}>
          <div className="stat-top"><span>Expired / kritis</span><ShieldAlert size={18} /></div>
          <strong className={expiredDocs.length + criticalDocs.length ? "stat-danger" : ""}>{expiredDocs.length + criticalDocs.length}</strong>
          <small>{expiredDocs.length} expired · {criticalDocs.length} dalam 7 hari</small>
          <span className="stat-link">Tinjau sekarang <ArrowUpRight size={14} /></span>
        </button>
        <button type="button" className="stat-card" onClick={() => onNavigate("tasks", "Selesai")}>
          <div className="stat-top"><span>Tugas selesai</span><UserCheck size={18} /></div>
          <strong>{completedTasks.length}</strong>
          <small>{data.tasks.length ? Math.round(completedTasks.length / data.tasks.length * 100) : 0}% dari semua tugas tercatat</small>
          <span className="stat-link">Lihat tugas <ArrowUpRight size={14} /></span>
        </button>
      </section>

      <div className="dashboard-grid">
        <section className="panel panel-deadlines">
          <div className="panel-heading">
            <div><span className="eyebrow">DAFTAR TINDAKAN</span><h2>Tenggat terdekat</h2></div>
            <button className="text-button" onClick={() => onNavigate("legal")}>Lihat legalitas <ArrowUpRight size={14} /></button>
          </div>
          {deadlineRows.length ? (
            <div className="deadline-list">
              {deadlineRows.map((item) => (
                <div className="deadline-row" key={item.type + item.id}>
                  <div className={"deadline-icon deadline-" + item.status}>{item.type === "Tugas" ? <CalendarClock size={17} /> : <FileWarning size={17} />}</div>
                  <div className="deadline-main"><strong>{item.title}</strong><small>{item.subtitle} · {formatDate(item.date)}</small></div>
                  <StatusBadge tone={item.status === "expired" || item.status === "critical" ? "danger" : "warning"}>{item.type === "Tugas" && item.status === "expired" ? "Terlambat" : item.status === "expired" ? "Expired" : deadlineLabel(item.date)}</StatusBadge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={<CalendarClock size={22} />} title="Tidak ada tenggat mendesak" description="Dokumen dan tugas dengan deadline dekat akan muncul di sini." action={<button className="button button-secondary button-small" onClick={onCreateLegal}>Tambah dokumen</button>} />
          )}
        </section>

        <section className="panel">
          <div className="panel-heading"><div><span className="eyebrow">AKTIVITAS NYATA</span><h2>Terakhir diperbarui</h2></div></div>
          {data.activities.length ? (
            <div className="activity-list">
              {data.activities.slice(0, 6).map((item) => (
                <div className="activity-row" key={item.id}>
                  <span className="activity-dot" />
                  <div><strong>{item.action}</strong><small>{item.entity} · {formatDateTime(item.createdAt)}</small></div>
                </div>
              ))}
            </div>
          ) : <EmptyState icon={<Sparkles size={22} />} title="Belum ada aktivitas" description="Perubahan dokumen dan tugas akan dicatat di sini." />}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">STATUS DOKUMEN</span><h2>Perhatian masa berlaku</h2></div><button className="text-button" onClick={() => onNavigate("legal")}>Kelola dokumen <ArrowUpRight size={14} /></button></div>
        <div className="legal-summary-grid">
          <button type="button" onClick={() => onNavigate("legal", "Expired")} aria-label={`Lihat ${expiredDocs.length} dokumen expired`}><span>Expired</span><strong className="text-danger">{expiredDocs.length}</strong></button>
          <button type="button" onClick={() => onNavigate("legal", "Kritis")} aria-label={`Lihat ${criticalDocs.length} dokumen kritis`}><span>Kritis · 0–7 hari</span><strong className="text-danger">{criticalDocs.length}</strong></button>
          <button type="button" onClick={() => onNavigate("legal", "Segera")} aria-label={`Lihat ${soonDocs.length} dokumen segera berakhir`}><span>Segera · 8–30 hari</span><strong className="text-warning">{soonDocs.length}</strong></button>
          <button type="button" onClick={() => onNavigate("legal", "Belum ditentukan")} aria-label={`Lihat ${undeterminedDocs.length} dokumen tanpa tanggal`}><span>Tanpa tanggal</span><strong>{undeterminedDocs.length}</strong></button>
        </div>
        <p className="page-footnote">Pengingat H-30, H-15, H-7, H-3, H-1 dan H-0 dievaluasi saat aplikasi dibuka dan selama GAHub aktif. Notifikasi tidak dijanjikan saat browser tertutup.</p>
      </section>

      <section className="panel quick-panel">
        <div className="panel-heading"><div><span className="eyebrow">AKSES CEPAT</span><h2>Kelola pekerjaan GA</h2></div></div>
        <div className="quick-grid">
          <button className="quick-item" onClick={() => onNavigate("legal")}><FileCheck2 size={20} /><span><strong>Legalitas & STNK</strong><small>Dokumen, lampiran, riwayat perpanjangan</small></span><ArrowUpRight size={15} /></button>
          <button className="quick-item" onClick={() => onNavigate("documents")}><FileWarning size={20} /><span><strong>Generator surat</strong><small>Gunakan template SIK resmi</small></span><ArrowUpRight size={15} /></button>
          <button className="quick-item" onClick={() => onNavigate("tasks")}><SquareCheck size={20} /><span><strong>Tugas & follow-up</strong><small>Catat dan pantau pekerjaan</small></span><ArrowUpRight size={15} /></button>
        </div>
      </section>
      <p className="page-footnote">{reminders} pengingat menunggu ditandai dilihat · Dashboard diperbarui dari database workspace.</p>
    </div>
  );
}
