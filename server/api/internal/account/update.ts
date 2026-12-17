import { db, schema } from "@/server/db/client";
import { toPublicUser } from "@/server/services/auth";
import {
    updateMeBody,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PATCH /me — Change your display name. */
export async function update_account({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, updateMeBody);
  const [updated] = await db.update(schema.users).set({ name: body.name }).where(eq(schema.users.id, user.id)).returning();
  return json({ user: toPublicUser(updated) });
}
