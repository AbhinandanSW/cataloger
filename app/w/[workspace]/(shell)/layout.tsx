import type { ReactNode } from "react";
import { WorkspaceShell } from "@/screens/workspace_shell";

export default function Layout({ children }: { children: ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
