import { db } from "@/server/db/client";
import { send_mail } from "@/server/services/mail";
import { CODE_MINUTES, TOKEN_HOURS, checkout_test_code, codes, orderable_publication } from "@/server/services/orders";
import { hash_token, new_session_token } from "@/server/services/password";
import { checkout_email_codes_on } from "@/common/checkout";
import {
    checkout_code_body,
    type CheckoutCodeResponse,
} from "@/types/api";
import { BRAND } from "@/common/brand";
import { randomInt } from "node:crypto";
import { client_ip, rate_limit } from "@/server/http/rate_limit";
import { created, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

// ---- checkout (public) ------------------------------------------------------------

/** POST /v/checkout/code — Email a one-time code to confirm the buyer's address. */
export async function request_checkout_code({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, checkout_code_body);
  const { pub, workspace } = await orderable_publication(req, body.publicationId);
  const ip = client_ip(req);
  if (ip !== "local") await rate_limit(`checkout-code:${ip}`, 8, 10 * 60_000, "Too many codes requested. Wait a few minutes and try again.");
  await rate_limit(`checkout-code:${pub.id}`, 300, 10 * 60_000, "This catalog is very busy. Wait a few minutes and try again.");

  if (!checkout_email_codes_on()) {
    // No email in this setup: the address is taken as typed and a checkout token comes back at once.
    const { token, tokenHash } = new_session_token();
    const expires_at = new Date(Date.now() + TOKEN_HOURS * 3600_000);
    const [row] = await db
      .insert(codes)
      .values({
        publicationId: pub.id,
        email: body.email,
        codeHash: "",
        expiresAt: expires_at,
        verifiedAt: new Date(),
        tokenHash,
        tokenExpiresAt: expires_at,
      })
      .returning({ id: codes.id });
    const res: CheckoutCodeResponse = {
      codeId: row.id,
      email: body.email,
      expiresInMinutes: CODE_MINUTES,
      verified: { token, email: body.email, expiresAt: expires_at.toISOString() },
    };
    return created(res);
  }

  await rate_limit(`checkout-code:${workspace.id}:${body.email}`, 5, 60 * 60_000, "Too many codes sent to this email. Try again in an hour.");
  const test_code = checkout_test_code();
  const code = test_code ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  const [row] = await db
    .insert(codes)
    .values({
      publicationId: pub.id,
      email: body.email,
      codeHash: hash_token(`${body.email}:${code}`),
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    })
    .returning({ id: codes.id });

  await send_mail({
    to: body.email,
    subject: `${code} is your code to place your order`,
    text:
      `Your code: ${code}\n\n` +
      `Enter it in "${pub.name}" by ${workspace.name} to confirm your email and place your order. ` +
      `It works for ${CODE_MINUTES} minutes.\n\n` +
      `If you did not ask for this code, you can ignore this email.\n\n— ${BRAND.name}`,
  });
  const res: CheckoutCodeResponse = {
    codeId: row.id,
    email: body.email,
    expiresInMinutes: CODE_MINUTES,
    ...(test_code ? { testCode: test_code } : {}),
  };
  return created(res);
}
