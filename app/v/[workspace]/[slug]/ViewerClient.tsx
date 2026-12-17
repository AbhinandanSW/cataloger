"use client";

import { useParams, useSearchParams } from "next/navigation";
import { FlipbookViewer } from "@/components/FlipbookViewer/FlipbookViewer";

/**
 * The interactive reader (?page=3; members can add &preview=1 to see the draft).
 * The catalog comes from the URL (/v/<workspace>/<slug>), or from props on a short link (/c/<alias>).
 */
export function ViewerClient({ ws, slug }: { ws?: string; slug?: string } = {}) {
  const params = useParams<{ workspace: string; slug: string }>();
  const search = useSearchParams();
  return (
    <FlipbookViewer
      ws={ws ?? params.workspace}
      slug={slug ?? params.slug}
      preview={search.get("preview") === "1"}
      initialPage={Number(search.get("page")) || 1}
    />
  );
}
