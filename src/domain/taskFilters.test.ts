import { describe, expect, it } from "vitest";
import type { TaskRecord } from "./models";
import { isTaskFilter, TASK_FILTERS, matchesTaskFilter, toggleTaskFilter } from "./taskFilters";

function task(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: "task-1",
    workspaceId: "ws-1",
    title: "Perpanjang STNK",
    details: "",
    category: "Operasional",
    notes: "",
    status: "Belum Mulai",
    priority: "Tinggi",
    dueAt: "2026-12-01",
    linkedEntityType: "document",
    linkedEntityId: "doc-1",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    completedAt: null,
    ...overrides,
  };
}

const today = "2026-11-29";

describe("task card filters", () => {
  it("shows every task under Semua", () => {
    expect(matchesTaskFilter(task(), "Semua", today)).toBe(true);
    expect(matchesTaskFilter(task({ status: "Selesai" }), "Semua", today)).toBe(true);
  });

  it("treats unfinished and in-progress tasks as Belum selesai", () => {
    expect(matchesTaskFilter(task({ status: "Belum Mulai" }), "Belum selesai", today)).toBe(true);
    expect(matchesTaskFilter(task({ status: "Berjalan" }), "Belum selesai", today)).toBe(true);
    expect(matchesTaskFilter(task({ status: "Ditunda" }), "Belum selesai", today)).toBe(true);
    expect(matchesTaskFilter(task({ dueAt: null }), "Belum selesai", today)).toBe(true);
    expect(matchesTaskFilter(task({ status: "Selesai" }), "Belum selesai", today)).toBe(false);
    expect(matchesTaskFilter(task({ status: "Dibatalkan" }), "Belum selesai", today)).toBe(false);
  });

  it("matches Terlambat only to open tasks due before today", () => {
    expect(matchesTaskFilter(task({ dueAt: "2026-11-28" }), "Terlambat", today)).toBe(true);
    expect(matchesTaskFilter(task({ dueAt: today }), "Terlambat", today)).toBe(false);
    expect(matchesTaskFilter(task({ dueAt: null }), "Terlambat", today)).toBe(false);
    expect(matchesTaskFilter(task({ dueAt: "2026-11-28", status: "Selesai" }), "Terlambat", today)).toBe(false);
    expect(matchesTaskFilter(task({ dueAt: "2026-11-28", status: "Dibatalkan" }), "Terlambat", today)).toBe(false);
  });

  it("matches Jatuh tempo hari ini only to open tasks due today", () => {
    expect(matchesTaskFilter(task({ dueAt: today }), "Jatuh tempo hari ini", today)).toBe(true);
    expect(matchesTaskFilter(task({ dueAt: "2026-11-28" }), "Jatuh tempo hari ini", today)).toBe(false);
    expect(matchesTaskFilter(task({ dueAt: today, status: "Selesai" }), "Jatuh tempo hari ini", today)).toBe(false);
    expect(matchesTaskFilter(task({ dueAt: today, status: "Dibatalkan" }), "Jatuh tempo hari ini", today)).toBe(false);
  });

  it("supports the existing exact-status filters", () => {
    expect(matchesTaskFilter(task({ status: "Selesai" }), "Selesai", today)).toBe(true);
    expect(matchesTaskFilter(task({ status: "Berjalan" }), "Selesai", today)).toBe(false);
    expect(matchesTaskFilter(task({ status: "Belum Mulai" }), "Belum Mulai", today)).toBe(true);
    expect(matchesTaskFilter(task({ status: "Berjalan" }), "Berjalan", today)).toBe(true);
    expect(matchesTaskFilter(task({ status: "Ditunda" }), "Ditunda", today)).toBe(true);
  });

  it("toggles a selected non-default card back to Semua", () => {
    expect(toggleTaskFilter("Terlambat", "Terlambat")).toBe("Semua");
    expect(toggleTaskFilter("Selesai", "Belum selesai")).toBe("Belum selesai");
    expect(toggleTaskFilter("Semua", "Semua")).toBe("Semua");
  });

  it("accepts only the supported filter labels", () => {
    expect(isTaskFilter("Jatuh tempo hari ini")).toBe(true);
    expect(isTaskFilter("Belum Mulai")).toBe(true);
    expect(isTaskFilter("Berjalan")).toBe(true);
    expect(isTaskFilter("Ditunda")).toBe(true);
    expect(isTaskFilter(undefined)).toBe(false);
    expect(isTaskFilter("Aktif")).toBe(false);
    expect(TASK_FILTERS).toContain("Dibatalkan");
  });
});
