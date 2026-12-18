import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { count_hit, rate_limit } from "@/server/http/rate_limit";
import { TestClient } from "./apiClient";

describe("shared rate limits", () => {
  it("slows down wrong passwords for an account, but never a correct sign-in before the limit", async () => {
    const email = await new TestClient().signup("Limited");

    const guesser = new TestClient();
    for (let i = 0; i < 3; i++) expect((await guesser.post("/auth/login", { email, password: "wrong-guess" })).status).toBe(401);
    // Right password still works after a few mistakes.
    expect((await new TestClient().post("/auth/login", { email, password: "correct-horse" })).status).toBe(200);

    for (let i = 3; i < 10; i++) expect((await guesser.post("/auth/login", { email, password: "wrong-guess" })).status).toBe(401);
    // Ten wrong passwords: the account is braked, even with the right password.
    const braked = await guesser.post<{ error: { code: string } }>("/auth/login", { email, password: "correct-horse" });
    expect(braked.status).toBe(429);
    expect(braked.body.error.code).toBe("too_many_attempts");
  });

  it("counts per key in a window shared through the database, and starts over when it ends", async () => {
    await rate_limit("test:a", 2, 60_000);
    await rate_limit("test:a", 2, 60_000);
    await expect(rate_limit("test:a", 2, 60_000)).rejects.toMatchObject({ status: 429 });
    expect(await count_hit("test:b", 60_000)).toBe(1); // other keys are separate

    await db.execute(sql`UPDATE rate_limits SET reset_at = now() - interval '1 second' WHERE key = 'test:a'`);
    expect(await count_hit("test:a", 60_000)).toBe(1);
  });

  it("never refuses analytics beacons, even past the limit", async () => {
    const reader = new TestClient();
    const beacon = { publicationId: "nope", sessionId: "s".repeat(16), events: [{ type: "page", page: 1 }] };
    await db.execute(sql`INSERT INTO rate_limits (key, count, reset_at) VALUES ('events:local', 500, now() + interval '1 minute')`);
    expect((await reader.post("/v/events", beacon)).status).toBe(204);
  });
});
