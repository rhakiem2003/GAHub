import { useCallback, useEffect, useState } from "react";
import { BellRing, ShieldCheck } from "lucide-react";
import { useAuth } from "../../app/useAuth";
import { useWorkspace } from "../../app/useWorkspace";
import { supabase } from "../../infrastructure/supabase/client";
import { StatusBadge } from "../../shared/components/StatusBadge";
import {
  applicationServerKey,
  mapNotificationPermission,
  mapPushSubscription,
  type NotificationPermissionState,
} from "../../shared/lib/push";

interface StoredPushSubscription {
  endpoint: string;
  revoked_at: string | null;
}

interface Feedback {
  tone: "info" | "success" | "warning" | "danger";
  message: string;
}

export interface PushNotificationSettingsProps {
  onToast?: (message: string) => void;
}

function feedbackMessage(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? fallback + " " + cause.message : fallback;
}

export function PushNotificationSettings({ onToast }: PushNotificationSettingsProps = {}) {
  const { session } = useAuth();
  const { data: workspace } = useWorkspace();
  const userId = session?.user.id;
  const workspaceId = workspace?.workspaceId;
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim();
  const hasApis = typeof window !== "undefined"
    && "Notification" in window
    && "serviceWorker" in navigator
    && "PushManager" in window;
  const isSecure = typeof window !== "undefined" && window.isSecureContext;
  const isSupported = hasApis && isSecure;
  const [permission, setPermission] = useState<NotificationPermissionState>(() =>
    mapNotificationPermission(typeof Notification === "undefined" ? undefined : Notification.permission));
  const [browserSubscription, setBrowserSubscription] = useState<PushSubscription | null>(null);
  const [storedSubscription, setStoredSubscription] = useState<StoredPushSubscription | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!isSupported || !supabase || !userId || !workspaceId) {
      setBrowserSubscription(null);
      setStoredSubscription(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const currentSubscription = registration ? await registration.pushManager.getSubscription() : null;
      const query = supabase
        .from("push_subscriptions")
        .select("endpoint,revoked_at")
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId);
      const { data, error } = await query
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;

      let stored = data as unknown as StoredPushSubscription | null;
      if (currentSubscription && stored?.endpoint !== currentSubscription.endpoint) {
        const { data: exact, error: exactError } = await query
          .eq("endpoint", currentSubscription.endpoint)
          .maybeSingle();
        if (exactError) throw exactError;
        stored = exact as unknown as StoredPushSubscription | null;
      }
      setBrowserSubscription(currentSubscription);
      setStoredSubscription(stored);
      setPermission(mapNotificationPermission(Notification.permission));
      setFeedback(null);
    } catch (cause) {
      setFeedback({
        tone: "warning",
        message: feedbackMessage(cause, "Status langganan notifikasi belum dapat diperiksa."),
      });
    } finally {
      setIsLoading(false);
    }
  }, [isSupported, userId, workspaceId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void refreshStatus(), 0);
    return () => window.clearTimeout(timeout);
  }, [refreshStatus]);

  const enableNotifications = async () => {
    if (!vapidPublicKey || !isSupported || !supabase || !userId || !workspaceId) return;
    setIsBusy(true);
    setFeedback(null);
    let browserReady = false;
    try {
      const key = applicationServerKey(vapidPublicKey);
      const requestedPermission = await Notification.requestPermission();
      setPermission(mapNotificationPermission(requestedPermission));
      if (requestedPermission !== "granted") {
        setFeedback({ tone: "warning", message: "Izin notifikasi belum diberikan. GAHub tidak akan meminta lagi secara otomatis." });
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      browserReady = true;
      setBrowserSubscription(subscription);
      setPermission(mapNotificationPermission(Notification.permission));

      const keys = subscription.toJSON() as PushSubscriptionJSON & { p256dh?: string; auth?: string };
      if (!keys.p256dh || !keys.auth) throw new Error("Kunci langganan browser tidak lengkap.");
      const now = new Date().toISOString();
      const { error } = await supabase.from("push_subscriptions").upsert({
        workspace_id: workspaceId,
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        user_agent: navigator.userAgent.slice(0, 512),
        revoked_at: null,
        updated_at: now,
      }, { onConflict: "endpoint" });
      if (error) throw error;

      setStoredSubscription({ endpoint: subscription.endpoint, revoked_at: null });
      setFeedback({ tone: "success", message: "Notifikasi aktif untuk workspace dan perangkat ini." });
      onToast?.("Notifikasi browser berhasil diaktifkan.");
    } catch (cause) {
      setFeedback({
        tone: "danger",
        message: feedbackMessage(
          cause,
          browserReady
            ? "Browser sudah berlangganan, tetapi langganan belum tersimpan di workspace."
            : "Notifikasi belum dapat diaktifkan.",
        ),
      });
    } finally {
      setIsBusy(false);
    }
  };

  const disableNotifications = async () => {
    if (!browserSubscription || !supabase || !userId || !workspaceId) return;
    setIsBusy(true);
    setFeedback(null);
    try {
      const now = new Date().toISOString();
      const { error } = await supabase.from("push_subscriptions")
        .update({ revoked_at: now, updated_at: now })
        .eq("endpoint", browserSubscription.endpoint)
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId);
      if (error) throw error;
      setStoredSubscription({ endpoint: browserSubscription.endpoint, revoked_at: now });

      const unsubscribed = await browserSubscription.unsubscribe();
      if (!unsubscribed) throw new Error("Browser belum mengonfirmasi penghapusan langganan.");
      setBrowserSubscription(null);
      setFeedback({ tone: "success", message: "Notifikasi dinonaktifkan. Pengiriman ke perangkat ini dihentikan." });
      onToast?.("Notifikasi browser dinonaktifkan.");
    } catch (cause) {
      setFeedback({
        tone: "danger",
        message: feedbackMessage(cause, "Notifikasi belum dapat dinonaktifkan sepenuhnya. Coba lagi."),
      });
    } finally {
      setIsBusy(false);
    }
  };

  const browserState = mapPushSubscription({
    permission: permission === "unsupported" ? undefined : permission,
    subscription: browserSubscription,
  });
  const activeOnThisDevice = browserState === "subscribed"
    && storedSubscription?.endpoint === browserSubscription?.endpoint
    && storedSubscription?.revoked_at === null;
  const isReady = Boolean(vapidPublicKey && isSupported && supabase && userId && workspaceId);
  const permissionLabels: Record<NotificationPermissionState, string> = {
    unsupported: "Tidak didukung",
    default: "Belum diminta",
    granted: "Diizinkan",
    denied: "Diblokir",
  };

  let statusLabel = "Belum aktif";
  let statusTone: "info" | "success" | "warning" | "danger" | "neutral" = "neutral";
  if (!vapidPublicKey) {
    statusLabel = "Perlu konfigurasi";
    statusTone = "warning";
  } else if (!hasApis) {
    statusLabel = "Browser tidak didukung";
    statusTone = "danger";
  } else if (!isSecure) {
    statusLabel = "HTTPS diperlukan";
    statusTone = "danger";
  } else if (!userId || !workspaceId) {
    statusLabel = "Menunggu workspace";
    statusTone = "neutral";
  } else if (isLoading) {
    statusLabel = "Memeriksa status";
    statusTone = "neutral";
  } else if (permission === "denied" && !browserSubscription) {
    statusLabel = "Izin diblokir";
    statusTone = "danger";
  } else if (activeOnThisDevice) {
    statusLabel = "Aktif di perangkat ini";
    statusTone = "success";
  } else if (browserSubscription) {
    statusLabel = "Belum tersimpan";
    statusTone = "warning";
  } else if (storedSubscription && !storedSubscription.revoked_at) {
    statusLabel = "Perangkat ini belum aktif";
    statusTone = "warning";
  } else if (storedSubscription?.revoked_at) {
    statusLabel = "Nonaktif";
    statusTone = "neutral";
  }

  return (
    <section className="panel settings-panel" aria-labelledby="push-notification-heading">
      <div className="panel-heading">
        <div><span className="eyebrow">PENGINGAT LATAR BELAKANG</span><h2 id="push-notification-heading">Notifikasi browser</h2></div>
        <BellRing size={19} />
      </div>
      <p className="settings-copy">Terima pengingat masa berlaku dokumen saat GAHub tidak terbuka. Izin browser hanya diminta setelah Anda menekan tombol aktivasi.</p>
      <div className="connection-row"><span>Status perangkat ini</span><StatusBadge tone={statusTone}>{statusLabel}</StatusBadge></div>
      <div className="connection-row"><span>Izin browser</span><strong>{permissionLabels[permission]}</strong></div>

      {!vapidPublicKey && (
        <div className="notice notice-warning" role="status"><ShieldCheck size={17} /><span>Kunci publik VAPID belum diatur. Admin perlu menambahkan <code>VITE_VAPID_PUBLIC_KEY</code> dari pasangan kunci VAPID lalu build ulang. Jangan memasukkan VAPID private key di frontend.</span></div>
      )}
      {vapidPublicKey && !hasApis && (
        <div className="notice notice-warning" role="status"><ShieldCheck size={17} /><span>Browser ini tidak mendukung Notification, Service Worker, atau Push Manager. Gunakan browser yang mendukung Web Push.</span></div>
      )}
      {vapidPublicKey && hasApis && !isSecure && (
        <div className="notice notice-warning" role="status"><ShieldCheck size={17} /><span>Web Push memerlukan HTTPS. Buka GAHub melalui HTTPS atau localhost untuk mengaktifkan notifikasi.</span></div>
      )}
      {vapidPublicKey && permission === "denied" && !browserSubscription && (
        <div className="notice notice-warning" role="status"><ShieldCheck size={17} /><span>Izin notifikasi diblokir di pengaturan browser. Ubah izin untuk situs GAHub jika ingin menerima pengingat.</span></div>
      )}

      <div className="backup-actions">
        {browserSubscription && (
          <button type="button" className="button button-secondary" disabled={isBusy || isLoading || !userId || !workspaceId || !supabase} onClick={() => void disableNotifications()}>
            {isBusy ? "Memproses..." : "Nonaktifkan"}
          </button>
        )}
        <button type="button" className="button button-primary" disabled={!isReady || isLoading || isBusy || permission === "denied" || activeOnThisDevice} onClick={() => void enableNotifications()}>
          <BellRing size={16} /> {isBusy ? "Memproses..." : activeOnThisDevice ? "Notifikasi aktif" : browserSubscription ? "Simpan ke workspace" : "Aktifkan notifikasi"}
        </button>
      </div>

      {feedback && (
        <div className={feedback.tone === "danger" ? "inline-error" : feedback.tone === "warning" ? "notice notice-warning" : "notice"} role={feedback.tone === "danger" ? "alert" : "status"}>
          <ShieldCheck size={17} /><span>{feedback.message}</span>
        </div>
      )}
      <p className="page-footnote">Pengiriman latar belakang memerlukan Edge Function dan penjadwalan Supabase yang dikonfigurasi admin. VAPID private key dan service-role key hanya disimpan sebagai secret server.</p>
    </section>
  );
}
