import { SectionCard } from "@/components/section_card";
import { PERMISSION_LABELS, PERMISSIONS, ROLE_LABELS, has_role, type Permission } from "@/common/roles";
import type { WorkspaceRole } from "@/types/enums";

const ALL_ROLES: WorkspaceRole[] = ["viewer", "editor", "admin", "owner"];

const ROWS: { label: string; allowed: (role: WorkspaceRole) => boolean }[] = [
  ...(Object.keys(PERMISSIONS) as Permission[]).map((permission) => ({ label: PERMISSION_LABELS[permission], allowed: (role: WorkspaceRole) => has_role(role, PERMISSIONS[permission]) })),
  { label: "Delete the workspace, transfer ownership", allowed: (role: WorkspaceRole) => role === "owner" },
];

/** What each role may do: the same table the API enforces. */
export function RolesCard() {
  return (
    <SectionCard title="What each role can do">
      <div className="overflow-x-auto [scrollbar-width:thin]">
        <table className="w-full border-collapse text-sm [&_td]:border-b [&_td]:border-line [&_td]:px-2.5 [&_td]:py-2 [&_td]:text-center [&_th]:border-b [&_th]:border-line [&_th]:px-2.5 [&_th]:py-2">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Permission</span>
              </th>
              {ALL_ROLES.map((role) => (
                <th key={role} scope="col" className="font-semibold">
                  {ROLE_LABELS[role]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="text-left font-medium text-ink">
                  {row.label}
                </th>
                {ALL_ROLES.map((role) => (
                  <td key={role}>{row.allowed(role) ? <span className="font-bold text-accent">✓</span> : <span className="text-faint">–</span>}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted">API keys act as Viewer (read) or Editor (write) inside this workspace only.</p>
    </SectionCard>
  );
}
