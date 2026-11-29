import { legalStatus } from "./dates";
import type { LegalRecord } from "./models";

export const LEGAL_FILTERS = [
  "Aktif",
  "Perlu perhatian",
  "Kritis",
  "Segera",
  "Aman",
  "Expired",
  "Belum ditentukan",
  "Arsip",
] as const;

export type LegalStatusFilter = (typeof LEGAL_FILTERS)[number];

export function isLegalFilter(value: string | undefined): value is LegalStatusFilter {
  return LEGAL_FILTERS.some((filter) => filter === value);
}

export function matchesLegalFilter(
  record: LegalRecord,
  filter: LegalStatusFilter,
  todayISO?: string,
): boolean {
  if (filter === "Aktif") return !record.archivedAt;
  if (filter === "Arsip") return !!record.archivedAt;
  if (record.archivedAt) return false;

  const status = legalStatus(record.expiresAt, todayISO);
  if (filter === "Perlu perhatian") return status === "expired" || status === "critical";
  if (filter === "Kritis") return status === "critical";
  if (filter === "Segera") return status === "soon";
  if (filter === "Aman") return status === "safe";
  if (filter === "Expired") return status === "expired";
  return status === "undetermined";
}

export function toggleLegalFilter(current: LegalStatusFilter, next: LegalStatusFilter): LegalStatusFilter {
  return current === next && next !== "Aktif" ? "Aktif" : next;
}
