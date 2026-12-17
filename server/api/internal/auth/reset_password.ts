import { db, schema } from "@/server/db/client";
import { toPublicUser } from "@/server/services/auth";
import { hashPassword, hashToken } from "@/server/services/password";
import {
    resetPasswordBody,
} from "@/types/api";
import { and, eq, gt, isNull } from "drizzle-orm";
import { HttpError, json, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { createSession } from "@/server/auth/session";

/**
 * POST /auth/reset — Set a new password with a link from /auth/forgot. The link works once;
 * every existing session is signed out and this browser is signed in.
 */
export async function reset_password({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, resetPasswordBody);
  const [reset] = await db
    .select()
    .from(schema.passwordResets)
    .where(
      and(
        eq(schema.passwordResets.tokenHash, hashToken(body.token)),
        isNull(schema.passwordResets.usedAt),
        gt(schema.passwordResets.expiresAt, new Date()),
      ),
    );
  if (!reset) throw new HttpError(400, "invalid_token", "This link has expired or was already used. Ask for a new one.");

  const passwordHash = await hashPassword(body.password);
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, reset.userId));
    // This link and any other open links for the account stop working.
    await tx
      .update(schema.passwordResets)
      .set({ usedAt: new Date() })
      .where(and(eq(schema.passwordResets.userId, reset.userId), isNull(schema.passwordResets.usedAt)));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, reset.userId));
  });
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, reset.userId));
  const cookie = await createSession(user.id);
  return json({ user: toPublicUser(user) }, { headers: { "Set-Cookie": cookie } });
}
