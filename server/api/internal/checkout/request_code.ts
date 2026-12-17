import { db } from "@/server/db/client";
import { sendMail } from "@/server/services/mail";
import { CODE_MINUTES, checkoutTestCode, codes, orderablePublication } from "@/server/services/orders";
import { hashToken } from "@/server/services/password";
import {
    checkoutCodeBody,
    type CheckoutCodeResponse,
} from "@/types/api";
import { BRAND } from "@/common/brand";
import { randomInt } from "node:crypto";
import { clientIp, rateLimit } from "@/server/http/rate_limit";
import { created, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

// ---- checkout (public) ------------------------------------------------------------

/** POST /v/checkout/code — Email a one-time code to confirm the buyer's address. */
export async function request_checkout_code({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, checkoutCodeBody);
  rateLimit(`checkout-code:${clientIp(req)}`, 8, 10 * 60_000, "Too many codes requested. Wait a few minutes and try again.");
  rateLimit(`checkout-code:${body.email}`, 5, 60 * 60_000, "Too many codes sent to this email. Try again in an hour.");
  const { pub, workspace } = await orderablePublication(req, body.publicationId);

  const testCode = checkoutTestCode();
  const code = testCode ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  const [row] = await db
    .insert(codes)
    .values({
      publicationId: pub.id,
      email: body.email,
      codeHash: hashToken(`${body.email}:${code}`),
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    })
    .returning({ id: codes.id });

  await sendMail({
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
    ...(testCode ? { testCode } : {}),
  };
  return created(res);
}
