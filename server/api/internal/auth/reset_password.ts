import { db, schema } from "@/server/db/client";
import { to_public_user, void_pending_sign_ins } from "@/server/services/auth";
import { hash_password, hash_token } from "@/server/services/password";
import {
    reset_password_body,
} from "@/types/api";
import { and, eq, gt, isNull } from "drizzle-orm";
import { HttpError, json, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { create_session } from "@/server/auth/session";

/**
 * POST /auth/reset — Set a new password with a link from /auth/forgot. The link works once;
 * every existing session is signed out. This browser is signed in, unless the account has
 * two-step sign-in: then the answer is { signInRequired: true } and the user signs in with the
 * new password and a code, so the email link alone never gives a session.
 */
export async function reset_password({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, reset_password_body);
  const [reset] = await db
    .select()
    .from(schema.password_resets)
    .where(
      and(
        eq(schema.password_resets.tokenHash, hash_token(body.token)),
        isNull(schema.password_resets.usedAt),
        gt(schema.password_resets.expiresAt, new Date()),
      ),
    );
  const expired = () => new HttpError(400, "invalid_token", "This link has expired or was already used. Ask for a new one.");
  if (!reset) throw expired();

  const password_hash = await hash_password(body.password);
  await db.transaction(async (tx) => {
    // Claimed first: of two requests with the same link only one changes the password.
    const claimed = await tx
      .update(schema.password_resets)
      .set({ usedAt: new Date() })
      .where(and(eq(schema.password_resets.id, reset.id), isNull(schema.password_resets.usedAt)))
      .returning({ id: schema.password_resets.id });
    if (claimed.length === 0) throw expired();
    await tx.update(schema.users).set({ passwordHash: password_hash }).where(eq(schema.users.id, reset.userId));
    await void_pending_sign_ins(tx, reset.userId);
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, reset.userId));
  });
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, reset.userId));
  if (user.totpEnabledAt) return json({ signInRequired: true });
  const cookie = await create_session(user.id, password_hash);
  if (!cookie) return json({ signInRequired: true }); // the password changed again meanwhile
  return json({ user: to_public_user(user) }, { headers: { "Set-Cookie": cookie } });
}
