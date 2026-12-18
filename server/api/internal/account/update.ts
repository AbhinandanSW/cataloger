import { db, schema } from "@/server/db/client";
import { to_public_user } from "@/server/services/auth";
import {
    update_me_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PATCH /me — Change your display name. */
export async function update_account({ req, user }: AuthedContext): Promise<Response> {
  const body = await parse_body(req, update_me_body);
  const [updated] = await db.update(schema.users).set({ name: body.name }).where(eq(schema.users.id, user.id)).returning();
  return json({ user: to_public_user(updated) });
}
