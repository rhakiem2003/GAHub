import type { ReactNode } from "react";

export function StatusBadge({ tone, children }: { tone: "success" | "warning" | "danger" | "neutral" | "info"; children: ReactNode }) {
  return <span className={"status-badge status-" + tone}>{children}</span>;
}
