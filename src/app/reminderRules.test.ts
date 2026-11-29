import { describe, expect, it } from "vitest";
import type { LegalRecord, NotificationRecord } from "../domain/models";
import { getVisibleReminders, parseReminderLink } from "./reminderRules";

const TODAY = "2026-11-27";
const EXPIRY = "2026-12-27";

function legalRecord(overrides: Partial<LegalRecord> = {}): LegalRecord {
  return {
    id: "document-1",
    workspaceId: "workspace-1",
    kind: "STNK",
    name: "STNK kendaraan operasional",
    number: "B 1234 XYZ",
    vehicleNumber: "B 1234 XYZ",
    owner: "General Affairs",
    entity: "GAHub",
    issuedAt: "2025-12-27",
    expiresAt: EXPIRY,
    notes: "",
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    files: [],
    renewals: [],
    ...overrides,
  };
}

function reminderEvent(overrides: Partial<NotificationRecord> = {}): NotificationRecord {
  return {
    id: "notification-1",
    workspaceId: "workspace-1",
    eventType: "document_expiry",
    targetEntityType: "document",
    targetEntityId: "document-1",
    plannedAt: "2026-11-27T00:00:00.000Z",
    executedAt: null,
    status: "planned",
    attemptCount: 0,
    errorMessage: null,
    dedupeKey: "document-expiry:document-1:2026-12-27:H-30",
    ...overrides,
  };
}

describe("parseReminderLink", () => {
  const documentId = "8a31856d-c6dd-4f67-9db5-16cc05d68c9e";
  const reminderKey = "document-expiry:" + documentId + ":2027-06-30:H-7";

  it("reads the document and reminder identifiers from a notification link", () => {
    const search = new URLSearchParams({ reminder: documentId, reminderKey, source: "push" });

    expect(parseReminderLink(search.toString())).toEqual({ documentId, reminderKey });
  });

  it("rejects a link without a reminder key", () => {
    expect(parseReminderLink("?reminder=" + documentId)).toBeNull();
  });

  it.each(["", "bukan-uuid", "../dokumen", documentId + "-extra"])("rejects an invalid document identifier %j", (value) => {
    expect(parseReminderLink("?" + new URLSearchParams({ reminder: value, reminderKey }))).toBeNull();
  });

  it("rejects an oversized reminder key", () => {
    expect(parseReminderLink("?" + new URLSearchParams({ reminder: documentId, reminderKey: "x".repeat(301) }))).toBeNull();
  });
});

describe("getVisibleReminders", () => {
  it.each([
    { expiry: "2026-12-27", days: 30, message: "Berakhir dalam 30 hari" },
    { expiry: "2026-12-12", days: 15, message: "Berakhir dalam 15 hari" },
    { expiry: "2026-12-04", days: 7, message: "Berakhir dalam 7 hari" },
    { expiry: "2026-11-30", days: 3, message: "Berakhir dalam 3 hari" },
    { expiry: "2026-11-28", days: 1, message: "Berakhir dalam 1 hari" },
    { expiry: "2026-11-27", days: 0, message: "Berakhir hari ini" },
  ])("returns the H-$days reminder with its Indonesian message", ({ expiry, days, message }) => {
    const record = legalRecord({ expiresAt: expiry });
    const event = reminderEvent({
      dedupeKey: `document-expiry:document-1:${expiry}:H-${days}`,
    });

    expect(getVisibleReminders({ legalRecords: [record], notifications: [event] }, TODAY)).toEqual([
      {
        key: `document-expiry:document-1:${expiry}:H-${days}`,
        title: "STNK kendaraan operasional",
        message,
      },
    ]);
  });

  it.each(["shown", "dismissed", "cancelled", "failed"] as const)("excludes %s notification events", (status) => {
    expect(getVisibleReminders({
      legalRecords: [legalRecord()],
      notifications: [reminderEvent({ status })],
    }, TODAY)).toEqual([]);
  });

  it("excludes notification events other than document expiry", () => {
    expect(getVisibleReminders({
      legalRecords: [legalRecord()],
      notifications: [reminderEvent({ eventType: "task_due" })],
    }, TODAY)).toEqual([]);
  });

  it("excludes events whose target document no longer exists", () => {
    expect(getVisibleReminders({
      legalRecords: [],
      notifications: [reminderEvent()],
    }, TODAY)).toEqual([]);
  });

  it("excludes archived documents", () => {
    expect(getVisibleReminders({
      legalRecords: [legalRecord({ archivedAt: "2026-11-20T00:00:00.000Z" })],
      notifications: [reminderEvent()],
    }, TODAY)).toEqual([]);
  });

  it("excludes documents without an expiry date", () => {
    expect(getVisibleReminders({
      legalRecords: [legalRecord({ expiresAt: null })],
      notifications: [reminderEvent()],
    }, TODAY)).toEqual([]);
  });

  it("excludes documents with a malformed expiry date", () => {
    expect(getVisibleReminders({
      legalRecords: [legalRecord({ expiresAt: "bukan-tanggal" })],
      notifications: [reminderEvent({ dedupeKey: "document-expiry:document-1:bukan-tanggal:H-30" })],
    }, TODAY)).toEqual([]);
  });

  it("excludes a dedupe key whose expiry differs from the document", () => {
    expect(getVisibleReminders({
      legalRecords: [legalRecord()],
      notifications: [reminderEvent({ dedupeKey: "document-expiry:document-1:2026-12-26:H-30" })],
    }, TODAY)).toEqual([]);
  });

  it.each([
    "document-expiry:document-1:2026-12-27:H-15",
    "document-expiry:document-1:2026-12-27:30",
    "document-expiry:document-1:2026-12-27:H-030",
    "document-expiry:document-1:2026-12-27:H-30-extra",
    "document-expiry:document-1",
  ])("excludes a dedupe key with a mismatched suffix: %s", (dedupeKey) => {
    expect(getVisibleReminders({
      legalRecords: [legalRecord()],
      notifications: [reminderEvent({ dedupeKey })],
    }, TODAY)).toEqual([]);
  });

  it.each([
    { expiry: "2026-12-28", suffix: "H-31" },
    { expiry: "2026-11-29", suffix: "H-2" },
    { expiry: "2026-11-26", suffix: "H--1" },
  ])("excludes the unsupported day difference $suffix", ({ expiry, suffix }) => {
    expect(getVisibleReminders({
      legalRecords: [legalRecord({ expiresAt: expiry })],
      notifications: [reminderEvent({ dedupeKey: `document-expiry:document-1:${expiry}:${suffix}` })],
    }, TODAY)).toEqual([]);
  });

  it("calculates day differences across a year boundary using calendar dates", () => {
    const record = legalRecord({ expiresAt: "2027-01-01" });
    const event = reminderEvent({ dedupeKey: "document-expiry:document-1:2027-01-01:H-30" });

    expect(getVisibleReminders({ legalRecords: [record], notifications: [event] }, "2026-12-02")).toEqual([
      {
        key: "document-expiry:document-1:2027-01-01:H-30",
        title: "STNK kendaraan operasional",
        message: "Berakhir dalam 30 hari",
      },
    ]);
  });

  it("caps the visible reminders at eight without mutating workspace data", () => {
    const legalRecords = Array.from({ length: 9 }, (_, index) => legalRecord({
      id: `document-${index + 1}`,
      name: `Dokumen ${index + 1}`,
    }));
    const notifications = legalRecords.map((record, index) => reminderEvent({
      id: `notification-${index + 1}`,
      targetEntityId: record.id,
      dedupeKey: `document-expiry:${record.id}:2026-12-27:H-30`,
    }));
    const workspace = { legalRecords, notifications };
    const snapshot = structuredClone(workspace);

    const result = getVisibleReminders(workspace, TODAY);

    expect(result).toHaveLength(8);
    expect(result.map((item) => item.title)).toEqual([
      "Dokumen 1", "Dokumen 2", "Dokumen 3", "Dokumen 4",
      "Dokumen 5", "Dokumen 6", "Dokumen 7", "Dokumen 8",
    ]);
    expect(workspace).toEqual(snapshot);
  });
});
