import { describe, expect, it } from "vitest";
import type { FolderNode, MemberResponse, WorkspaceResponse } from "@/types/api";
import { TestClient } from "./apiClient";

async function owner_with_workspace(name = "Northwind Home") {
  const owner = new TestClient();
  await owner.signup("Owner");
  const res = await owner.post<WorkspaceResponse>("/workspaces", { name });
  expect(res.status).toBe(201);
  return { owner, ws: res.body.workspace.slug };
}

describe("workspaces", () => {
  it("creates unique slugs and lists the caller's workspaces", async () => {
    const c = new TestClient();
    await c.signup();
    const a = await c.post<WorkspaceResponse>("/workspaces", { name: "Kitchen & Co" });
    const b = await c.post<WorkspaceResponse>("/workspaces", { name: "Kitchen & Co" });
    expect(a.body.workspace.slug).toMatch(/^kitchen-co/);
    expect(b.body.workspace.slug).not.toBe(a.body.workspace.slug);
    expect(a.body.role).toBe("owner");

    const list = await c.get<unknown[]>("/workspaces");
    expect(list.body.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects a taken or reserved explicit slug", async () => {
    const c = new TestClient();
    await c.signup();
    expect((await c.post("/workspaces", { name: "A", slug: "api" })).status).toBe(409);
  });

  it("hides workspaces from non-members (404)", async () => {
    const { ws } = await owner_with_workspace();
    const stranger = new TestClient();
    await stranger.signup("Stranger");
    expect((await stranger.get(`/workspaces/${ws}`)).status).toBe(404);
    expect((await stranger.get(`/workspaces/${ws}/folders`)).status).toBe(404);
  });

  it("merges settings on update", async () => {
    const { owner, ws } = await owner_with_workspace();
    await owner.patch(`/workspaces/${ws}`, { settings: { currency: "EUR" } });
    const res = await owner.patch<WorkspaceResponse>(`/workspaces/${ws}`, { name: "Renamed", settings: { language: "nl" } });
    expect(res.body.workspace.name).toBe("Renamed");
    expect(res.body.workspace.settings).toEqual({ currency: "EUR", language: "nl" });
  });
});

describe("members & roles", () => {
  it("lets admins add members; enforces roles", async () => {
    const { owner, ws } = await owner_with_workspace();
    const editor = new TestClient();
    const editor_email = await editor.signup("Editor");
    const viewer = new TestClient();
    const viewer_email = await viewer.signup("Viewer");

    expect((await owner.post(`/workspaces/${ws}/members`, { email: editor_email, role: "editor" })).status).toBe(201);
    expect((await owner.post(`/workspaces/${ws}/members`, { email: viewer_email, role: "viewer" })).status).toBe(201);
    expect((await owner.post(`/workspaces/${ws}/members`, { email: viewer_email, role: "viewer" })).status).toBe(409);
    expect((await owner.post(`/workspaces/${ws}/members`, { email: "nobody@example.com", role: "viewer" })).status).toBe(404);

    // editor cannot manage members, viewer cannot create folders
    expect((await editor.post(`/workspaces/${ws}/members`, { email: viewer_email, role: "admin" })).status).toBe(403);
    expect((await viewer.post(`/workspaces/${ws}/folders`, { name: "Nope" })).status).toBe(403);
    expect((await editor.post(`/workspaces/${ws}/folders`, { name: "Yes" })).status).toBe(201);

    const members = await owner.get<MemberResponse[]>(`/workspaces/${ws}/members`);
    expect(members.body.map((m) => m.role).sort()).toEqual(["editor", "owner", "viewer"]);

    // owner cannot be removed or demoted
    const owner_id = members.body.find((m) => m.role === "owner")!.userId;
    expect((await owner.del(`/workspaces/${ws}/members/${owner_id}`)).status).toBe(403);
    expect((await owner.patch(`/workspaces/${ws}/members/${owner_id}`, { role: "viewer" })).status).toBe(403);

    // a viewer can leave on their own
    const viewer_id = members.body.find((m) => m.role === "viewer")!.userId;
    expect((await viewer.del(`/workspaces/${ws}/members/${viewer_id}`)).status).toBe(204);
    expect((await viewer.get(`/workspaces/${ws}`)).status).toBe(404);
  });
});

describe("folders", () => {
  it("builds a tree, prevents cycles and non-empty deletes", async () => {
    const { owner, ws } = await owner_with_workspace();
    const root = await owner.post<{ id: string }>(`/workspaces/${ws}/folders`, { name: "Catalogs 2026" });
    const autumn = await owner.post<{ id: string; position: number }>(`/workspaces/${ws}/folders`, {
      name: "Autumn",
      parentId: root.body.id,
    });
    const spring = await owner.post<{ id: string; position: number }>(`/workspaces/${ws}/folders`, {
      name: "Spring",
      parentId: root.body.id,
    });
    expect([autumn.body.position, spring.body.position]).toEqual([0, 1]);

    const tree = await owner.get<FolderNode[]>(`/workspaces/${ws}/folders`);
    expect(tree.body).toHaveLength(1);
    expect(tree.body[0].children.map((c) => c.name)).toEqual(["Autumn", "Spring"]);

    expect((await owner.patch(`/folders/${root.body.id}`, { parentId: autumn.body.id })).status).toBe(400);
    expect((await owner.del(`/folders/${root.body.id}`)).status).toBe(409);

    expect((await owner.patch(`/folders/${spring.body.id}`, { name: "Spring sale" })).status).toBe(200);
    expect((await owner.del(`/folders/${spring.body.id}`)).status).toBe(204);
  });

  it("rejects a parent from another workspace", async () => {
    const a = await owner_with_workspace("A");
    const b = await owner_with_workspace("B");
    const foreign = await b.owner.post<{ id: string }>(`/workspaces/${b.ws}/folders`, { name: "B folder" });
    const res = await a.owner.post(`/workspaces/${a.ws}/folders`, { name: "x", parentId: foreign.body.id });
    expect(res.status).toBe(400);
    // and cannot touch the other workspace's folder by id
    expect((await a.owner.patch(`/folders/${foreign.body.id}`, { name: "hijack" })).status).toBe(404);
  });
});
