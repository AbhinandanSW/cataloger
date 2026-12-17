import Link from "next/link";
import { SectionCard } from "@/components/section_card";
import { ROLE_LABELS } from "@/common/roles";
import type { MeResponse } from "@/types/api";

/** Every workspace the user belongs to, with their role. */
export function WorkspacesCard({ workspaces }: { workspaces: MeResponse["workspaces"] }) {
  return (
    <SectionCard title="Workspaces">
      <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
        {workspaces.map((workspace) => (
          <li key={workspace.id} className="flex items-center gap-2.5 py-2 text-base">
            <span aria-hidden="true" className="grid size-7 place-items-center rounded-[7px] bg-accent text-sm font-bold text-accent-ink">
              {workspace.name.slice(0, 1).toUpperCase()}
            </span>
            <Link href={`/w/${workspace.slug}`} className="font-semibold text-ink no-underline hover:text-accent">
              {workspace.name}
            </Link>
            <small className="ml-auto text-muted">{ROLE_LABELS[workspace.role]}</small>
          </li>
        ))}
      </ul>
      <Link href="/onboarding" className="text-sm font-semibold no-underline">
        + Create a workspace
      </Link>
    </SectionCard>
  );
}
