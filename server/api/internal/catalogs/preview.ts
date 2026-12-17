import { previewCatalogPage } from "@/server/services/catalog/build";
import { catalogPreviewBody, type CatalogPreview } from "@/types/api";
import { requireWorkspaceRole } from "@/server/auth/session";
import { rateLimit } from "@/server/http/rate_limit";
import { json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /workspaces/:ws/catalogs/preview — One page of a recipe as a picture, plus the page list. */
export async function preview_catalog({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "editor");
  const body = await parseBody(req, catalogPreviewBody);
  rateLimit(`catalog-preview:${user.id}`, 120, 60_000, "Previewing too fast. Wait a moment.");
  const r = await previewCatalogPage(workspace, body.recipe, body.page);
  const out: CatalogPreview = {
    pageCount: r.layout.pages.length,
    page: r.index,
    pages: r.layout.pages.map((pg) => ({ kind: pg.kind, label: pg.label })),
    counts: r.layout.counts,
    warnings: r.layout.warnings,
    image: `data:image/png;base64,${r.png.toString("base64")}`,
  };
  return json(out);
}
