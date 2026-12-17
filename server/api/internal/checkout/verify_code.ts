import { db } from "@/server/db/client";
import { CODE_TRIES, TOKEN_HOURS, codes } from "@/server/services/orders";
import { hashToken, newSessionToken } from "@/server/services/password";
import {
    checkoutVerifyBody,
    type CheckoutVerifyResponse,
} from "@/types/api";
import { eq, sql } from "drizzle-orm";
import { clientIp, rateLimit } from "@/server/http/rate_limit";
import { badRequest, json, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** POST /v/checkout/verify — Check the code; the answer is a token for placing orders. */
export async function verify_checkout_code({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, checkoutVerifyBody);
  rateLimit(`checkout-verify:${clientIp(req)}`, 30, 10 * 60_000);
  const [row] = await db.select().from(codes).where(eq(codes.id, body.codeId));
  if (!row || row.verifiedAt || row.expiresAt < new Date()) {
    throw badRequest("This code has expired. Ask for a new one.");
  }
  if (row.attempts >= CODE_TRIES) throw badRequest("Too many wrong codes. Ask for a new one.");
  if (row.codeHash !== hashToken(`${row.email}:${body.code}`)) {
    await db
      .update(codes)
      .set({ attempts: sql`${codes.attempts} + 1` })
      .where(eq(codes.id, row.id));
    const left = CODE_TRIES - row.attempts - 1;
    throw badRequest(
      left > 0 ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Ask for a new one.",
    );
  }
  const { token, tokenHash } = newSessionToken();
  const tokenExpiresAt = new Date(Date.now() + TOKEN_HOURS * 3600_000);
  await db.update(codes).set({ verifiedAt: new Date(), tokenHash, tokenExpiresAt }).where(eq(codes.id, row.id));
  const res: CheckoutVerifyResponse = { token, email: row.email, expiresAt: tokenExpiresAt.toISOString() };
  return json(res);
}
