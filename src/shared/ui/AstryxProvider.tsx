import type { ReactNode } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export function AstryxProvider({ children, mode }: { children: ReactNode; mode: "light" | "dark" }) {
  return <Theme theme={neutralTheme} mode={mode}>{children}</Theme>;
}
