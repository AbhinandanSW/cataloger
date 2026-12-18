/** Tabs shown on every publication page in the studio. */
export type PublicationTab = "overview" | "pages" | "contents" | "settings" | "analytics";

export function publication_tabs(base: string, active: PublicationTab) {
  return [
    { href: base, label: "Overview", active: active === "overview" },
    { href: `${base}/pages`, label: "Pages", active: active === "pages" },
    { href: `${base}/contents`, label: "Contents", active: active === "contents" },
    { href: `${base}/settings`, label: "Settings", active: active === "settings" },
    { href: `${base}/analytics`, label: "Analytics", active: active === "analytics" },
  ];
}
