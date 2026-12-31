import { db, schema } from "@/server/db/client";
import { to_public_user } from "@/server/services/auth";
import { hash_password } from "@/server/services/password";
import {
    signup_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { conflict, json, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { client_ip, rate_limit } from "@/server/http/rate_limit";
import { create_session } from "@/server/auth/session";

/** POST /auth/signup — Create account + first session cookie. */
export async function sign_up({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, signup_body);
  await rate_limit(`signup:${client_ip(req)}`, 30, 60 * 60_000, "Too many new accounts in the last hour. Try again later.");
  const email = body.email; // trimmed + lowercased by the schema

  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (existing) throw conflict("An account with this email already exists");

  const [user] = await db
    .insert(schema.users)
    .values({ email, name: body.name, passwordHash: await hash_password(body.password) })
    .returning();

  const cookie = await create_session(user.id, user.passwordHash);
  return json({ user: to_public_user(user) }, { status: 201, headers: cookie ? { "Set-Cookie": cookie } : undefined });
}
