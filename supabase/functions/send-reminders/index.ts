import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import webPushModule from "web-push";

interface WebPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface WebPushClient {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(subscription: WebPushSubscription, payload: string, options?: { TTL?: number }): Promise<unknown>;
}

interface ClaimedNotification {
  id: string;
  workspace_id: string;
  target_entity_id: string;
  dedupe_key: string;
  attempt_count: number;
}

interface TargetDocument {
  id: string;
  workspace_id: string;
  name: string;
  expires_at: string | null;
  archived_at: string | null;
}

interface ActiveMember {
  workspace_id: string;
  user_id: string;
}

interface StoredSubscription {
  id: string;
  workspace_id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface DeliveryCounts {
  enqueued: number;
  enqueue_cancelled: number;
  claimed: number;
  sent: number;
  shown: number;
  failed: number;
  cancelled: number;
  revoked: number;
}

const webPush = webPushModule as unknown as WebPushClient;
const REMINDER_OFFSETS = new Set([30, 15, 7, 3, 1, 0]);
const PAGE_SIZE = 1000;
const REQUIRED_ENV = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
] as const;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function isAuthorized(request: Request, serviceRoleKey: string) {
  const authorization = request.headers.get("authorization")?.trim();
  const apiKey = request.headers.get("apikey")?.trim();
  return authorization === "Bearer " + serviceRoleKey || apiKey === serviceRoleKey;
}

function todayJakartaISO(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "0";
  return part("year") + "-" + part("month") + "-" + part("day");
}

function daysBetween(expiry: string, today: string) {
  const expiryTime = Date.parse(expiry + "T00:00:00Z");
  const todayTime = Date.parse(today + "T00:00:00Z");
  if (!Number.isFinite(expiryTime) || !Number.isFinite(todayTime)) return null;
  return Math.round((expiryTime - todayTime) / 86_400_000);
}

function reminderUrl(documentId: string, reminderKey: string) {
  const query = new URLSearchParams({ reminder: documentId, reminderKey });
  return "/?" + query.toString();
}

function isCurrentReminder(document: TargetDocument, event: ClaimedNotification, today: string) {
  if (document.archived_at || !document.expires_at || document.id !== event.target_entity_id) return false;
  const days = daysBetween(document.expires_at, today);
  if (days === null || !REMINDER_OFFSETS.has(days)) return false;
  return event.dedupe_key === "document-expiry:" + document.id + ":" + document.expires_at + ":H-" + days;
}

async function markEvent(client: SupabaseClient, eventId: string, status: "shown" | "failed" | "cancelled", errorMessage: string | null) {
  const { error } = await client.from("notification_events")
    .update({ status, executed_at: new Date().toISOString(), error_message: errorMessage })
    .eq("id", eventId)
    .eq("status", "delivering");
  if (error) throw error;
}

function pushErrorStatus(cause: unknown) {
  if (!cause || typeof cause !== "object" || !("statusCode" in cause)) return null;
  const statusCode = (cause as { statusCode?: unknown }).statusCode;
  return typeof statusCode === "number" ? statusCode : null;
}

async function deliverEvent(
  client: SupabaseClient,
  event: ClaimedNotification,
  document: TargetDocument | undefined,
  subscriptions: StoredSubscription[],
  today: string,
): Promise<Pick<DeliveryCounts, "sent" | "shown" | "failed" | "cancelled" | "revoked">> {
  const emptyCounts = { sent: 0, shown: 0, failed: 0, cancelled: 0, revoked: 0 };
  if (!document || !isCurrentReminder(document, event, today)) {
    await markEvent(client, event.id, "cancelled", null);
    return { ...emptyCounts, cancelled: 1 };
  }
  if (!subscriptions.length) {
    await markEvent(client, event.id, "failed", "No active push subscriptions.");
    return { ...emptyCounts, failed: 1 };
  }

  const days = daysBetween(document.expires_at as string, today) as number;
  const payload = {
    type: "document_expiry",
    documentId: document.id,
    title: document.name,
    message: days === 0 ? "Berakhir hari ini" : "Berakhir dalam " + days + " hari",
    reminderKey: event.dedupe_key,
    url: reminderUrl(document.id, event.dedupe_key),
  };
  const serializedPayload = JSON.stringify(payload);
  const revokedIds: string[] = [];
  const outcomes = await Promise.allSettled(subscriptions.map(async (subscription) => {
    try {
      await webPush.sendNotification({
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
      }, serializedPayload, { TTL: 3600 });
      return "sent" as const;
    } catch (cause) {
      const statusCode = pushErrorStatus(cause);
      if (statusCode === 404 || statusCode === 410) {
        revokedIds.push(subscription.id);
        return "revoked" as const;
      }
      return "failed" as const;
    }
  }));

  if (revokedIds.length) {
    const now = new Date().toISOString();
    const { error } = await client.from("push_subscriptions")
      .update({ revoked_at: now, updated_at: now })
      .in("id", revokedIds)
      .is("revoked_at", null);
    if (error) throw error;
  }

  const sent = outcomes.filter((outcome) => outcome.status === "fulfilled" && outcome.value === "sent").length;
  if (sent > 0) {
    await markEvent(client, event.id, "shown", null);
    return { sent, shown: 1, failed: 0, cancelled: 0, revoked: revokedIds.length };
  }

  await markEvent(
    client,
    event.id,
    "failed",
    revokedIds.length === subscriptions.length
      ? "Push subscription is no longer valid."
      : "Push delivery failed for all active subscriptions.",
  );
  return { sent: 0, shown: 0, failed: 1, cancelled: 0, revoked: revokedIds.length };
}

Deno.serve(async (request) => {
  const env = {
    supabaseUrl: Deno.env.get("SUPABASE_URL")?.trim(),
    serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim(),
    vapidPublicKey: Deno.env.get("VAPID_PUBLIC_KEY")?.trim(),
    vapidPrivateKey: Deno.env.get("VAPID_PRIVATE_KEY")?.trim(),
    vapidSubject: Deno.env.get("VAPID_SUBJECT")?.trim(),
  };
  const missing = REQUIRED_ENV.filter((name) => {
    if (name === "SUPABASE_URL") return !env.supabaseUrl;
    if (name === "SUPABASE_SERVICE_ROLE_KEY") return !env.serviceRoleKey;
    if (name === "VAPID_PUBLIC_KEY") return !env.vapidPublicKey;
    if (name === "VAPID_PRIVATE_KEY") return !env.vapidPrivateKey;
    return !env.vapidSubject;
  });
  if (missing.length) {
    return jsonResponse({ error: "Missing required environment variables.", missing }, 500);
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }
  if (!isAuthorized(request, env.serviceRoleKey as string)) {
    return jsonResponse({ error: "Unauthorized." }, 401);
  }

  const counts: DeliveryCounts = {
    enqueued: 0,
    enqueue_cancelled: 0,
    claimed: 0,
    sent: 0,
    shown: 0,
    failed: 0,
    cancelled: 0,
    revoked: 0,
  };

  try {
    webPush.setVapidDetails(env.vapidSubject as string, env.vapidPublicKey as string, env.vapidPrivateKey as string);
  } catch {
    return jsonResponse({ error: "VAPID configuration is invalid." }, 500);
  }

  const client = createClient(env.supabaseUrl as string, env.serviceRoleKey as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const today = todayJakartaISO();

  try {
    const enqueueResult = await client.rpc("enqueue_due_document_reminders", { p_date: today });
    if (enqueueResult.error) throw enqueueResult.error;
    const enqueueCounts = (enqueueResult.data || {}) as { enqueued?: number; cancelled?: number };
    counts.enqueued = Number(enqueueCounts.enqueued) || 0;
    counts.enqueue_cancelled = Number(enqueueCounts.cancelled) || 0;

    const claimResult = await client.rpc("claim_due_document_notifications", {
      p_limit: 100,
      p_stale_after: "10 minutes",
    });
    if (claimResult.error) throw claimResult.error;
    const claimed = (claimResult.data || []) as unknown as ClaimedNotification[];
    counts.claimed = claimed.length;
    if (!claimed.length) return jsonResponse({ ok: true, date: today, counts });

    const workspaceIds = [...new Set(claimed.map((event) => event.workspace_id))];
    const documentIds = [...new Set(claimed.map((event) => event.target_entity_id))];
    const [documentResult, memberResult] = await Promise.all([
      client.from("document_records")
        .select("id,workspace_id,name,expires_at,archived_at")
        .in("id", documentIds)
        .in("workspace_id", workspaceIds),
      client.from("workspace_members")
        .select("workspace_id,user_id")
        .in("workspace_id", workspaceIds)
        .eq("status", "active"),
    ]);
    if (documentResult.error) throw documentResult.error;
    if (memberResult.error) throw memberResult.error;

    const documentsById = new Map<string, TargetDocument>(
      ((documentResult.data || []) as unknown as TargetDocument[])
        .map((document) => [document.workspace_id + ":" + document.id, document] as const),
    );
    const members: ActiveMember[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const memberPage = await client.from("workspace_members")
        .select("workspace_id,user_id")
        .in("workspace_id", workspaceIds)
        .eq("status", "active")
        .order("workspace_id", { ascending: true })
        .order("user_id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (memberPage.error) throw memberPage.error;
      const rows = (memberPage.data || []) as unknown as ActiveMember[];
      members.push(...rows);
      if (rows.length < PAGE_SIZE) break;
    }

    const activeMembers = new Map<string, Set<string>>();
    for (const member of members) {
      const users = activeMembers.get(member.workspace_id) || new Set<string>();
      users.add(member.user_id);
      activeMembers.set(member.workspace_id, users);
    }

    const subscriptions: StoredSubscription[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const subscriptionPage = await client.from("push_subscriptions")
        .select("id,workspace_id,user_id,endpoint,p256dh,auth")
        .in("workspace_id", workspaceIds)
        .is("revoked_at", null)
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (subscriptionPage.error) throw subscriptionPage.error;
      const rows = (subscriptionPage.data || []) as unknown as StoredSubscription[];
      subscriptions.push(...rows.filter((subscription) => activeMembers.get(subscription.workspace_id)?.has(subscription.user_id)));
      if (rows.length < PAGE_SIZE) break;
    }

    const subscriptionsByWorkspace = new Map<string, StoredSubscription[]>();
    for (const subscription of subscriptions) {
      const workspaceSubscriptions = subscriptionsByWorkspace.get(subscription.workspace_id) || [];
      workspaceSubscriptions.push(subscription);
      subscriptionsByWorkspace.set(subscription.workspace_id, workspaceSubscriptions);
    }

    for (let index = 0; index < claimed.length; index += 5) {
      const batch = claimed.slice(index, index + 5);
      const results = await Promise.all(batch.map((event) => deliverEvent(
        client,
        event,
        documentsById.get(event.workspace_id + ":" + event.target_entity_id),
        subscriptionsByWorkspace.get(event.workspace_id) || [],
        today,
      )));
      for (const result of results) {
        counts.sent += result.sent;
        counts.shown += result.shown;
        counts.failed += result.failed;
        counts.cancelled += result.cancelled;
        counts.revoked += result.revoked;
      }
    }

    return jsonResponse({ ok: true, date: today, counts });
  } catch {
    return jsonResponse({ error: "Reminder delivery run failed.", counts }, 500);
  }
});
