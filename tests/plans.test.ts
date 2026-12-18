import { afterEach, describe, expect, it } from "vitest";
import type { CreatedApiKey, PresignResponse, PublicationSummary, WorkspaceResponse } from "@/types/api";
import type { PlanResponse } from "@/types/plans";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

type ErrorBody = { error: { code: string; message: string } };

afterEach(() => {
  delete process.env.PLATFORM_ADMIN_EMAILS;
});

/** A signed-up owner with a new workspace on the given plan. */
async function workspace_on(plan: string, name = "Plan Co") {
  const c = new TestClient();
  const email = await c.signup(`${plan} owner`);
  const before = process.env.DEFAULT_PLAN;
  process.env.DEFAULT_PLAN = plan;
  const ws = (await c.post<WorkspaceResponse>("/workspaces", { name })).body.workspace.slug;
  process.env.DEFAULT_PLAN = before;
  return { c, email, ws };
}

async function ready_publication(c: TestClient, ws: string, name: string) {
  const bytes = make_test_pdf();
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "a.pdf", contentType: "application/pdf", size: bytes.byteLength });
  await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
  const pub = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name, uploadKey: pre.body.uploadKey })).body;
  await drain_jobs();
  return pub;
}

describe("plans and limits", () => {
  it("Free: one live publication, features refused with the plan's reason", async () => {
    const { c, ws } = await workspace_on("free");
    const plan = (await c.get<PlanResponse>(`/workspaces/${ws}/plan`)).body;
    expect(plan.plan.id).toBe("free");
    expect(plan.canChangePlan).toBe(false);

    const a = await ready_publication(c, ws, "First");
    const b = await ready_publication(c, ws, "Second");
    expect((await c.post(`/publications/${a.id}/status`, { status: "live" })).status).toBe(200);
    const second = await c.post<ErrorBody>(`/publications/${b.id}/status`, { status: "unlisted" });
    expect(second.status).toBe(403);
    expect(second.body.error.code).toBe("plan_limit");
    expect(second.body.error.message).toContain("1 live publication");
    // Already live: changing it again is fine; freeing the slot lets the other one go live.
    expect((await c.post(`/publications/${a.id}/status`, { status: "live" })).status).toBe(200);
    await c.post(`/publications/${a.id}/status`, { status: "draft" });
    expect((await c.post(`/publications/${b.id}/status`, { status: "live" })).status).toBe(200);
    expect((await c.get<PlanResponse>(`/workspaces/${ws}/plan`)).body.usage.livePublications).toBe(1);

    const refused = async (res: Promise<{ status: number; body: unknown }>) => {
      const r = await res;
      expect(r.status).toBe(403);
      expect((r.body as ErrorBody).error.code).toBe("plan_limit");
    };
    await refused(c.patch(`/publications/${a.id}`, { password: "dealers-2026" }));
    await refused(c.post(`/publications/${a.id}/status`, { status: "live", at: new Date(Date.now() + 3600_000).toISOString() }));
    await refused(c.patch(`/workspaces/${ws}`, { settings: { codeInjection: "flipbook.on('ready', () => {})" } }));
    await refused(c.patch(`/workspaces/${ws}`, { settings: { googleAnalyticsId: "G-AB12CD34EF" } }));
    await refused(c.post(`/workspaces/${ws}/feeds`, { name: "Feed", sourceUrl: "https://shop.example/feed.csv", fieldMapping: { sku: "id", title: "title" } }));
    await refused(c.post(`/workspaces/${ws}/api-keys`, { name: "CMS" }));
    // Product hotspots need the products feature.
    const pages = (await c.get<{ overlaysVersion: number }[]>(`/publications/${a.id}/pages`)).body;
    await refused(
      c.put(`/publications/${a.id}/pages/1/overlays`, {
        version: pages[0].overlaysVersion,
        overlays: { schemaVersion: 1, items: [{ id: "h1", shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, action: { type: "product", skus: ["SKU-1"] } }] },
      }),
    );
  });

  it("limits nothing with PLAN_LIMITS=off (the local product)", async () => {
    const { c, ws } = await workspace_on("free");
    process.env.PLAN_LIMITS = "off";
    try {
      const plan = (await c.get<PlanResponse>(`/workspaces/${ws}/plan`)).body.plan;
      expect(plan).toMatchObject({ name: "Unlimited", enforced: false, limits: { livePublications: null } });
      expect(Object.values(plan.features).every(Boolean)).toBe(true);
      const a = await ready_publication(c, ws, "First");
      const b = await ready_publication(c, ws, "Second");
      expect((await c.post(`/publications/${a.id}/status`, { status: "live" })).status).toBe(200);
      expect((await c.post(`/publications/${b.id}/status`, { status: "live" })).status).toBe(200);
      expect((await c.patch(`/publications/${a.id}`, { password: "dealers-2026" })).status).toBe(200);
      expect((await c.post(`/workspaces/${ws}/api-keys`, { name: "CMS" })).status).toBe(201);
    } finally {
      delete process.env.PLAN_LIMITS;
    }
  });

  it("limits members", async () => {
    const { c, ws } = await workspace_on("free");
    const add = async () => {
      const other = new TestClient();
      const email = await other.signup("Member");
      return c.post<ErrorBody>(`/workspaces/${ws}/members`, { email, role: "editor" });
    };
    expect((await add()).status).toBe(201); // 2 of 2
    const third = await add();
    expect(third.status).toBe(403);
    expect(third.body.error.message).toContain("2 members");
  });

  it("only platform admins change plans; overrides set custom limits", async () => {
    const { c, email, ws } = await workspace_on("free");
    expect((await c.put(`/workspaces/${ws}/plan`, { plan: "commerce" })).status).toBe(404);

    process.env.PLATFORM_ADMIN_EMAILS = `someone@else.example, ${email.toUpperCase()}`;
    expect((await c.get<PlanResponse>(`/workspaces/${ws}/plan`)).body.canChangePlan).toBe(true);
    const set = await c.put<PlanResponse>(`/workspaces/${ws}/plan`, { plan: "standard", overrides: { limits: { livePublications: 2 } } });
    expect(set.status).toBe(200);
    expect(set.body.plan).toMatchObject({ id: "standard", overridden: true, limits: { livePublications: 2, members: 5 } });
    expect(set.body.plan.features.passwordProtection).toBe(true);
    expect((await c.put(`/workspaces/${ws}/plan`, { plan: "gold" })).status).toBe(400);
  });
});

describe("API keys", () => {
  it("read and write keys act inside their own workspace, on allowed endpoints only", async () => {
    const { c, ws } = await workspace_on("standard", "Api Co");
    const pub = await ready_publication(c, ws, "Spring");

    const read = (await c.post<CreatedApiKey>(`/workspaces/${ws}/api-keys`, { name: "Dashboards" })).body;
    const write = (await c.post<CreatedApiKey>(`/workspaces/${ws}/api-keys`, { name: "CMS", access: "write" })).body;
    expect(read.key).toMatch(/^fbk_/);
    expect(read.apiKey).toMatchObject({ name: "Dashboards", access: "read", prefix: read.key.slice(0, 12), revokedAt: null });
    // Standard allows 2 keys.
    expect((await c.post(`/workspaces/${ws}/api-keys`, { name: "Third" })).status).toBe(403);

    const api = new TestClient(); // no session cookie
    const as = (key: string, method: string, path: string, body?: unknown) => api.request<ErrorBody>(method, path, body, { authorization: `Bearer ${key}` });

    expect((await as(read.key, "GET", `/workspaces/${ws}/publications`)).status).toBe(200);
    expect((await as(read.key, "GET", `/publications/${pub.id}/pages`)).status).toBe(200);
    // Not part of the external API, whatever the key.
    const members = await as(write.key, "GET", `/workspaces/${ws}/members`);
    expect(members.status).toBe(404);
    // Read keys cannot change anything; write keys can publish.
    expect((await as(read.key, "POST", `/publications/${pub.id}/status`, { status: "live" })).status).toBe(403);
    expect((await as(write.key, "POST", `/publications/${pub.id}/status`, { status: "live" })).status).toBe(200);
    expect((await as(write.key, "POST", `/publications/${pub.id}/publish`)).status).toBe(200);

    // Another workspace's data is invisible.
    const other = await workspace_on("standard", "Other Co");
    const other_pub = await ready_publication(other.c, other.ws, "Theirs");
    expect((await as(write.key, "GET", `/publications/${other_pub.id}`)).status).toBe(404);
    expect((await as(write.key, "GET", `/workspaces/${other.ws}/publications`)).status).toBe(404);

    // Keys are listed with last use; revoked keys stop working at once.
    const list = (await c.get<{ name: string; lastUsedAt: string | null }[]>(`/workspaces/${ws}/api-keys`)).body;
    expect(list.find((k) => k.name === "Dashboards")?.lastUsedAt).not.toBeNull();
    expect((await c.del(`/api-keys/${read.apiKey.id}`)).status).toBe(204);
    const revoked = await as(read.key, "GET", `/workspaces/${ws}/publications`);
    expect(revoked.status).toBe(401);
    expect(revoked.body.error.code).toBe("invalid_api_key");
    expect((await as("fbk_not-a-real-key", "GET", `/workspaces/${ws}/publications`)).status).toBe(401);
  });
});
