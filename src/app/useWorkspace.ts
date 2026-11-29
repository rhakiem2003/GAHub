import { useContext } from "react";
import { WorkspaceContext } from "./WorkspaceContext";

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace harus digunakan di dalam WorkspaceProvider.");
  return value;
}
