import type { WorkspaceRole } from "@/types/enums";

/** Role order, lowest to highest. Used by the API's access checks and by the UI. */
const ROLE_RANK: Record<WorkspaceRole, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

export const hasRole = (role: WorkspaceRole | undefined | null, minRole: WorkspaceRole) =>
  role != null && ROLE_RANK[role] >= ROLE_RANK[minRole];

/** Editors and above may upload, edit hotspots, publish and manage folders. */
export const hasEditRights = (role: WorkspaceRole | undefined | null) => hasRole(role, "editor");

/** Admins and above may manage members and workspace settings. */
export const hasAdminRights = (role: WorkspaceRole | undefined | null) => hasRole(role, "admin");

export const ROLE_LABELS: Record<WorkspaceRole, string> = { owner: "Owner", admin: "Admin", editor: "Editor", viewer: "Viewer" };
