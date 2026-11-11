import { eq, like, or } from "drizzle-orm";
import { db, schema } from "@/db/client";
import {
  createWorkspaceBody,
  updateWorkspaceBody,
  type WorkspaceResponse,
} from "@/types/api";
import type { Workspace } from "@/types/models";
import type { WorkspaceRole } from "@/types/enums";
import { uniqueSlug } from "@/utils/slug";
import { listUserWorkspaces, requireWorkspaceRole } from "../_lib/auth";
import { conflict, created, json, parseBody } from "../_lib/http";
import { defaultPlan, requireFeature } from "../_lib/plan";
import type { AuthedContext } from "../_lib/router";

/** Slugs that would clash with app routes or look official. */
const RESERVED_SLUGS = new Set(["api", "app", "admin", "login", "signup", "settings", "new", "v", "w", "www"]);

/** Existing (or reserved) slugs equal to `root` or starting with `root-`. */
const takenSlugs = async (root: string) => [
  ...[...RESERVED_SLUGS].filter((r) => r === root || r.startsWith(`${root}-`)),
  ...(
    await db
      .select({ slug: schema.workspaces.slug })
      .from(schema.workspaces)
      .where(or(eq(schema.workspaces.slug, root), like(schema.workspaces.slug, `${root}-%`)))
  ).map((r) => r.slug),
];

const toResponse = (workspace: Workspace, role: WorkspaceRole): WorkspaceResponse => ({
  workspace: {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    settings: workspace.settings,
    createdAt: workspace.createdAt.toISOString(),
  },
  role,
});

/** GET /workspaces — Workspaces the user is a member of. */
export async function list({ user }: AuthedContext): Promise<Response> {
  return json(await listUserWorkspaces(user.id));
}

/** POST /workspaces — Create a workspace; caller becomes owner. */
export async function create({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, createWorkspaceBody);

  let slug: string;
  if (body.slug) {
    if ((await takenSlugs(body.slug)).includes(body.slug)) throw conflict("This workspace address is already taken", { slug: body.slug });
    slug = body.slug;
  } else {
    slug = await uniqueSlug(body.name, takenSlugs);
  }

  const id = crypto.randomUUID();
  const workspace = await db.transaction(async (tx) => {
    const [row] = await tx.insert(schema.workspaces).values({ id, name: body.name, slug, ownerId: user.id, plan: defaultPlan() }).returning();
    await tx.insert(schema.workspaceMembers).values({ workspaceId: id, userId: user.id, role: "owner" });
    return row;
  });

  return created(toResponse(workspace, "owner"));
}

/** GET /workspaces/:ws — Workspace details + caller's role. */
export async function get({ user, params }: AuthedContext): Promise<Response> {
  const { workspace, role } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  return json(toResponse(workspace, role));
}

/** PATCH /workspaces/:ws — Rename / change settings (admin+). Settings are merged, not replaced. */
export async function update({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace, role } = await requireWorkspaceRole(user.id, params.ws, "admin");
  const body = await parseBody(req, updateWorkspaceBody);
  // Turning on a paid feature needs the plan; clearing it is always allowed.
  if (body.settings?.codeInjection?.trim() && body.settings.codeInjection !== workspace.settings.codeInjection) requireFeature(workspace, "customCode");
  if (body.settings?.googleAnalyticsId && body.settings.googleAnalyticsId !== workspace.settings.googleAnalyticsId) requireFeature(workspace, "googleAnalytics");

  if (body.name === undefined && body.settings === undefined) return json(toResponse(workspace, role));
  const [updated] = await db
    .update(schema.workspaces)
    .set({ name: body.name, settings: body.settings && (body.settingsMode === "replace" ? body.settings : { ...workspace.settings, ...body.settings }) }) // undefined = unchanged
    .where(eq(schema.workspaces.id, workspace.id))
    .returning();

  return json(toResponse(updated, role));
}
