import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ArchiveResponse, PresignResponse, PublicationDetail, PublicationSummary, ViewerManifest, WorkspaceResponse } from "@/types/api";
import { STORAGE_DIR } from "@/server/services/storage";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

// One proxy of our own in front, so limits count per reader (read when rate_limit.ts loads).
vi.hoisted(() => (process.env.TRUST_PROXY = "1"));

describe("password-protected publications", () => {
  it("asks readers for the password, unlocks with a cookie, and forgets it when the password changes", async () => {
    const c = new TestClient();
    await c.signup("Owner");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Secret Co" })).body.workspace.slug;
    const bytes = make_test_pdf();
    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "a.pdf", contentType: "application/pdf", size: bytes.byteLength });
    await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
    const pub = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Price list", uploadKey: pre.body.uploadKey })).body;
    await drain_jobs();
    await c.post(`/publications/${pub.id}/status`, { status: "live" });

    expect((await c.patch(`/publications/${pub.id}`, { password: "abc" })).status).toBe(400); // too short
    const set = await c.patch<PublicationDetail>(`/publications/${pub.id}`, { password: "dealers-2026" });
    expect(set.body.passwordProtected).toBe(true);

    const reader = new TestClient();
    const locked = await reader.get<{ error: { code: string; details: { name: string } } }>(`/v/${ws}/price-list/manifest`);
    expect(locked.status).toBe(401);
    expect(locked.body.error).toMatchObject({ code: "password_required", details: { name: "Price list" } });
    expect((await reader.get(`/v/${ws}/price-list/search?q=Autumn`)).status).toBe(401);
    // The team never needs it.
    expect((await c.get(`/v/${ws}/price-list/manifest`)).status).toBe(200);

    expect((await reader.post(`/v/${ws}/price-list/unlock`, { password: "wrong" })).status).toBe(401);
    expect((await reader.post(`/v/${ws}/price-list/unlock`, { password: "dealers-2026" })).status).toBe(204);
    const open = await reader.get<ViewerManifest>(`/v/${ws}/price-list/manifest`);
    expect(open.status).toBe(200);
    expect(open.body.pages.length).toBeGreaterThan(0);

    expect((await reader.get<ArchiveResponse>(`/v/${ws}/publications`)).body.items[0]).toMatchObject({ name: "Price list", locked: true });

    // A new password locks everyone out again; removing it opens it to all.
    await c.patch(`/publications/${pub.id}`, { password: "new-secret" });
    expect((await reader.get(`/v/${ws}/price-list/manifest`)).status).toBe(401);
    await c.patch(`/publications/${pub.id}`, { password: null });
    expect((await new TestClient().get(`/v/${ws}/price-list/manifest`)).status).toBe(200);
  });

  it("slows down password guessing, whatever address the guesser claims", async () => {
    const c = new TestClient();
    await c.signup("Owner2");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Brake Co" })).body.workspace.slug;
    const bytes = make_test_pdf();
    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "a.pdf", contentType: "application/pdf", size: bytes.byteLength });
    await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
    const pub = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Guarded", uploadKey: pre.body.uploadKey })).body;
    await drain_jobs();
    await c.post(`/publications/${pub.id}/status`, { status: "live" });
    await c.patch(`/publications/${pub.id}`, { password: "right-one" });

    const reader = new TestClient();
    const statuses: number[] = [];
    const from = (proxy_chain: string) => ({ "x-forwarded-for": proxy_chain });
    const unlock = (password: string, chain: string) => reader.request("POST", `/v/${ws}/guarded/unlock`, { password }, from(chain));
    // The last entry is what our own proxy saw; everything before it the client can make up.
    for (let i = 0; i < 11; i++) statuses.push((await unlock(`guess-${i}`, `10.9.8.${i}, 203.0.113.7`)).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    expect((await unlock("right-one", "203.0.113.8")).status).toBe(204); // other readers are not affected
  });
});

async function latest_mail_to(email: string) {
  const dir = path.join(STORAGE_DIR, "outbox");
  const files = (await readdir(dir)).sort();
  for (const f of files.reverse()) {
    const text = await readFile(path.join(dir, f), "utf8");
    if (text.startsWith(`To: ${email}`)) return text;
  }
  return null;
}

describe("forgot password", () => {
  it("emails a one-time link that sets a new password and signs out other sessions", async () => {
    const a = new TestClient();
    const email = await a.signup("Forgetful");

    // Unknown emails look the same from outside.
    expect((await new TestClient().post("/auth/forgot", { email: "nobody@example.com" })).status).toBe(204);

    const anon = new TestClient();
    expect((await anon.post("/auth/forgot", { email: email.toUpperCase() })).status).toBe(204);
    const mail = await latest_mail_to(email);
    expect(mail).toContain("/reset-password?token=");
    const token = mail!.match(/token=([\w-]+)/)![1];

    expect((await anon.post("/auth/reset", { token, password: "short" })).status).toBe(400);
    const reset = await anon.post("/auth/reset", { token, password: "brand-new-pass" });
    expect(reset.status).toBe(200);
    expect((await anon.get("/me")).status).toBe(200); // signed in by the reset
    expect((await a.get("/me")).status).toBe(401); // the old session is gone
    expect((await anon.post("/auth/reset", { token, password: "another-pass-1" })).status).toBe(400); // used once only

    const fresh = new TestClient();
    expect((await fresh.post("/auth/login", { email, password: "brand-new-pass" })).status).toBe(200);
  });
});
