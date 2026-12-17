"use client";

import { useQuery } from "@tanstack/react-query";
import { UnlockForm } from "@/components/UnlockForm/UnlockForm";
import type { ViewerManifest } from "@/types/api";
import { apiFetch, ApiRequestError } from "@/utils/apiClient";
import styles from "./FlipbookViewer.module.css";
import { Reader } from "./Reader";

/**
 * Public reader entry: loads the publication manifest, shows the password form or an error, then hands over to <Reader>.
 * Files in this folder: Reader (state + layout), PageView (one page and its hotspots), panels/ (sidebar),
 * overlays/ (product, lightbox, external page), hooks/ (analytics, page loading, cart), types.ts.
 */

type Props = {
  ws: string;
  slug: string;
  preview?: boolean;
  /** Chrome-less mode for iframes on customer sites. */
  embed?: boolean;
  initialPage?: number;
};

export function FlipbookViewer({
  ws,
  slug,
  preview = false,
  embed = false,
  initialPage = 1,
}: Props) {
  const manifest = useQuery({
    queryKey: ["viewer", ws, slug, preview],
    queryFn: () =>
      apiFetch<ViewerManifest>(
        `/v/${ws}/${slug}/manifest${preview ? "?preview=1" : ""}`,
      ),
    retry: false,
    staleTime: 60_000,
  });

  if (manifest.isPending) return <div className={styles.message}>Loading…</div>;
  if (
    manifest.error instanceof ApiRequestError &&
    manifest.error.code === "password_required"
  ) {
    const d = (manifest.error.details ?? {}) as {
      name?: string;
      workspace?: string;
    };
    return (
      <UnlockForm
        ws={ws}
        slug={slug}
        name={d.name}
        workspace={d.workspace}
        onUnlocked={() => void manifest.refetch()}
      />
    );
  }
  if (manifest.error || !manifest.data) {
    const notFound =
      manifest.error instanceof ApiRequestError &&
      manifest.error.status === 404;
    return (
      <div className={styles.message}>
        <h1>
          {notFound
            ? "This publication is not available"
            : "Something went wrong"}
        </h1>
        <p>
          {notFound
            ? "It may be unpublished, or the link is wrong."
            : "Please reload the page."}
        </p>
      </div>
    );
  }
  if (manifest.data.pages.length === 0)
    return (
      <div className={styles.message}>This publication has no pages yet.</div>
    );
  return <Reader m={manifest.data} embed={embed} initialPage={initialPage} />;
}
