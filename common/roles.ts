import type { WorkspaceRole } from "@/types/enums";

/** Role order, lowest to highest. Used by the API's access checks and by the UI. */
const ROLE_RANK: Record<WorkspaceRole, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

export const has_role = (role: WorkspaceRole | undefined | null, min_role: WorkspaceRole) =>
  role != null && ROLE_RANK[role] >= ROLE_RANK[min_role];

/** Editors and above may upload, edit hotspots, publish and manage folders. */
export const has_edit_rights = (role: WorkspaceRole | undefined | null) => has_role(role, "editor");

/** Admins and above may manage members and workspace settings. */
export const has_admin_rights = (role: WorkspaceRole | undefined | null) => has_role(role, "admin");

export const ROLE_LABELS: Record<WorkspaceRole, string> = { owner: "Owner", admin: "Admin", editor: "Editor", viewer: "Viewer" };

/**
 * What each role may do: the lowest role for each action. The API enforces the same minimums
 * (server/*\/handler.ts); the studio uses this table to hide or disable what a role cannot use,
 * and Settings > Members shows it to people.
 */
export const PERMISSIONS = {
  "publications.view": "viewer",
  "analytics.view": "viewer",
  "publications.edit": "editor",
  "publications.publish": "editor",
  "media.upload": "editor",
  "feeds.sync": "editor",
  "feeds.manage": "admin",
  "members.manage": "admin",
  "settings.edit": "admin",
  "apiKeys.manage": "admin",
} as const satisfies Record<string, WorkspaceRole>;
export type Permission = keyof typeof PERMISSIONS;

export const can = (role: WorkspaceRole | undefined | null, permission: Permission) => has_role(role, PERMISSIONS[permission]);

export const PERMISSION_LABELS: Record<Permission, string> = {
  "publications.view": "See publications, previews and versions",
  "analytics.view": "See analytics",
  "publications.edit": "Upload PDFs, edit hotspots, pages and contents",
  "publications.publish": "Publish, schedule and unpublish",
  "media.upload": "Upload and manage media",
  "feeds.sync": "Run a product feed sync",
  "feeds.manage": "Connect, change and remove product feeds",
  "members.manage": "Add and remove members, change roles",
  "settings.edit": "Change workspace, viewer and custom-code settings",
  "apiKeys.manage": "Create and revoke API keys",
};
