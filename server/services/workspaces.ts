import { db, schema } from "@/server/db/client";
import {
    type WorkspaceResponse,
} from "@/types/api";
import type { WorkspaceRole } from "@/types/enums";
import type { Workspace } from "@/types/models";
import { eq, like, or } from "drizzle-orm";

/** Slugs that would clash with app routes or look official. */
export const RESERVED_SLUGS = new Set(["api", "app", "admin", "login", "signup", "settings", "new", "v", "w", "www"]);

/** Existing (or reserved) slugs equal to `root` or starting with `root-`. */
export const taken_slugs = async (root: string) => [
  ...[...RESERVED_SLUGS].filter((r) => r === root || r.startsWith(`${root}-`)),
  ...(
    await db
      .select({ slug: schema.workspaces.slug })
      .from(schema.workspaces)
      .where(or(eq(schema.workspaces.slug, root), like(schema.workspaces.slug, `${root}-%`)))
  ).map((r) => r.slug),
];

export const to_response = (workspace: Workspace, role: WorkspaceRole): WorkspaceResponse => ({
  workspace: {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    settings: workspace.settings,
    createdAt: workspace.createdAt.toISOString(),
  },
  role,
});
