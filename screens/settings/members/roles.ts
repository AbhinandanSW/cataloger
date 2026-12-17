import type { SelectOption } from "@/ui";
import type { WorkspaceRole } from "@/types/enums";

/** Every role but owner can be given to a member. */
export type AssignableRole = Exclude<WorkspaceRole, "owner">;

export const ROLE_OPTIONS: SelectOption<AssignableRole>[] = [
  { value: "admin", label: "Admin", description: "Everything, including members and settings" },
  { value: "editor", label: "Editor", description: "Upload, edit hotspots and publish" },
  { value: "viewer", label: "Viewer", description: "Read-only access" },
];
