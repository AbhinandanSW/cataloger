"use client";

import { useParams, useSearchParams } from "next/navigation";
import { FlipbookViewer } from "@/components/FlipbookViewer/FlipbookViewer";

/** The interactive reader (?page=3; members can add &preview=1 to see the draft). */
export function ViewerClient() {
  const { workspace, slug } = useParams<{ workspace: string; slug: string }>();
  const search = useSearchParams();
  return (
    <FlipbookViewer
      ws={workspace}
      slug={slug}
      preview={search.get("preview") === "1"}
      initialPage={Number(search.get("page")) || 1}
    />
  );
}
