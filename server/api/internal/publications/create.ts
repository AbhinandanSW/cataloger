import { db, schema } from "@/server/db/client";
import { enqueue_job } from "@/server/services/jobs";
import { p, taken_slugs } from "@/server/services/publications";
import { move_file } from "@/server/services/storage";
import {
    create_publication_body,
} from "@/types/api";
import { unique_slug } from "@/common/slug";
import { require_workspace_role } from "@/server/auth/session";
import { created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assert_folder_in_workspace } from "@/server/services/folders";
import { allowed_detect_options, require_room } from "@/server/services/plan";
import { to_summary } from "@/server/services/publications";
import { forget_upload, require_completed_upload, upload_data_key } from "@/server/services/uploads";

/** POST /workspaces/:ws/publications — Create from an uploaded PDF and queue conversion. */
export async function create_publication({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "editor");
  const body = await parse_body(req, create_publication_body);
  if (body.folderId) await assert_folder_in_workspace(body.folderId, workspace.id);
  const upload = await require_completed_upload(body.uploadKey, user.id, "application/pdf");
  await require_room(workspace, "storageMb", upload.size ?? 0);
  const auto_hotspots = allowed_detect_options(workspace, body.autoHotspots);

  const id = crypto.randomUUID();
  const source_id = crypto.randomUUID();
  const file_key = `pdfs/${id}/${source_id}.pdf`;
  const slug = await unique_slug(body.name, taken_slugs(workspace.id));

  await move_file(upload_data_key(body.uploadKey), file_key);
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
        currentSourceId: source_id,
      })
      .returning();
    await tx.insert(schema.publication_sources).values({
      id: source_id,
      publicationId: id,
      fileKey: file_key,
      fileName: upload.fileName,
      fileSize: upload.size ?? 0,
      uploadedBy: user.id,
    });
    return row;
  });
  await forget_upload(body.uploadKey);
  await enqueue_job("pdf.process", { publicationId: id, sourceId: source_id, ...(auto_hotspots ? { autoHotspots: auto_hotspots } : {}) }, { workspaceId: workspace.id });

  return created(to_summary(pub, null));
}
