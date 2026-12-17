import { db, schema } from "@/server/db/client";
import { sendMail } from "@/server/services/mail";
import { verifyPassword } from "@/server/services/password";
import {
    disableTwoStepBody,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { HttpError, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /me/two-step/disable — Turns two-step login off (needs the password). */
export async function disable_two_step({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, disableTwoStepBody);
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!row || !(await verifyPassword(body.password, row.passwordHash))) {
    throw new HttpError(400, "wrong_password", "Your password is not correct", { field: "password" });
  }
  await db
    .update(schema.users)
    .set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: null })
    .where(eq(schema.users.id, user.id));
  if (row.totpEnabledAt) {
    await sendMail({
      to: row.email,
      subject: "Two-step login is off",
      text: `Hi ${row.name},\n\nTwo-step login was turned off for your Catorella account. Signing in now needs only your password.\n\nIf this was not you, reset your password right away.\n`,
    }).catch((err) => console.error("[auth] two-step email", err));
  }
  return new Response(null, { status: 204 });
}
