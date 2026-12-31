import { describe, expect, it } from "vitest";
import type { PresignResponse, PublicationSummary, ViewerManifest, WorkspaceResponse } from "@/types/api";
import { CACHE_PRIVATE, CACHE_PUBLISHED, CACHE_VERSIONED } from "@/server/http/cache_headers";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

describe("reader cache headers", () => {
  it("lets the browser keep published catalogs and never stores drafts or members' views", async () => {
    const team = new TestClient();
    await team.signup("Cache Owner");
    const ws = (await team.post<WorkspaceResponse>("/workspaces", { name: "Cache Co" })).body.workspace.slug;
    const bytes = make_test_pdf();
    const pre = await team.post<PresignResponse>("/uploads/presign", { fileName: "a.pdf", contentType: "application/pdf", size: bytes.byteLength });
    await team.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
    const pub = (await team.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Cached", uploadKey: pre.body.uploadKey })).body;
    await drain_jobs();

    // Draft: the team previews it, nothing is stored.
    const draft = await team.get(`/v/${ws}/cached/pages?from=1&count=24&preview=1`);
    expect(draft.headers.get("cache-control")).toBe(CACHE_PRIVATE);

    await team.post(`/publications/${pub.id}/status`, { status: "live" });
    const reader = new TestClient();
    const manifest = await reader.get<ViewerManifest>(`/v/${ws}/cached/manifest`);
    expect(manifest.headers.get("cache-control")).toBe(CACHE_PUBLISHED);
    const version = manifest.body.version;
    expect(version).not.toBeNull();

    // The chunk for the served version never changes; an old or missing version only briefly.
    expect((await reader.get(`/v/${ws}/cached/pages?from=1&count=24&v=${version}`)).headers.get("cache-control")).toBe(CACHE_VERSIONED);
    expect((await reader.get(`/v/${ws}/cached/pages?from=1&count=24&v=999`)).headers.get("cache-control")).toBe(CACHE_PUBLISHED);
    expect((await reader.get(`/v/${ws}/cached/pages?from=1&count=24`)).headers.get("cache-control")).toBe(CACHE_PUBLISHED);
    expect((await reader.get(`/v/${ws}/publications`)).headers.get("cache-control")).toBe(CACHE_PUBLISHED);

    // A team member signed in gets a private copy; a password makes it private for everyone.
    expect((await team.get(`/v/${ws}/cached/manifest`)).headers.get("cache-control")).toBe(CACHE_PRIVATE);
    await team.patch(`/publications/${pub.id}`, { password: "cache-secret" });
    await reader.post(`/v/${ws}/cached/unlock`, { password: "cache-secret" });
    expect((await reader.get(`/v/${ws}/cached/manifest`)).headers.get("cache-control")).toBe(CACHE_PRIVATE);
  });
});
