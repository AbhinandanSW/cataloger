"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { FlipbookViewer } from "@/components/FlipbookViewer/FlipbookViewer";
import styles from "./page.module.css";

/**
 * Chrome-less viewer for customer websites:
 *   <iframe src="https://<host>/v/<workspace>/<slug>/embed" width="100%" height="640" allowfullscreen></iframe>
 * Custom hotspot actions are sent to the parent page with postMessage({ type: "flipbook:action", key, config }).
 */
export default function EmbedPage() {
  return (
    <div className={styles.page}>
      <Suspense fallback={null}>
        <Embed />
      </Suspense>
    </div>
  );
}

function Embed() {
  const { workspace, slug } = useParams<{ workspace: string; slug: string }>();
  const search = useSearchParams();
  return <FlipbookViewer ws={workspace} slug={slug} embed initialPage={Number(search.get("page")) || 1} />;
}
