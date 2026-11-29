export type NotificationPermissionState = NotificationPermission | "unsupported";
export type PushSubscriptionState = "unsupported" | "not-subscribed" | "subscribed";

export interface ReminderPushPayloadInput {
  documentId: string;
  title: string;
  message: string;
  reminderKey: string;
  url: string;
}

export interface ReminderPushPayload extends ReminderPushPayloadInput {
  type: "document_expiry";
}

export interface PushSubscriptionLike {
  readonly endpoint: string;
}

export interface PushSubscriptionInput {
  permission: NotificationPermission | undefined;
  subscription: PushSubscriptionLike | null;
}

export function applicationServerKey(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.trim().replace(/=+$/, "");
  const invalidKey = () => new Error("VAPID public key must be a valid base64url-encoded uncompressed P-256 key.");

  if (!normalized || !/^[A-Za-z0-9_-]+$/.test(normalized) || normalized.length % 4 === 1) {
    throw invalidKey();
  }

  try {
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const canonical = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    if (canonical !== normalized || binary.length !== 65 || binary.charCodeAt(0) !== 4) {
      throw invalidKey();
    }
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    throw invalidKey();
  }
}

export function createReminderPushPayload(input: ReminderPushPayloadInput): ReminderPushPayload {
  return {
    type: "document_expiry",
    documentId: input.documentId,
    title: input.title,
    message: input.message,
    reminderKey: input.reminderKey,
    url: input.url,
  };
}

export function mapNotificationPermission(permission: NotificationPermission | undefined): NotificationPermissionState {
  return permission ?? "unsupported";
}

export function mapPushSubscription({ permission, subscription }: PushSubscriptionInput): PushSubscriptionState {
  if (permission === undefined) return "unsupported";
  if (permission !== "granted" || !subscription?.endpoint) return "not-subscribed";
  return "subscribed";
}
