import { daysFromToday } from "./dates";
import type { TaskRecord } from "./models";

export const TASK_FILTERS = [
  "Semua",
  "Belum selesai",
  "Terlambat",
  "Jatuh tempo hari ini",
  "Belum Mulai",
  "Berjalan",
  "Ditunda",
  "Selesai",
  "Dibatalkan",
] as const;

export type TaskFilter = (typeof TASK_FILTERS)[number];

export function isTaskFilter(value: string | undefined): value is TaskFilter {
  return TASK_FILTERS.some((filter) => filter === value);
}

function isOpen(task: TaskRecord): boolean {
  return task.status !== "Selesai" && task.status !== "Dibatalkan";
}

export function matchesTaskFilter(task: TaskRecord, filter: TaskFilter, todayISO?: string): boolean {
  if (filter === "Semua") return true;
  if (filter === "Belum selesai") return isOpen(task);
  if (filter === "Terlambat") {
    const days = daysFromToday(task.dueAt, todayISO);
    return isOpen(task) && days !== null && days < 0;
  }
  if (filter === "Jatuh tempo hari ini") {
    const days = daysFromToday(task.dueAt, todayISO);
    return isOpen(task) && days === 0;
  }
  return task.status === filter;
}

export function toggleTaskFilter(current: TaskFilter, next: TaskFilter): TaskFilter {
  return current === next && next !== "Semua" ? "Semua" : next;
}
