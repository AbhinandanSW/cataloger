import { db, schema } from "@/server/db/client";
import { confirm_password, void_pending_sign_ins } from "@/server/services/auth";
import { hash_password } from "@/server/services/password";
import {
    change_password_body,
} from "@/types/api";
import { and, eq, ne } from "drizzle-orm";
import { HttpError, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { current_session_hash } from "@/server/auth/session";

/**
 * POST /me/password — Change your password (needs the current one). Signs out every other
 * session of this account; this browser stays signed in.
 */
export async function change_password({ req, user }: AuthedContext): Promise<Response> {
  const body = await parse_body(req, change_password_body);
  const row = await confirm_password(user.id, body.currentPassword, "currentPassword");
  const keep = current_session_hash(req);
  const password_hash = await hash_password(body.newPassword);
  await db.transaction(async (tx) => {
    // Only over the hash that was just checked: a reset that landed meanwhile wins.
    const changed = await tx
      .update(schema.users)
      .set({ passwordHash: password_hash })
      .where(and(eq(schema.users.id, user.id), eq(schema.users.passwordHash, row.passwordHash)))
      .returning({ id: schema.users.id });
    if (changed.length === 0) {
      throw new HttpError(409, "password_changed", "Your password was just changed elsewhere. Sign in again.");
    }
    await void_pending_sign_ins(tx, user.id);
    await tx
      .delete(schema.sessions)
      .where(keep ? and(eq(schema.sessions.userId, user.id), ne(schema.sessions.tokenHash, keep)) : eq(schema.sessions.userId, user.id));
  });
  return new Response(null, { status: 204 });
}
