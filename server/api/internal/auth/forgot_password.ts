import { db, schema } from "@/server/db/client";
import { RESET_TTL_MS, RESETS_PER_HOUR } from "@/server/services/auth";
import { send_mail } from "@/server/services/mail";
import { new_session_token } from "@/server/services/password";
import {
    forgot_password_body,
} from "@/types/api";
import { and, count, eq, gt } from "drizzle-orm";
import { parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/**
 * POST /auth/forgot — Email a one-time reset link. Always answers 204, so nobody can find
 * out which emails have an account. At most 3 links per account per hour.
 */
export async function forgot_password({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, forgot_password_body);
  const [user] = await db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(eq(schema.users.email, body.email));
  if (!user) return new Response(null, { status: 204 });

  const [{ recent }] = await db
    .select({ recent: count() })
    .from(schema.password_resets)
    .where(and(eq(schema.password_resets.userId, user.id), gt(schema.password_resets.createdAt, new Date(Date.now() - 60 * 60_000))));
  if (recent >= RESETS_PER_HOUR) return new Response(null, { status: 204 });

  const { token, tokenHash } = new_session_token();
  await db.insert(schema.password_resets).values({ userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TTL_MS) });
  const origin = process.env.APP_URL ?? new URL(req.url).origin;
  const link = `${origin}/reset-password?token=${token}`;
  await send_mail({
    to: user.email,
    subject: "Reset your WizCatalog password",
    text: `Hi ${user.name},\n\nSomeone (hopefully you) asked to reset your password. Open this link within an hour to choose a new one:\n\n${link}\n\nIf it was not you, ignore this email; your password stays the same.\n`,
  });
  return new Response(null, { status: 204 });
}
