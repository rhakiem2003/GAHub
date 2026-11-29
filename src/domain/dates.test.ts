import { describe, expect, it } from "vitest";
import {
  daysFromToday,
  deadlineLabel,
  legalStatus,
  reminderDates,
  todayJakartaISO,
} from "./dates";

describe("GAHub business date rules", () => {
  it("returns an ISO date for Asia/Jakarta", () => {
    expect(todayJakartaISO(new Date("2026-11-27T17:30:00.000Z"))).toBe("2026-11-28");
  });

  it("calculates days without UTC day-shift", () => {
    expect(daysFromToday("2026-11-27", "2026-11-27")).toBe(0);
    expect(daysFromToday("2026-11-28", "2026-11-27")).toBe(1);
    expect(daysFromToday("2026-11-26", "2026-11-27")).toBe(-1);
    expect(daysFromToday(null, "2026-11-27")).toBeNull();
  });

  it("classifies legal document expiry dates", () => {
    expect(legalStatus("2026-11-26", "2026-11-27")).toBe("expired");
    expect(legalStatus("2026-11-27", "2026-11-27")).toBe("critical");
    expect(legalStatus("2026-12-04", "2026-11-27")).toBe("critical");
    expect(legalStatus("2026-12-05", "2026-11-27")).toBe("soon");
    expect(legalStatus("2026-12-27", "2026-11-27")).toBe("soon");
    expect(legalStatus("2026-12-28", "2026-11-27")).toBe("safe");
    expect(legalStatus(null, "2026-11-27")).toBe("undetermined");
  });

  it("creates the agreed H-30, H-15, H-7, H-3, H-1 and H-0 reminder dates", () => {
    expect(reminderDates("2026-12-31")).toEqual([
      "2026-12-01",
      "2026-12-16",
      "2026-12-24",
      "2026-12-28",
      "2026-12-30",
      "2026-12-31",
    ]);
  });

  it("uses Indonesian deadline labels", () => {
    expect(deadlineLabel("2026-11-27", "2026-11-27")).toBe("Hari ini");
    expect(deadlineLabel("2026-11-28", "2026-11-27")).toBe("Besok");
    expect(deadlineLabel(null, "2026-11-27")).toBe("Masa berlaku tidak ditentukan");
  });
});
