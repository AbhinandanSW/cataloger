import { db, schema } from "@/server/db/client";
import { toPublicUser } from "@/server/services/auth";
import { hashPassword } from "@/server/services/password";
import {
    signupBody,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { conflict, json, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { createSession } from "@/server/auth/session";

/** POST /auth/signup — Create account + first session cookie. */
export async function sign_up({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, signupBody);
  const email = body.email; // trimmed + lowercased by the schema

  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (existing) throw conflict("An account with this email already exists");

  const [user] = await db
    .insert(schema.users)
    .values({ email, name: body.name, passwordHash: await hashPassword(body.password) })
    .returning();

  const cookie = await createSession(user.id);
  return json({ user: toPublicUser(user) }, { status: 201, headers: { "Set-Cookie": cookie } });
}
