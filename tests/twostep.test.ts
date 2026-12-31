import { describe, expect, it } from "vitest";
import type { LoginTwoStepRequired, TwoStepSetup, TwoStepStatus } from "@/types/api";
import { base32_decode, base32_encode, current_step, match_totp, totp_at } from "@/server/services/totp";
import { TestClient } from "./apiClient";

describe("TOTP", () => {
  it("matches the RFC 6238 test vector", () => {
    // RFC 6238 appendix B, SHA-1 secret "12345678901234567890", T = 59 s -> 94287082 (8 digits).
    const secret = base32_encode(Buffer.from("12345678901234567890"));
    expect(base32_decode(secret).toString()).toBe("12345678901234567890");
    expect(totp_at(secret, 1)).toBe("287082"); // the last 6 digits
    expect(match_totp(secret, "287082", 59_000)).toBe(1);
    expect(match_totp(secret, "000000", 59_000)).toBeNull();
  });
});

describe("two-step login", () => {
  it("sets up, signs in with an app code or a recovery code, and turns off", async () => {
    const c = new TestClient();
    const email = await c.signup("Two Step");
    expect((await c.get<TwoStepStatus>("/me/two-step")).body).toEqual({ enabled: false, recoveryCodesLeft: 0 });

    expect((await c.post("/me/two-step/setup", { password: "nope" })).status).toBe(400);
    const setup = (await c.post<TwoStepSetup>("/me/two-step/setup", { password: "correct-horse" })).body;
    expect(setup.otpauthUrl).toContain(`secret=${setup.secret}`);
    expect(setup.qrSvg).toContain("<svg");
    expect((await c.post("/me/two-step/enable", { code: "123456" })).status).toBe(400);

    // The app's current code turns it on; recovery codes are shown once.
    const step = current_step();
    const on = await c.post<{ recoveryCodes: string[] }>("/me/two-step/enable", { code: totp_at(setup.secret, step) });
    expect(on.status).toBe(200);
    expect(on.body.recoveryCodes).toHaveLength(10);

    // Password alone no longer signs in.
    const fresh = new TestClient();
    const first = await fresh.post<LoginTwoStepRequired>("/auth/login", { email, password: "correct-horse" });
    expect(first.body.twoStepRequired).toBe(true);
    expect(fresh.cookie).toBe("");
    expect((await fresh.get("/me")).status).toBe(401);

    // The code already used to turn it on does not work again; the next one does.
    expect((await fresh.post("/auth/login/two-step", { challenge: first.body.challenge, code: totp_at(setup.secret, step) })).status).toBe(400);
    const ok = await fresh.post("/auth/login/two-step", { challenge: first.body.challenge, code: totp_at(setup.secret, step + 1) });
    expect(ok.status).toBe(200);
    expect((await fresh.get("/me")).status).toBe(200);
    // A finished sign-in cannot be reused.
    expect((await new TestClient().post("/auth/login/two-step", { challenge: first.body.challenge, code: "000000" })).status).toBe(400);

    // A recovery code works once.
    const third = new TestClient();
    const r1 = (await third.post<LoginTwoStepRequired>("/auth/login", { email, password: "correct-horse" })).body;
    const code = on.body.recoveryCodes[0].toUpperCase().replace(/-/g, " ");
    expect((await third.post("/auth/login/two-step", { challenge: r1.challenge, code })).status).toBe(200);
    const fourth = new TestClient();
    const r2 = (await fourth.post<LoginTwoStepRequired>("/auth/login", { email, password: "correct-horse" })).body;
    expect((await fourth.post("/auth/login/two-step", { challenge: r2.challenge, code })).status).toBe(400);
    expect((await c.get<TwoStepStatus>("/me/two-step")).body).toEqual({ enabled: true, recoveryCodesLeft: 9 });

    // Five wrong codes (the reused recovery code was the first) end the sign-in attempt.
    for (let i = 0; i < 4; i++) expect((await fourth.post("/auth/login/two-step", { challenge: r2.challenge, code: "000000" })).status).toBe(400);
    expect((await fourth.post("/auth/login/two-step", { challenge: r2.challenge, code: totp_at(setup.secret, step + 2) })).status).toBe(429);

    // Turning it off needs the password and a code.
    const last_code = on.body.recoveryCodes[1];
    expect((await c.post("/me/two-step/disable", { password: "nope", code: last_code })).status).toBe(400);
    expect((await c.post("/me/two-step/disable", { password: "correct-horse", code: "000000" })).status).toBe(400);
    expect((await c.post("/me/two-step/disable", { password: "correct-horse", code: last_code })).status).toBe(204);
    const plain = new TestClient();
    const back = await plain.post<{ user: { email: string } }>("/auth/login", { email, password: "correct-horse" });
    expect(back.body.user.email).toBe(email);
  });
});
