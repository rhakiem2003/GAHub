import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell, BellRing, ChevronDown, ClipboardList, FileCheck2, FileText, LayoutDashboard,
  LogOut, Menu, Search, Settings2, ShieldCheck, X,
} from "lucide-react";
import { AuthProvider } from "./app/AuthProvider";
import { useAuth } from "./app/useAuth";
import { WorkspaceProvider } from "./app/WorkspaceProvider";
import { useWorkspace } from "./app/useWorkspace";
import { ReminderProvider } from "./app/ReminderProvider";
import { getVisibleReminders, parseReminderLink } from "./app/reminderRules";
import { todayJakartaISO } from "./domain/dates";
import { LoginPage } from "./features/auth/LoginPage";
import { ResetPasswordPage } from "./features/auth/ResetPasswordPage";
import { SetupRequiredPage } from "./features/auth/SetupRequiredPage";
const DashboardPage = lazy(() => import("./features/dashboard/DashboardPage").then((module) => ({ default: module.DashboardPage })));
const LegalPage = lazy(() => import("./features/legal/LegalPage").then((module) => ({ default: module.LegalPage })));
const TasksPage = lazy(() => import("./features/tasks/TasksPage").then((module) => ({ default: module.TasksPage })));
const DocumentGeneratorPage = lazy(() => import("./features/documents/DocumentGeneratorPage").then((module) => ({ default: module.DocumentGeneratorPage })));
const SettingsPage = lazy(() => import("./features/settings/SettingsPage").then((module) => ({ default: module.SettingsPage })));
import { isCloudConfigured } from "./infrastructure/supabase/client";
import { AstryxProvider } from "./shared/ui/AstryxProvider";

type PageId = "dashboard" | "legal" | "documents" | "tasks" | "settings";

const navigation: { id: PageId; label: string; icon: typeof LayoutDashboard; section: string }[] = [
  { id: "dashboard", label: "Ringkasan", icon: LayoutDashboard, section: "WORKSPACE" },
  { id: "legal", label: "Legalitas & STNK", icon: FileCheck2, section: "OPERASIONAL" },
  { id: "documents", label: "Generator dokumen", icon: FileText, section: "OPERASIONAL" },
  { id: "tasks", label: "Tugas & follow-up", icon: ClipboardList, section: "OPERASIONAL" },
  { id: "settings", label: "Pengaturan", icon: Settings2, section: "SISTEM" },
];

const pageTitles: Record<PageId, string> = {
  dashboard: "Ringkasan",
  legal: "Legalitas & STNK",
  documents: "Generator dokumen",
  tasks: "Tugas & follow-up",
  settings: "Pengaturan",
};

const EMPTY_SEARCH_DATA = {
  legalRecords: [] as NonNullable<ReturnType<typeof useWorkspace>["data"]>["legalRecords"],
  tasks: [] as NonNullable<ReturnType<typeof useWorkspace>["data"]>["tasks"],
  generatedDocuments: [] as NonNullable<ReturnType<typeof useWorkspace>["data"]>["generatedDocuments"],
};

function LoadingScreen({ label = "Memuat GAHub..." }: { label?: string }) {
  return <main className="auth-screen"><div className="loading-card"><span className="loading-mark"><ShieldCheck size={24} /></span><strong>GAHub</strong><small>{label}</small><span className="loading-bar" /></div></main>;
}

function WorkspaceErrorScreen({ message, onRetry, onSignOut }: { message: string; onRetry: () => void; onSignOut: () => void }) {
  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="brand auth-brand"><div className="brand-mark"><ShieldCheck size={22} /></div><div className="brand-copy"><strong>GAHub</strong><small>WORKSPACE</small></div></div>
        <h1>Workspace belum dapat dibuka</h1>
        <p>{message}</p>
        <div className="inline-error" role="alert">Data belum ditampilkan. Periksa koneksi atau konfigurasi Supabase; aplikasi tidak beralih ke data contoh.</div>
        <div className="modal-actions"><button className="button button-secondary" onClick={onSignOut}>Keluar</button><button className="button button-primary" onClick={onRetry}>Coba lagi</button></div>
      </section>
    </main>
  );
}

function AppShell() {
  const { data, isLoading, error, refresh, markReminderShown } = useWorkspace();
  const { signOut } = useAuth();
  const [activePage, setActivePage] = useState<PageId>("dashboard");
  const [pageFilter, setPageFilter] = useState<{ page: PageId; filter: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [focusTarget, setFocusTarget] = useState<{ page: PageId; id: string; requestId: number } | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [appliedReminderKey, setAppliedReminderKey] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const reminderPopoverRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const isMacOS = /mac/i.test(navigator.platform);
  const today = todayJakartaISO();

  const searchData = data ?? EMPTY_SEARCH_DATA;
  const visibleReminders = useMemo(() => data ? getVisibleReminders(data, today) : [], [data, today]);
  const unreadCount = visibleReminders.length;
  const globalResults = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase("id-ID");
    if (!query) return [];
    const items = [
      ...searchData.legalRecords.filter((item) => [item.name, item.number, item.vehicleNumber, item.owner, item.entity].join(" ").toLocaleLowerCase("id-ID").includes(query))
        .map((item) => ({ id: item.id, title: item.name, detail: item.number || item.kind, page: "legal" as PageId, type: "Dokumen" })),
      ...searchData.tasks.filter((item) => [item.title, item.details, item.notes].join(" ").toLocaleLowerCase("id-ID").includes(query))
        .map((item) => ({ id: item.id, title: item.title, detail: item.status + " · " + item.priority, page: "tasks" as PageId, type: "Tugas" })),
      ...searchData.generatedDocuments.filter((item) => [item.templateName, item.fileName].join(" ").toLocaleLowerCase("id-ID").includes(query))
        .map((item) => ({ id: item.id, title: item.templateName, detail: item.fileName, page: "documents" as PageId, type: "Dokumen dibuat" })),
    ];
    return items.slice(0, 8);
  }, [searchData, searchQuery]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcutPressed = isMacOS
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey;
      if (shortcutPressed && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setRemindersOpen(false);
        setSearchOpen(true);
        searchInputRef.current?.focus();
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        if (remindersOpen) bellRef.current?.focus();
        setRemindersOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMacOS, remindersOpen]);

  const reminderTarget = parseReminderLink(window.location.search);
  const reminderTargetKey = reminderTarget ? reminderTarget.documentId + ":" + reminderTarget.reminderKey : "";
  if (reminderTarget && data && reminderTargetKey !== appliedReminderKey) {
    setAppliedReminderKey(reminderTargetKey);
    const record = data.legalRecords.find((item) => item.id === reminderTarget.documentId);
    if (record) {
      setPageFilter(null);
      setActivePage("legal");
      setSearchQuery("");
      setSearchOpen(false);
      setMobileSidebarOpen(false);
      setFocusTarget((current) => ({ page: "legal", id: reminderTarget.documentId, requestId: (current?.requestId ?? 0) + 1 }));
    }
  }

  useEffect(() => {
    if (!reminderTarget || !data) return;

    const record = data.legalRecords.find((item) => item.id === reminderTarget.documentId);
    if (record) {
      const reminder = data.notifications.find((item) => item.dedupeKey === reminderTarget.reminderKey && item.targetEntityId === reminderTarget.documentId);
      if (reminder) {
        void markReminderShown(reminderTarget.reminderKey).catch((error: unknown) => {
          console.error("GAHub failed to open reminder:", error);
        });
      }
    }

    const url = new URL(window.location.href);
    url.searchParams.delete("reminder");
    url.searchParams.delete("reminderKey");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [reminderTarget, data, markReminderShown]);

  useEffect(() => {
    if (remindersOpen) {
      reminderPopoverRef.current?.querySelector<HTMLButtonElement>("[data-reminder-close]")?.focus();
    }
  }, [remindersOpen]);

  useEffect(() => {
    if (!remindersOpen) return;
    const onOutsidePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !reminderPopoverRef.current?.contains(event.target)) {
        setRemindersOpen(false);
      }
    };
    document.addEventListener("pointerdown", onOutsidePointerDown);
    return () => document.removeEventListener("pointerdown", onOutsidePointerDown);
  }, [remindersOpen]);

  if (isLoading) return <LoadingScreen label="Mengambil data workspace..." />;
  if (!data) return <WorkspaceErrorScreen message={error || "Data workspace belum tersedia."} onRetry={() => void refresh()} onSignOut={() => void signOut()} />;

  const navigate = (page: string, filter?: string) => {
    if (navigation.some((item) => item.id === page)) setActivePage(page as PageId);
    setMobileSidebarOpen(false);
    setSearchOpen(false);
    setSearchQuery("");
    setFocusTarget(null);
    setPageFilter((page === "legal" || page === "tasks") && filter ? { page: page as PageId, filter } : null);
  };

  const openGlobalResult = (item: (typeof globalResults)[number]) => {
    setPageFilter(null);
    if (navigation.some((navItem) => navItem.id === item.page)) setActivePage(item.page);
    setFocusTarget((current) => ({ page: item.page, id: item.id, requestId: (current?.requestId ?? 0) + 1 }));
    setMobileSidebarOpen(false);
    setSearchOpen(false);
  };

  const markReminderRead = async (key: string) => {
    try {
      await markReminderShown(key);
    } catch (error) {
      console.error("GAHub failed to mark reminder as read:", error);
    }
  };

  const markAllRemindersRead = async () => {
    await Promise.all(visibleReminders.map((item) => markReminderRead(item.key)));
  };

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3500);
  };

  const groupedNavigation = navigation.reduce<Record<string, typeof navigation>>((groups, item) => {
    groups[item.section] = [...(groups[item.section] || []), item];
    return groups;
  }, {});

  return (
    <AstryxProvider mode={data.settings.theme}>
      <div className={"app-shell theme-" + data.settings.theme}>
        {mobileSidebarOpen && <button className="mobile-scrim" aria-label="Tutup navigasi" onClick={() => setMobileSidebarOpen(false)} />}
        <aside className={"sidebar " + (mobileSidebarOpen ? "sidebar-open" : "")}>
          <div className="brand">
            <div className="brand-mark"><ShieldCheck size={21} strokeWidth={2.2} /></div>
            <div className="brand-copy"><strong>GAHub</strong><small>GENERAL AFFAIR</small></div>
            <button className="icon-button mobile-close" aria-label="Tutup menu" onClick={() => setMobileSidebarOpen(false)}><X size={18} /></button>
          </div>
          <div className="workspace-switcher">
            <div className="workspace-avatar">GA</div>
            <div className="workspace-label"><strong>{data.settings.name}</strong><small>{data.settings.timezone}</small></div>
            <span className="workspace-owner">OWNER</span>
          </div>
          <nav className="side-nav" aria-label="Navigasi utama">
            {Object.entries(groupedNavigation).map(([section, items]) => (
              <div className="nav-section" key={section}>
                <span className="nav-section-label">{section}</span>
                {items.map((item) => {
                  const Icon = item.icon;
                  return <button key={item.id} className={"nav-item " + (activePage === item.id ? "nav-active" : "")} onClick={() => navigate(item.id)} aria-current={activePage === item.id ? "page" : undefined}><Icon size={18} strokeWidth={1.8} /><span>{item.label}</span>{activePage === item.id && <span className="nav-indicator" />}</button>;
                })}
              </div>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="local-status cloud-status"><span className="status-live-dot" /><div><strong>Terhubung ke workspace</strong><small>Data cloud · RLS aktif</small></div></div>
            <div className="sidebar-user"><div className="user-avatar">{(data.settings.ownerName || "GA").slice(0, 2).toUpperCase()}</div><div><strong>{data.settings.ownerName || "Owner"}</strong><small>Pemilik workspace</small></div><button className="icon-button" aria-label="Keluar" onClick={() => void signOut()}><LogOut size={16} /></button></div>
          </div>
        </aside>

        <div className="main-shell">
          <header className="topbar">
            <div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Buka menu" onClick={() => setMobileSidebarOpen(true)}><Menu size={19} /></button><div className="breadcrumb"><span>GAHub</span><span className="breadcrumb-separator">/</span><strong>{pageTitles[activePage]}</strong></div></div>
            <div className="topbar-right">
              <div className="global-search-wrap">
                <label className="global-search"><Search size={16} /><input ref={searchInputRef} value={searchQuery} onFocus={() => setSearchOpen(true)} onChange={(event) => { setSearchQuery(event.target.value); setSearchOpen(true); }} placeholder="Cari semua data..." aria-label="Pencarian global" role="combobox" aria-autocomplete="list" aria-controls="global-search-results" aria-expanded={searchOpen && Boolean(searchQuery.trim())} /><kbd>{isMacOS ? "⌘ K" : "Ctrl K"}</kbd></label>
                {searchOpen && searchQuery.trim() && (
                  <div className="global-search-results" id="global-search-results" role="listbox" aria-label="Hasil pencarian global">
                    {globalResults.length ? globalResults.map((item) => <button key={item.type + item.id} type="button" role="option" aria-selected="false" onClick={() => openGlobalResult(item)}><span className="search-result-type">{item.type}</span><strong>{item.title}</strong><small>{item.detail}</small></button>) : <div className="search-no-results">Tidak ada hasil untuk “{searchQuery}”.</div>}
                  </div>
                )}
              </div>
              <div className="reminder-wrap" ref={reminderPopoverRef}>
                <button ref={bellRef} className="icon-button topbar-bell" aria-label={unreadCount ? "Lihat " + unreadCount + " pengingat belum dibaca" : "Lihat pengingat"} aria-haspopup="dialog" aria-expanded={remindersOpen} aria-controls="reminder-popover" onClick={() => { setSearchOpen(false); setRemindersOpen((open) => !open); }}><Bell size={18} />{unreadCount > 0 && <span className="bell-badge" aria-hidden="true">{unreadCount}</span>}</button>
                {remindersOpen && (
                  <section className="reminder-popover" id="reminder-popover" role="dialog" aria-labelledby="reminder-popover-title">
                    <div className="reminder-popover-head">
                      <BellRing size={16} />
                      <strong id="reminder-popover-title">Pengingat dokumen</strong>
                      {unreadCount > 0 && <button className="text-button" type="button" onClick={() => void markAllRemindersRead()}>Tandai semua dibaca</button>}
                      <button className="icon-button" type="button" data-reminder-close aria-label="Tutup pengingat" onClick={() => { setRemindersOpen(false); bellRef.current?.focus(); }}><X size={16} /></button>
                    </div>
                    {visibleReminders.length ? visibleReminders.map((item) => (
                      <div className="reminder-item" key={item.key}>
                        <span>{item.title}</span>
                        <small>{item.message}</small>
                        <button className="text-button" type="button" onClick={() => void markReminderRead(item.key)}>Tandai dilihat</button>
                      </div>
                    )) : <div className="search-no-results">Tidak ada pengingat yang belum dibaca.</div>}
                    <p className="reminder-footnote">Dihitung saat GAHub aktif · {today}</p>
                  </section>
                )}
              </div>
              <div className="topbar-divider" />
              <button className="profile-button" onClick={() => navigate("settings")}><div className="user-avatar small">{(data.settings.ownerName || "GA").slice(0, 2).toUpperCase()}</div><ChevronDown size={14} /></button>
            </div>
          </header>
          <main className="main-content" onClick={() => searchOpen && setSearchOpen(false)}>
            <Suspense fallback={<div className="page-loading">Memuat modul...</div>}>
              {activePage === "dashboard" && <DashboardPage onNavigate={navigate} onCreateLegal={() => navigate("legal")} onCreateTask={() => navigate("tasks")} />}
              {activePage === "legal" && <LegalPage searchQuery={searchQuery} focusFilter={pageFilter?.page === "legal" ? pageFilter.filter : undefined} focusRecordId={focusTarget?.page === "legal" ? focusTarget.id : undefined} focusRequestId={focusTarget?.page === "legal" ? focusTarget.requestId : undefined} />}
              {activePage === "documents" && <DocumentGeneratorPage searchQuery={searchQuery} focusDocumentId={focusTarget?.page === "documents" ? focusTarget.id : undefined} focusRequestId={focusTarget?.page === "documents" ? focusTarget.requestId : undefined} onToast={notify} onNavigate={navigate} />}
              {activePage === "tasks" && <TasksPage searchQuery={searchQuery} focusFilter={pageFilter?.page === "tasks" ? pageFilter.filter : undefined} focusTaskId={focusTarget?.page === "tasks" ? focusTarget.id : undefined} focusRequestId={focusTarget?.page === "tasks" ? focusTarget.requestId : undefined} />}
              {activePage === "settings" && <SettingsPage onToast={notify} />}
            </Suspense>
          </main>
          <footer className="app-footer"><span>GAHub · Personal-first workspace</span><span>v1.3 · Cloud data</span></footer>
        </div>
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </AstryxProvider>
  );
}

function AuthenticatedApp() {
  const { session, isLoading, isRecovery, recoveryLinkError } = useAuth();
  if (isLoading) return <LoadingScreen label="Memeriksa akun..." />;
  if (isRecovery) return <ResetPasswordPage />;
  if (!session) return recoveryLinkError ? <ResetPasswordPage linkError={recoveryLinkError} /> : <LoginPage />;
  return <WorkspaceProvider><ReminderProvider><AppShell /></ReminderProvider></WorkspaceProvider>;
}

export default function App() {
  if (!isCloudConfigured) return <SetupRequiredPage />;
  return <AuthProvider><AuthenticatedApp /></AuthProvider>;
}
