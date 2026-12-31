import { db } from "@/server/db/client";
import { CODE_TRIES, TOKEN_HOURS, codes } from "@/server/services/orders";
import { hash_token, new_session_token } from "@/server/services/password";
import {
    checkout_verify_body,
    type CheckoutVerifyResponse,
} from "@/types/api";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { client_ip, rate_limit } from "@/server/http/rate_limit";
import { bad_request, json, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** POST /v/checkout/verify — Check the code; the answer is a token for placing orders. */
export async function verify_checkout_code({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, checkout_verify_body);
  const ip = client_ip(req);
  if (ip !== "local") await rate_limit(`checkout-verify:${ip}`, 30, 10 * 60_000);
  // The try is counted in the same statement that checks how many are left, so parallel guesses get no extra ones.
  const open = and(eq(codes.id, body.codeId), isNull(codes.verifiedAt), gt(codes.expiresAt, new Date()));
  const [row] = await db
    .update(codes)
    .set({ attempts: sql`${codes.attempts} + 1` })
    .where(and(open, lt(codes.attempts, CODE_TRIES)))
    .returning();
  if (!row) {
    const [used_up] = await db.select({ id: codes.id }).from(codes).where(open);
    throw bad_request(used_up ? "Too many wrong codes. Ask for a new one." : "This code has expired. Ask for a new one.");
  }
  if (row.codeHash !== hash_token(`${row.email}:${body.code}`)) {
    const left = CODE_TRIES - row.attempts;
    throw bad_request(
      left > 0 ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Ask for a new one.",
    );
  }
  const { token, tokenHash } = new_session_token();
  const token_expires_at = new Date(Date.now() + TOKEN_HOURS * 3600_000);
  await db.update(codes).set({ verifiedAt: new Date(), tokenHash, tokenExpiresAt: token_expires_at }).where(eq(codes.id, row.id));
  const res: CheckoutVerifyResponse = { token, email: row.email, expiresAt: token_expires_at.toISOString() };
  return json(res);
}
