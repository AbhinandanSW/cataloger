"use client";

import { useQuery } from "@tanstack/react-query";
import { UnlockForm } from "@/components/unlock_form";
import { ApiRequestError, api_fetch } from "@/common/api_client";
import type { ViewerManifest } from "@/types/api";
import { Reader } from "./reader";

/**
 * The public reader. Loads the publication's manifest, then shows the password form, an error,
 * or the reader. Files here: reader (state and layout), stage and page_view (the pages and their
 * hotspots), panels/ (the sidebar), overlays/ (product, lightboxes, all pages), hooks/.
 */

type FlipbookViewerProps = {
  ws: string;
  slug: string;
  preview?: boolean;
  /** No top bar, for iframes on customer sites. */
  embed?: boolean;
  initialPage?: number;
};

function Message({ title, children }: { title?: string; children?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-muted">
      {title && <h1 className="text-xl text-ink">{title}</h1>}
      {children && <p>{children}</p>}
    </div>
  );
}

export function FlipbookViewer({ ws, slug, preview = false, embed = false, initialPage = 1 }: FlipbookViewerProps) {
  const manifest = useQuery({
    queryKey: ["viewer", ws, slug, preview],
    queryFn: () => api_fetch<ViewerManifest>(`/v/${ws}/${slug}/manifest${preview ? "?preview=1" : ""}`),
    retry: false,
    staleTime: 60_000,
  });
  const error = manifest.error instanceof ApiRequestError ? manifest.error : null;

  if (manifest.isPending) return <Message>Loading…</Message>;

  if (error?.code === "password_required") {
    const details = (error.details ?? {}) as { name?: string; workspace?: string };
    return <UnlockForm ws={ws} slug={slug} name={details.name} workspace={details.workspace} onUnlocked={() => void manifest.refetch()} />;
  }

  if (manifest.error || !manifest.data) {
    return error?.status === 404 ? (
      <Message title="This publication is not available">It may be unpublished, or the link is wrong.</Message>
    ) : (
      <Message title="Something went wrong">Please reload the page.</Message>
    );
  }

  if (manifest.data.pages.length === 0) return <Message>This publication has no pages yet.</Message>;

  return <Reader manifest={manifest.data} embed={embed} initialPage={initialPage} />;
}
