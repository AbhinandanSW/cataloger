import { db, schema } from "@/server/db/client";
import { taken_slugs, to_response } from "@/server/services/workspaces";
import {
    create_workspace_body,
} from "@/types/api";
import { unique_slug } from "@/common/slug";
import { conflict, created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { default_plan } from "@/server/services/plan";

/** POST /workspaces — Create a workspace; caller becomes owner. */
export async function create_workspace({ req, user }: AuthedContext): Promise<Response> {
  const body = await parse_body(req, create_workspace_body);

  let slug: string;
  if (body.slug) {
    if ((await taken_slugs(body.slug)).includes(body.slug)) throw conflict("This workspace address is already taken", { slug: body.slug });
    slug = body.slug;
  } else {
    slug = await unique_slug(body.name, taken_slugs);
  }

  const id = crypto.randomUUID();
  const workspace = await db.transaction(async (tx) => {
    const [row] = await tx.insert(schema.workspaces).values({ id, name: body.name, slug, ownerId: user.id, plan: default_plan() }).returning();
    await tx.insert(schema.workspace_members).values({ workspaceId: id, userId: user.id, role: "owner" });
    return row;
  });

  return created(to_response(workspace, "owner"));
}
