const BUSINESS_TIME_ZONE = "Asia/Jakarta";

export function todayJakartaISO(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "0";
  return [part("year"), part("month"), part("day")].join("-");
}

export function daysFromToday(dateISO: string | null | undefined, todayISO = todayJakartaISO()): number | null {
  if (!dateISO) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return null;
  const [year, month, day] = dateISO.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  const [todayYear, todayMonth, todayDay] = todayISO.split("-").map(Number);
  const today = Date.UTC(todayYear, todayMonth - 1, todayDay);
  return Math.round((target - today) / 86_400_000);
}

export function legalStatus(dateISO: string | null | undefined, todayISO = todayJakartaISO()): "expired" | "critical" | "soon" | "safe" | "undetermined" {
  const days = daysFromToday(dateISO, todayISO);
  if (days === null) return "undetermined";
  if (days < 0) return "expired";
  if (days <= 7) return "critical";
  if (days <= 30) return "soon";
  return "safe";
}

export function deadlineLabel(dateISO: string | null | undefined, todayISO = todayJakartaISO()): string {
  const days = daysFromToday(dateISO, todayISO);
  if (days === null) return "Masa berlaku tidak ditentukan";
  if (days < 0) return "Lewat " + Math.abs(days) + " hari";
  if (days === 0) return "Hari ini";
  if (days === 1) return "Besok";
  return days + " hari lagi";
}

export function formatDate(dateISO?: string | null): string {
  if (!dateISO) return "Tidak ditentukan";
  const [year, month, day] = dateISO.split("-").map(Number);
  if (!year || !month || !day) return "Tanggal tidak valid";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: BUSINESS_TIME_ZONE,
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: BUSINESS_TIME_ZONE,
  }).format(new Date(iso));
}

export function formatJakartaDate(now: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "long",
    timeZone: BUSINESS_TIME_ZONE,
  }).format(now);
}

export function getJakartaGreeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", hourCycle: "h23", timeZone: BUSINESS_TIME_ZONE,
  }).format(now));
  if (hour < 11) return "Selamat pagi";
  if (hour < 15) return "Selamat siang";
  if (hour < 18) return "Selamat sore";
  return "Selamat malam";
}

export function reminderDates(expiryISO: string): string[] {
  const [year, month, day] = expiryISO.split("-").map(Number);
  const expiry = Date.UTC(year, month - 1, day);
  return [30, 15, 7, 3, 1, 0].map((offset) => {
    const date = new Date(expiry - offset * 86_400_000);
    return [date.getUTCFullYear(), String(date.getUTCMonth() + 1).padStart(2, "0"), String(date.getUTCDate()).padStart(2, "0")].join("-");
  });
}
