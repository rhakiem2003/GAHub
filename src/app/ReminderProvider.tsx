import { useCallback, useEffect } from "react";
import type { ReactNode } from "react";
import { todayJakartaISO } from "../domain/dates";
import { useWorkspace } from "./useWorkspace";

export function ReminderProvider({ children }: { children: ReactNode }) {
  const { data, createReminderEvents } = useWorkspace();
  const hasWorkspace = Boolean(data);
  const reconcile = useCallback(async (currentDay = todayJakartaISO()) => {
    if (!hasWorkspace) return;
    try {
      await createReminderEvents(currentDay);
    } catch (error) {
      console.error("GAHub reminder reconciliation failed:", error);
    }
  }, [hasWorkspace, createReminderEvents]);

  useEffect(() => {
    void reconcile();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        const currentDay = todayJakartaISO();
        void reconcile(currentDay);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    const interval = window.setInterval(() => {
      const currentDay = todayJakartaISO();
      void reconcile(currentDay);
    }, 60 * 60 * 1000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(interval);
    };
  }, [reconcile]);

  return <>{children}</>;
}
