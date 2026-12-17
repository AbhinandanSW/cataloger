import { db, schema } from "@/server/db/client";
import { hashPassword, verifyPassword } from "@/server/services/password";
import {
    changePasswordBody,
} from "@/types/api";
import { and, eq, ne } from "drizzle-orm";
import { HttpError, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { currentSessionHash } from "@/server/auth/session";

/**
 * POST /me/password — Change your password (needs the current one). Signs out every other
 * session of this account; this browser stays signed in.
 */
export async function change_password({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, changePasswordBody);
  const [row] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, user.id));
  if (!row || !(await verifyPassword(body.currentPassword, row.passwordHash))) {
    throw new HttpError(400, "wrong_password", "Your current password is not correct", { field: "currentPassword" });
  }
  const keep = currentSessionHash(req);
  const passwordHash = await hashPassword(body.newPassword);
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, user.id));
    await tx
      .delete(schema.sessions)
      .where(keep ? and(eq(schema.sessions.userId, user.id), ne(schema.sessions.tokenHash, keep)) : eq(schema.sessions.userId, user.id));
  });
  return new Response(null, { status: 204 });
}
