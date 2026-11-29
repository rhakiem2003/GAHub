import type { LegalRecord, NotificationRecord } from "../domain/models";
import { daysFromToday } from "../domain/dates";

const REMINDER_DAYS = new Set([30, 15, 7, 3, 1, 0]);

export interface ReminderWorkspace {
  legalRecords: Pick<LegalRecord, "id" | "name" | "expiresAt" | "archivedAt">[];
  notifications: Pick<NotificationRecord, "status" | "eventType" | "targetEntityId" | "dedupeKey">[];
}

export interface VisibleReminder {
  key: string;
  title: string;
  message: string;
}

export interface ReminderLinkTarget {
  documentId: string;
  reminderKey: string;
}

export function parseReminderLink(search: string): ReminderLinkTarget | null {
  const params = new URLSearchParams(search);
  const documentId = params.get("reminder")?.trim() || "";
  const reminderKey = params.get("reminderKey")?.trim() || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId)) return null;
  if (!reminderKey || reminderKey.length > 300) return null;
  return { documentId, reminderKey };
}

export function getVisibleReminders(workspace: ReminderWorkspace, todayISO: string): VisibleReminder[] {
  const documentsById = new Map(workspace.legalRecords.map((document) => [document.id, document]));
  const reminders: VisibleReminder[] = [];

  for (const event of workspace.notifications) {
    if (event.status !== "planned" || event.eventType !== "document_expiry") continue;
    const document = documentsById.get(event.targetEntityId);
    if (!document || document.archivedAt || !document.expiresAt) continue;

    const days = daysFromToday(document.expiresAt, todayISO);
    if (days === null || !REMINDER_DAYS.has(days)) continue;

    const keyParts = event.dedupeKey.split(":");
    const expiryInKey = keyParts[keyParts.length - 2];
    const suffix = keyParts[keyParts.length - 1];
    if (expiryInKey !== document.expiresAt || suffix !== "H-" + days) continue;

    reminders.push({
      key: event.dedupeKey,
      title: document.name,
      message: days === 0 ? "Berakhir hari ini" : "Berakhir dalam " + days + " hari",
    });
    if (reminders.length === 8) break;
  }

  return reminders;
}
