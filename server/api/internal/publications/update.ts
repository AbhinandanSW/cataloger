import { db } from "@/server/db/client";
import { hash_password } from "@/server/services/password";
import { p, taken_slugs } from "@/server/services/publications";
import {
    update_publication_body,
} from "@/types/api";
import { eq, sql } from "drizzle-orm";
import { bad_request, conflict, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assert_folder_in_workspace } from "@/server/services/folders";
import { require_feature } from "@/server/services/plan";
import { require_publication, to_detail } from "@/server/services/publications";

/** PATCH /publications/:id — Rename, change slug, move folder, layout, contents, password, viewer settings. */
export async function update_publication({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  const body = await parse_body(req, update_publication_body);
  if (body.folderId) await assert_folder_in_workspace(body.folderId, workspace.id);
  if (body.slug && body.slug !== pub.slug && (await taken_slugs(workspace.id)(body.slug)).includes(body.slug)) {
    throw conflict("Another publication in this workspace already uses this address", { slug: body.slug });
  }
  if (Object.values(body).every((v) => v === undefined)) return json(await to_detail(pub, workspace.slug));

  if (body.toc) {
    const bad = body.toc.find((e) => e.page > pub.pageCount);
    if (bad) throw bad_request(`"${bad.title}" points to page ${bad.page}, but there are ${pub.pageCount} pages`);
    if (new Set(body.toc.map((e) => e.id)).size !== body.toc.length) throw bad_request("Duplicate table of contents entry id");
  }

  if (body.alias && body.alias !== pub.alias) {
    const [taken] = await db.select({ id: p.id }).from(p).where(eq(p.alias, body.alias));
    if (taken) throw conflict("This short link is already taken. Try another one.", { alias: body.alias });
  }

  const { password, ...fields } = body;
  if (password) require_feature(workspace, "passwordProtection");
  // Publication settings may not switch on what the workspace's plan lacks.
  if (fields.settings?.codeInjection?.trim() && fields.settings.codeInjection !== pub.settings.codeInjection) require_feature(workspace, "customCode");
  if (fields.settings?.googleAnalyticsId && fields.settings.googleAnalyticsId !== pub.settings.googleAnalyticsId) require_feature(workspace, "googleAnalytics");
  const [updated] = await db
    .update(p)
    // undefined fields are skipped; the contents are part of the draft, like hotspots
    .set({
      ...fields,
      ...(fields.toc ? { draftVersion: sql`${p.draftVersion} + 1` } : {}),
      // A new password (or none) also signs out every reader who unlocked the old one.
      ...(password !== undefined ? { passwordHash: password === null ? null : await hash_password(password) } : {}),
    })
    .where(eq(p.id, pub.id))
    .returning();
  return json(await to_detail(updated, workspace.slug));
}
