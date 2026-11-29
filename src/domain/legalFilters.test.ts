import { describe, expect, it } from "vitest";
import type { LegalRecord } from "./models";
import { isLegalFilter, LEGAL_FILTERS, matchesLegalFilter, toggleLegalFilter } from "./legalFilters";

function record(overrides: Partial<LegalRecord> = {}): LegalRecord {
  return {
    id: "doc-1",
    workspaceId: "ws-1",
    kind: "STNK",
    name: "STNK kendaraan",
    number: "B 1234 XYZ",
    vehicleNumber: "B 1234 XYZ",
    owner: "Operator",
    entity: "PT Contoh",
    issuedAt: "2025-01-01",
    expiresAt: "2027-01-01",
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    files: [],
    renewals: [],
    ...overrides,
  };
}

const today = "2026-11-29";

describe("legal card filters", () => {
  it("keeps every non-archived document in Aktif, including expired records", () => {
    expect(matchesLegalFilter(record({ expiresAt: "2026-11-28" }), "Aktif", today)).toBe(true);
    expect(matchesLegalFilter(record({ archivedAt: "2026-11-20T00:00:00.000Z" }), "Aktif", today)).toBe(false);
  });

  it("matches Perlu perhatian only to expired or critical active documents", () => {
    expect(matchesLegalFilter(record({ expiresAt: "2026-11-28" }), "Perlu perhatian", today)).toBe(true);
    expect(matchesLegalFilter(record({ expiresAt: "2026-12-03" }), "Perlu perhatian", today)).toBe(true);
    expect(matchesLegalFilter(record({ expiresAt: "2026-12-10" }), "Perlu perhatian", today)).toBe(false);
    expect(matchesLegalFilter(record({ expiresAt: "2026-11-28", archivedAt: "2026-11-20T00:00:00.000Z" }), "Perlu perhatian", today)).toBe(false);
  });

  it.each([
    ["Kritis", "2026-12-03", true],
    ["Kritis", "2026-12-10", false],
    ["Segera", "2026-12-10", true],
    ["Segera", "2027-01-01", false],
    ["Aman", "2027-01-01", true],
    ["Expired", "2026-11-28", true],
    ["Belum ditentukan", null, true],
  ] as const)("matches %s to an active document ending %s", (filter, expiresAt, expected) => {
    expect(matchesLegalFilter(record({ expiresAt }), filter, today)).toBe(expected);
  });

  it("shows only archived records under Arsip", () => {
    const archived = record({ archivedAt: "2026-11-20T00:00:00.000Z" });
    expect(matchesLegalFilter(archived, "Arsip", today)).toBe(true);
    expect(matchesLegalFilter(record(), "Arsip", today)).toBe(false);
  });

  it("toggles a selected non-default card back to Aktif", () => {
    expect(toggleLegalFilter("Expired", "Expired")).toBe("Aktif");
    expect(toggleLegalFilter("Kritis", "Segera")).toBe("Segera");
    expect(toggleLegalFilter("Aktif", "Aktif")).toBe("Aktif");
  });

  it("accepts only the supported filter labels", () => {
    expect(isLegalFilter("Perlu perhatian")).toBe(true);
    expect(isLegalFilter(undefined)).toBe(false);
    expect(isLegalFilter("Semua")).toBe(false);
    expect(LEGAL_FILTERS).toContain("Belum ditentukan");
  });
});
