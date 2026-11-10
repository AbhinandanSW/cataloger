import type { Metadata } from "next";

/** Embedded copies stay out of search results; the catalog's own page is the one to index. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function EmbedLayout({ children }: { children: React.ReactNode }) {
  return children;
}
