"use client";

import { useRouter } from "next/navigation";
import type { MeResponse } from "@/types/api";
import { Select } from "@/ui";
import { WorkspaceAvatar } from "./workspace_avatar";

type WorkspaceSwitcherProps = { current: string; name: string; role: string; workspaces: MeResponse["workspaces"] };

/** The current workspace at the top of the sidebar; opens a list of the others. */
export function WorkspaceSwitcher({ current, name, role, workspaces }: WorkspaceSwitcherProps) {
  const router = useRouter();

  return (
    <Select
      ariaLabel="Workspace"
      value={current}
      options={workspaces.map((workspace) => ({ value: workspace.slug, label: workspace.name, icon: <WorkspaceAvatar name={workspace.name} size={28} />, description: workspace.role }))}
      onChange={(slug) => router.push(`/w/${slug}`)}
      footer={{ label: "+ New workspace", onSelect: () => router.push("/onboarding") }}
      triggerClassName="h-[52px] border-line bg-surface-2 pl-2 pr-2.5"
      renderTrigger={() => (
        <span className="flex min-w-0 items-center gap-2.5">
          <WorkspaceAvatar name={name} />
          <span className="flex min-w-0 flex-col leading-tight">
            <b className="truncate font-semibold">{name}</b>
            <small className="text-2xs capitalize text-muted">{role}</small>
          </span>
        </span>
      )}
    />
  );
}
