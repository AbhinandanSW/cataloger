/** Tabs shown on every publication page in the studio. */
export type PublicationTab = "overview" | "pages" | "contents" | "viewer" | "analytics";

export function publicationTabs(base: string, active: PublicationTab) {
  return [
    { href: base, label: "Overview", active: active === "overview" },
    { href: `${base}/pages`, label: "Pages", active: active === "pages" },
    { href: `${base}/contents`, label: "Contents", active: active === "contents" },
    { href: `${base}/viewer`, label: "Viewer", active: active === "viewer" },
    { href: `${base}/analytics`, label: "Analytics", active: active === "analytics" },
  ];
}
