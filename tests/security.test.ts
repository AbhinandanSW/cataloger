import { describe, expect, it } from "vitest";
import type { EditorPage, PresignResponse, PublicationDetail, WorkspaceResponse } from "@/types/api";
import { safe_next } from "@/hooks/queries/use_auth";
import { fetch_public, is_private_address } from "@/server/services/public_fetch";
import { resolve_alias } from "@/server/services/seo";
import { drain_jobs } from "@/worker/jobs";
import { add_member, TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

async function publication(name: string) {
  const team = new TestClient();
  await team.signup(name);
  const ws = (await team.post<WorkspaceResponse>("/workspaces", { name })).body.workspace.slug;
  const bytes = make_test_pdf();
  const pre = await team.post<PresignResponse>("/uploads/presign", { fileName: "a.pdf", contentType: "application/pdf", size: bytes.byteLength });
  await team.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
  const pub = (await team.post<PublicationDetail>(`/workspaces/${ws}/publications`, { name: "Book", uploadKey: pre.body.uploadKey })).body;
  await drain_jobs();
  return { team, ws, pub };
}

describe("files", () => {
  it("shows page images to readers only while the catalog is public and unlocked", async () => {
    const { team, ws, pub } = await publication("Files Co");
    const [page] = (await team.get<EditorPage[]>(`/publications/${pub.id}/pages`)).body;
    const image = page.images!.md;
    const stranger = new TestClient();

    expect((await team.get(image)).status).toBe(200);
    expect((await stranger.get(image)).status).toBe(404); // a draft

    await team.post(`/publications/${pub.id}/status`, { status: "live" });
    const seen = await stranger.get(image);
    expect(seen.status).toBe(200);
    expect(seen.headers.get("cache-control")).toContain("private");
    expect(seen.headers.get("x-content-type-options")).toBe("nosniff");

    await team.patch(`/publications/${pub.id}`, { password: "open-sesame" });
    expect((await stranger.get(image)).status).toBe(404);
    expect((await stranger.post(`/v/${ws}/book/unlock`, { password: "open-sesame" })).status).toBe(204);
    expect((await stranger.get(image)).status).toBe(200);

    await team.post(`/publications/${pub.id}/status`, { status: "draft" });
    expect((await stranger.get(image)).status).toBe(404);
  });

  it("has no address for anything but page images and media", async () => {
    const { team, pub } = await publication("Paths Co");
    for (const key of ["outbox/x.txt", `pdfs/${pub.id}/a.pdf`, "uploads/x.bin", "../app.db", "pages/%2e%2e/app.db", "%E0%A4%A"]) {
      expect([400, 404]).toContain((await team.get(`/files/${key}`)).status);
    }
  });
});

describe("sign-in", () => {
  it("lets a browser that signed in before in while strangers are guessing", async () => {
    const owner = new TestClient();
    const email = await owner.signup("Known");
    const login = await owner.post("/auth/login", { email, password: "correct-horse" });
    const known = /wz_known=[^;]+/.exec(login.headers.get("set-cookie")!)![0];

    const stranger = new TestClient();
    for (let i = 0; i < 10; i++) await stranger.post("/auth/login", { email, password: "guess" });
    expect((await new TestClient().post("/auth/login", { email, password: "correct-horse" })).status).toBe(429);

    const returning = new TestClient();
    returning.cookie = known;
    expect((await returning.post("/auth/login", { email, password: "correct-horse" })).status).toBe(200);
    const forged = new TestClient();
    forged.cookie = `wz_known=${"0".repeat(64)}`;
    expect((await forged.post("/auth/login", { email, password: "correct-horse" })).status).toBe(429);
  });

  it("limits password guesses from a stolen session", async () => {
    const c = new TestClient();
    await c.signup("Stolen");
    const change = (currentPassword: string) => c.post("/me/password", { currentPassword, newPassword: "a-new-password" });
    for (let i = 0; i < 10; i++) expect((await change(`guess-${i}`)).status).toBe(400);
    expect((await change("correct-horse")).status).toBe(429);
  });

  it("only follows ?next= to a page of this app", () => {
    for (const bad of ["/\t/evil.com", "/\n/evil.com", "/\\evil.com", "//evil.com", "javascript:alert(1)", "evil"]) expect(safe_next(bad)).toBeNull();
    expect(safe_next("/w/acme?tab=code#x")).toBe("/w/acme?tab=code#x");
  });
});

describe("requests", () => {
  it("refuses other sites, oversized bodies and bad addresses", async () => {
    const c = new TestClient();
    await c.signup("Requests");
    expect((await c.request("PATCH", "/me", { name: "x" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await c.request("PATCH", "/me", { name: "x" }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await c.patch("/me", { name: "x".repeat(3 * 1024 * 1024) })).status).toBe(413);
    expect((await c.get("/publications/%E0%A4%A")).status).toBe(400);
  });

  it("tells strangers nothing but ok from the health check", async () => {
    expect((await new TestClient().get("/health")).body).toEqual({ ok: true });
  });
});

describe("fetching addresses that users choose", () => {
  it("knows which addresses are not on the public internet", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1", "2002:7f00:1::", "64:ff9b::7f00:1", "nonsense"]) {
      expect(is_private_address(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(is_private_address(ip), ip).toBe(false);
  });

  it("connects to none of them, by address or by name", async () => {
    for (const url of ["http://127.0.0.1:1/", "http://[::1]:1/", "http://localhost:1/", "http://2130706433/", "file:///etc/passwd", "http://user:pass@example.com/"]) {
      await expect(fetch_public(url, { max_bytes: 1000, timeout_ms: 3000 }), url).rejects.toThrow(/public internet|Only web addresses|with a login/);
    }
  });
});

describe("short links", () => {
  it("hides drafts, and keeps a released link for the workspace that printed it", async () => {
    const a = await publication("Alias A");
    const b = await publication("Alias B");
    await a.team.patch(`/publications/${a.pub.id}`, { alias: "printed-qr" });
    expect(await resolve_alias("printed-qr")).toBeNull(); // still a draft
    await a.team.post(`/publications/${a.pub.id}/status`, { status: "live" });
    expect(await resolve_alias("printed-qr")).toMatchObject({ slug: "book" });

    await a.team.patch(`/publications/${a.pub.id}`, { alias: null });
    expect((await b.team.patch(`/publications/${b.pub.id}`, { alias: "printed-qr" })).status).toBe(409);
    expect((await a.team.patch(`/publications/${a.pub.id}`, { alias: "printed-qr" })).status).toBe(200);
  });
});

describe("custom code", () => {
  it("comes from the workspace only, so editors cannot add any", async () => {
    const { team, ws, pub } = await publication("Code Co");
    const editor = new TestClient();
    await add_member(ws, await editor.signup("Code Editor"), "editor");
    await editor.patch(`/publications/${pub.id}`, { settings: { codeInjection: "alert(1)" } });
    expect((await editor.patch(`/workspaces/${ws}`, { settings: { codeInjection: "alert(1)" } })).status).toBe(403);
    await team.post(`/publications/${pub.id}/status`, { status: "live" });
    const manifest = await new TestClient().get(`/v/${ws}/book/manifest`);
    expect(JSON.stringify(manifest.body)).not.toContain("alert(1)");
  });

  it("does not accept another workspace's media on a page", async () => {
    const { team, pub } = await publication("Media Co");
    const items = [{ id: "m1", zIndex: 0, shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, action: { type: "video", source: "upload", assetId: crypto.randomUUID(), autoplay: false, display: "popup" } }];
    const res = await team.put(`/publications/${pub.id}/pages/1/overlays`, { overlays: { schemaVersion: 1, items }, version: 0 });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain("media library");
  });
});
