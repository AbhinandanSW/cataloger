import { db, schema } from "@/server/db/client";
import { wrongCode } from "@/server/services/auth";
import { sendMail } from "@/server/services/mail";
import { hashToken } from "@/server/services/password";
import { matchTotp, newRecoveryCodes, normalizeRecoveryCode } from "@/server/services/totp";
import {
    enableTwoStepBody,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { HttpError, conflict, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /me/two-step/enable — Confirms the app works with one code; returns recovery codes once. */
export async function enable_two_step({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, enableTwoStepBody);
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!row) throw new HttpError(401, "unauthorized", "Sign in again");
  if (row.totpEnabledAt) throw conflict("Two-step login is already on.");
  if (!row.totpSecret) throw new HttpError(400, "no_setup", "Start the setup first.");
  const step = matchTotp(row.totpSecret, body.code);
  if (step == null) throw wrongCode();
  const codes = newRecoveryCodes();
  await db
    .update(schema.users)
    .set({ totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: codes.map((x) => hashToken(normalizeRecoveryCode(x))) })
    .where(eq(schema.users.id, user.id));
  await sendMail({
    to: row.email,
    subject: "Two-step login is on",
    text: `Hi ${row.name},\n\nTwo-step login is now on for your Catorella account. Signing in will ask for a code from your authenticator app.\n\nIf this was not you, reset your password right away and contact your workspace owner.\n`,
  }).catch((err) => console.error("[auth] two-step email", err));
  return json({ recoveryCodes: codes });
}
