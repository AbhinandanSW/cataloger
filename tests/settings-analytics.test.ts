import { describe, expect, it } from "vitest";
import type { PublicationAnalytics, PublicationSummary, PresignResponse, WorkspaceAnalytics, WorkspaceResponse } from "@/types/api";
import { resolve_sidebar } from "@/types/settings";
import { build_script_document } from "@/common/viewer_script";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

async function workspace_with_admin() {
  const c = new TestClient();
  await c.signup("Admin");
  const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Brand" })).body.workspace.slug;
  return { c, ws };
}

describe("viewer settings", () => {
  it("validates the sidebar and supports merge and replace", async () => {
    const { c, ws } = await workspace_with_admin();

    const dup = await c.patch(`/workspaces/${ws}`, {
      settings: { sidebar: [{ key: "pages", enabled: true }, { key: "pages", enabled: false }] },
    });
    expect(dup.status).toBe(400);
    expect((await c.patch(`/workspaces/${ws}`, { settings: { theme: { accentColor: "green" } } })).status).toBe(400);
    expect((await c.patch(`/workspaces/${ws}`, { settings: { unknownKey: 1 } })).status).toBe(400);

    await c.patch(`/workspaces/${ws}`, { settings: { codeInjection: "window.viewerReady = () => {};" } });
    const merged = await c.patch<WorkspaceResponse>(`/workspaces/${ws}`, {
      settings: { sidebar: [{ key: "search", enabled: true }, { key: "pages", enabled: true }, { key: "share", enabled: false }] },
    });
    expect(merged.body.workspace.settings.codeInjection).toContain("viewerReady");
    // Items added after the sidebar was saved appear too: Products goes after Pages.
    expect(resolve_sidebar(merged.body.workspace.settings)).toEqual(["contents", "search", "pages", "overview", "products"]); // contents is added to sidebars saved before it existed

    const replaced = await c.patch<WorkspaceResponse>(`/workspaces/${ws}`, {
      settings: { defaultView: "single" },
      settingsMode: "replace",
    });
    expect(replaced.body.workspace.settings).toEqual({ defaultView: "single" });
    expect(resolve_sidebar(replaced.body.workspace.settings)).toEqual(["contents", "pages", "overview", "products", "search", "saved", "share", "cart"]);
  });

  it("escapes </script> in custom code so it cannot break out of the sandbox document", () => {
    const html = build_script_document('console.log("</script><script>alert(1)</script>")', {
      publication: { id: "p", slug: "s", name: "</script>", pageCount: 1 },
      workspace: { slug: "w", name: "W" },
      platform: "desktop",
    });
    // Only our own 4 script tags close.
    expect(html.match(/<\/script>/g)).toHaveLength(4);
  });
});

describe("analytics", () => {
  it("counts reader events per publication and workspace", async () => {
    const { c, ws } = await workspace_with_admin();
    const bytes = make_test_pdf();
    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "a.pdf", contentType: "application/pdf", size: bytes.byteLength });
    await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
    const pub = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Stats", uploadKey: pre.body.uploadKey })).body;

    const reader = new TestClient();
    const send = (session_id: string, events: unknown[]) => reader.post("/v/events", { publicationId: pub.id, sessionId: session_id, events });
    await send("session-draft", [{ type: "view" }]); // not public: does not count
    await drain_jobs();
    expect((await c.post(`/publications/${pub.id}/status`, { status: "live" })).status).toBe(200);
    await send("session-aaaa", [{ type: "view" }, { type: "page", page: 1 }, { type: "page", page: 2 }, { type: "hotspot", page: 2, hotspotId: "h1" }]);
    await send("session-bbbb", [{ type: "view" }, { type: "page", page: 2 }, { type: "product", page: 2, sku: "KT-1" }, { type: "cta", sku: "KT-1" }]);

    const a = await c.get<PublicationAnalytics>(`/publications/${pub.id}/analytics`);
    expect(a.status).toBe(200);
    expect(a.body.totals).toEqual({ views: 2, visitors: 2, pageViews: 3, hotspotClicks: 1, productClicks: 1, shopClicks: 1 });
    expect(a.body.topPages[0]).toEqual({ page: 2, views: 2 });
    expect(a.body.topProducts[0]).toMatchObject({ sku: "KT-1", clicks: 1 });
    expect(a.body.daily).toHaveLength(30);
    expect(a.body.daily.at(-1)?.views).toBe(2);

    const w = await c.get<WorkspaceAnalytics>(`/workspaces/${ws}/analytics`);
    expect(w.status).toBe(200);
    expect(w.body.publications[0]).toMatchObject({ id: pub.id, views: 2, visitors: 2 });
  });
});
