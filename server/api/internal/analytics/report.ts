import { range } from "@/server/services/analytics";
import { BRAND } from "@/common/brand";
import type { AuthedContext } from "@/server/http/router";
import { collect_report, report_sheets } from "@/server/services/publication_report";
import { require_publication } from "@/server/services/publications";
import { build_xlsx } from "@/server/services/xlsx";

/**
 * GET /publications/:id/report — Excel workbook for ?from=&to=: every page with its products,
 * the product data, hotspots, and analytics per page, product and table-of-contents section.
 */
export async function get_publication_report({ user, params, query }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "viewer");
  const r = range(query);
  const data = await collect_report(pub, workspace, r);
  const file = build_xlsx(report_sheets(data), { title: `${pub.name} report`, creator: BRAND.name });
  const name = `${pub.slug}-report-${r.label.from}-to-${r.label.to}.xlsx`;
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
