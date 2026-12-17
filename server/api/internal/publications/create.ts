import { db, schema } from "@/server/db/client";
import { enqueueJob } from "@/server/services/jobs";
import { p, takenSlugs } from "@/server/services/publications";
import { moveFile } from "@/server/services/storage";
import {
    createPublicationBody,
} from "@/types/api";
import { uniqueSlug } from "@/common/slug";
import { requireWorkspaceRole } from "@/server/auth/session";
import { created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assertFolderInWorkspace } from "@/server/services/folders";
import { allowedDetectOptions, requireRoom } from "@/server/services/plan";
import { toSummary } from "@/server/services/publications";
import { forgetUpload, requireCompletedUpload, uploadDataKey } from "@/server/services/uploads";

/** POST /workspaces/:ws/publications — Create from an uploaded PDF and queue conversion. */
export async function create_publication({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "editor");
  const body = await parseBody(req, createPublicationBody);
  if (body.folderId) await assertFolderInWorkspace(body.folderId, workspace.id);
  const upload = await requireCompletedUpload(body.uploadKey, user.id, "application/pdf");
  await requireRoom(workspace, "storageMb", upload.size ?? 0);
  const autoHotspots = allowedDetectOptions(workspace, body.autoHotspots);

  const id = crypto.randomUUID();
  const sourceId = crypto.randomUUID();
  const fileKey = `pdfs/${id}/${sourceId}.pdf`;
  const slug = await uniqueSlug(body.name, takenSlugs(workspace.id));

  await moveFile(uploadDataKey(body.uploadKey), fileKey);
  const pub = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(p)
      .values({
        id,
        workspaceId: workspace.id,
        folderId: body.folderId ?? null,
        createdBy: user.id,
        name: body.name,
        slug,
        layout: body.layout,
        currentSourceId: sourceId,
      })
      .returning();
    await tx.insert(schema.publicationSources).values({
      id: sourceId,
      publicationId: id,
      fileKey,
      fileName: upload.fileName,
      fileSize: upload.size ?? 0,
      uploadedBy: user.id,
    });
    return row;
  });
  await forgetUpload(body.uploadKey);
  await enqueueJob("pdf.process", { publicationId: id, sourceId, ...(autoHotspots ? { autoHotspots } : {}) });

  return created(toSummary(pub, null));
}
