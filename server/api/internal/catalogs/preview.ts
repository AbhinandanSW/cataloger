import { preview_catalog_page } from "@/server/services/catalog/build";
import { catalog_preview_body, type CatalogPreview } from "@/types/api";
import { require_workspace_role } from "@/server/auth/session";
import { rate_limit } from "@/server/http/rate_limit";
import { json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /workspaces/:ws/catalogs/preview — One page of a recipe as a picture, plus the page list. */
export async function preview_catalog({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "editor");
  const body = await parse_body(req, catalog_preview_body);
  await rate_limit(`catalog-preview:${user.id}`, 120, 60_000, "Previewing too fast. Wait a moment.");
  const r = await preview_catalog_page(workspace, body.recipe, body.page);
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
