import { describe, expect, it } from "vitest";
import type { ArchiveResponse, MeResponse, PresignResponse, PublicationDetail, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

describe("account", () => {
  it("renames and changes the password; other sessions are signed out", async () => {
    const a = new TestClient();
    const email = await a.signup("Ann");
    const b = new TestClient(); // the same person on another device
    expect((await b.post("/auth/login", { email, password: "correct-horse" })).status).toBe(200);

    const renamed = await a.patch<{ user: MeResponse["user"] }>("/me", { name: "Ann B." });
    expect(renamed.body.user.name).toBe("Ann B.");

    expect((await a.post("/me/password", { currentPassword: "wrong-password", newPassword: "new-password-123" })).status).toBe(400);
    expect((await a.post("/me/password", { currentPassword: "correct-horse", newPassword: "short" })).status).toBe(400);
    expect((await a.post("/me/password", { currentPassword: "correct-horse", newPassword: "new-password-123" })).status).toBe(204);

    expect((await a.get("/me")).status).toBe(200); // this browser stays signed in
    expect((await b.get("/me")).status).toBe(401); // the other one is signed out
    const c = new TestClient();
    expect((await c.post("/auth/login", { email, password: "new-password-123" })).status).toBe(200);
  });
});

describe("schedule and public archive", () => {
  it("schedules, cancels, and lists live publications publicly", async () => {
    const c = new TestClient();
    await c.signup("Pub");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Archive Co" })).body.workspace.slug;
    const bytes = make_test_pdf();
    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "a.pdf", contentType: "application/pdf", size: bytes.byteLength });
    await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
    const pub = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Winter", uploadKey: pre.body.uploadKey })).body;
    await drain_jobs();

    const at = new Date(Date.now() + 86_400_000).toISOString();
    const scheduled = await c.post<PublicationDetail>(`/publications/${pub.id}/status`, { status: "live", at });
    expect(scheduled.body.publishAt).toBe(at);
    const cancelled = await c.post<PublicationDetail>(`/publications/${pub.id}/status`, { status: "live", at: null });
    expect(cancelled.body.publishAt).toBeNull();

    const reader = new TestClient();
    expect((await reader.get<ArchiveResponse>(`/v/${ws}/publications`)).body.items).toHaveLength(0);
    await c.post(`/publications/${pub.id}/status`, { status: "live" });
    const archive = await reader.get<ArchiveResponse>(`/v/${ws}/publications`);
    expect(archive.body.workspace.name).toBe("Archive Co");
    expect(archive.body.items).toEqual([expect.objectContaining({ name: "Winter", slug: "winter", pageCount: 4 })]);
    expect((await reader.get(`/v/no-such-workspace/publications`)).status).toBe(404);
  });
});
