import { describe, expect, it } from "vitest";
import type { MeResponse } from "@/types/api";
import { SESSION_COOKIE } from "@/common/session";
import { TestClient } from "./apiClient";

describe("auth", () => {
  it("signs up, reads /me, logs out and back in", async () => {
    const c = new TestClient();
    const email = await c.signup("Asha Rao");
    expect(c.cookie.startsWith(`${SESSION_COOKIE}=`)).toBe(true);

    const me = await c.get<MeResponse>("/me");
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ email, name: "Asha Rao" });
    expect(me.body.workspaces).toEqual([]);

    expect((await c.post("/auth/logout")).status).toBe(204);
    expect(c.cookie).toBe("");
    expect((await c.get("/me")).status).toBe(401);

    const login = await c.post("/auth/login", { email: email.toUpperCase(), password: "correct-horse" });
    expect(login.status).toBe(200);
    expect((await c.get("/me")).status).toBe(200);
  });

  it("rejects duplicate emails and bad input", async () => {
    const c = new TestClient();
    const email = await c.signup();
    const dup = await c.post("/auth/signup", { name: "X", email, password: "another-pass" });
    expect(dup.status).toBe(409);

    const bad = await c.post<{ error: { details: Record<string, string[]> } }>("/auth/signup", {
      name: "",
      email: "nope",
      password: "short",
    });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.details)).toEqual(expect.arrayContaining(["email", "name", "password"]));
  });

  it("gives the same error for unknown email and wrong password", async () => {
    const c = new TestClient();
    const email = await c.signup();
    const wrong = await new TestClient().post("/auth/login", { email, password: "wrong-password" });
    const unknown = await new TestClient().post("/auth/login", { email: "ghost@example.com", password: "x" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("blocks cross-site state-changing requests", async () => {
    const c = new TestClient();
    await c.signup();
    const res = await c.request("POST", "/workspaces", { name: "Evil" }, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
  });
});
