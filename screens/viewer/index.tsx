"use client";

import { useParams, useSearchParams } from "next/navigation";
import { FlipbookViewer } from "@/components/flipbook_viewer";

/**
 * The public reader (?page=3; members add &preview=1 to see the draft). The catalog comes from the
 * address (/v/<workspace>/<slug>), or from props on a short link (/c/<alias>).
 */
export function ViewerScreen({ ws, slug, embed = false }: { ws?: string; slug?: string; embed?: boolean }) {
  const params = useParams<{ workspace: string; slug: string }>();
  const search = useSearchParams();

  return (
    <div className="h-full bg-reader-bg">
      <FlipbookViewer
        ws={ws ?? params.workspace}
        slug={slug ?? params.slug}
        embed={embed}
        // Embeds never show drafts.
        preview={!embed && search.get("preview") === "1"}
        initialPage={Number(search.get("page")) || 1}
      />
    </div>
  );
}
