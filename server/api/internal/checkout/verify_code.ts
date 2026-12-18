import { db } from "@/server/db/client";
import { CODE_TRIES, TOKEN_HOURS, codes } from "@/server/services/orders";
import { hash_token, new_session_token } from "@/server/services/password";
import {
    checkout_verify_body,
    type CheckoutVerifyResponse,
} from "@/types/api";
import { eq, sql } from "drizzle-orm";
import { client_ip, rate_limit } from "@/server/http/rate_limit";
import { bad_request, json, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** POST /v/checkout/verify — Check the code; the answer is a token for placing orders. */
export async function verify_checkout_code({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, checkout_verify_body);
  await rate_limit(`checkout-verify:${client_ip(req)}`, 30, 10 * 60_000);
  const [row] = await db.select().from(codes).where(eq(codes.id, body.codeId));
  if (!row || row.verifiedAt || row.expiresAt < new Date()) {
    throw bad_request("This code has expired. Ask for a new one.");
  }
  if (row.attempts >= CODE_TRIES) throw bad_request("Too many wrong codes. Ask for a new one.");
  if (row.codeHash !== hash_token(`${row.email}:${body.code}`)) {
    await db
      .update(codes)
      .set({ attempts: sql`${codes.attempts} + 1` })
      .where(eq(codes.id, row.id));
    const left = CODE_TRIES - row.attempts - 1;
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
