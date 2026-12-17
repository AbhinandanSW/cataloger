import { db, schema } from "@/server/db/client";
import { takenSlugs, toResponse } from "@/server/services/workspaces";
import {
    createWorkspaceBody,
} from "@/types/api";
import { uniqueSlug } from "@/common/slug";
import { conflict, created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { defaultPlan } from "@/server/services/plan";

/** POST /workspaces — Create a workspace; caller becomes owner. */
export async function create_workspace({ req, user }: AuthedContext): Promise<Response> {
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
