import { db } from "@/server/db/client";
import { hashPassword } from "@/server/services/password";
import { p, takenSlugs } from "@/server/services/publications";
import {
    updatePublicationBody,
} from "@/types/api";
import { eq, sql } from "drizzle-orm";
import { badRequest, conflict, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assertFolderInWorkspace } from "@/server/services/folders";
import { requireFeature } from "@/server/services/plan";
import { requirePublication, toDetail } from "@/server/services/publications";

/** PATCH /publications/:id — Rename, change slug, move folder, layout, contents, password, viewer settings. */
export async function update_publication({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, updatePublicationBody);
  if (body.folderId) await assertFolderInWorkspace(body.folderId, workspace.id);
  if (body.slug && body.slug !== pub.slug && (await takenSlugs(workspace.id)(body.slug)).includes(body.slug)) {
    throw conflict("Another publication in this workspace already uses this address", { slug: body.slug });
  }
  if (Object.values(body).every((v) => v === undefined)) return json(await toDetail(pub, workspace.slug));

  if (body.toc) {
    const bad = body.toc.find((e) => e.page > pub.pageCount);
    if (bad) throw badRequest(`"${bad.title}" points to page ${bad.page}, but there are ${pub.pageCount} pages`);
    if (new Set(body.toc.map((e) => e.id)).size !== body.toc.length) throw badRequest("Duplicate table of contents entry id");
  }

  if (body.alias && body.alias !== pub.alias) {
    const [taken] = await db.select({ id: p.id }).from(p).where(eq(p.alias, body.alias));
    if (taken) throw conflict("This short link is already taken. Try another one.", { alias: body.alias });
  }

  const { password, ...fields } = body;
  if (password) requireFeature(workspace, "passwordProtection");
  // Publication settings may not switch on what the workspace's plan lacks.
  if (fields.settings?.codeInjection?.trim() && fields.settings.codeInjection !== pub.settings.codeInjection) requireFeature(workspace, "customCode");
  if (fields.settings?.googleAnalyticsId && fields.settings.googleAnalyticsId !== pub.settings.googleAnalyticsId) requireFeature(workspace, "googleAnalytics");
  const [updated] = await db
    .update(p)
    // undefined fields are skipped; the contents are part of the draft, like hotspots
    .set({
      ...fields,
      ...(fields.toc ? { draftVersion: sql`${p.draftVersion} + 1` } : {}),
      // A new password (or none) also signs out every reader who unlocked the old one.
      ...(password !== undefined ? { passwordHash: password === null ? null : await hashPassword(password) } : {}),
    })
    .where(eq(p.id, pub.id))
    .returning();
  return json(await toDetail(updated, workspace.slug));
}
