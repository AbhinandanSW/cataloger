import { db, schema } from "@/server/db/client";
import { begin_attempt } from "@/server/http/rate_limit";
import { wrong_code } from "@/server/services/auth";
import { send_mail } from "@/server/services/mail";
import { hash_token } from "@/server/services/password";
import { match_totp, new_recovery_codes, normalize_recovery_code } from "@/server/services/totp";
import {
    enable_two_step_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { HttpError, conflict, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /me/two-step/enable — Confirms the app works with one code; returns recovery codes once. */
export async function enable_two_step({ req, user }: AuthedContext): Promise<Response> {
  const body = await parse_body(req, enable_two_step_body);
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!row) throw new HttpError(401, "unauthorized", "Sign in again");
  if (row.totpEnabledAt) throw conflict("Two-step login is already on.");
  if (!row.totpSecret) throw new HttpError(400, "no_setup", "Start the setup first.");
  const attempt = await begin_attempt(`two-step:${user.id}`, 15, 15 * 60_000, "Too many wrong codes. Wait 15 minutes and try again.");
  const step = match_totp(row.totpSecret, body.code);
  if (step == null) throw wrong_code();
  await attempt.release();
  const codes = new_recovery_codes();
  await db
    .update(schema.users)
    .set({ totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: codes.map((x) => hash_token(normalize_recovery_code(x))) })
    .where(eq(schema.users.id, user.id));
  await send_mail({
    to: row.email,
    subject: "Two-step login is on",
    text: `Hi ${row.name},\n\nTwo-step login is now on for your WizCatalog account. Signing in will ask for a code from your authenticator app.\n\nIf this was not you, reset your password right away and contact your workspace owner.\n`,
  }).catch((err) => console.error("[auth] two-step email", err));
  return json({ recoveryCodes: codes });
}
