import type { Metadata } from "next";
import { Suspense } from "react";
import { ViewerScreen } from "@/screens/viewer";

/** Embedded copies stay out of search results; the catalog's own page is the one to index. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * The reader without its top bar, for customer websites:
 *   <iframe src="https://<host>/v/<workspace>/<slug>/embed" width="100%" height="640" allowfullscreen></iframe>
 * Custom hotspot actions reach the parent page as postMessage({ type: "flipbook:action", key, config }).
 */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ViewerScreen embed />
    </Suspense>
  );
}
