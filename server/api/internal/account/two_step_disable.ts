import { db, schema } from "@/server/db/client";
import { send_mail } from "@/server/services/mail";
import { check_second_factor, confirm_password, wrong_code } from "@/server/services/auth";
import { begin_attempt } from "@/server/http/rate_limit";
import {
    disable_two_step_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /me/two-step/disable — Turns two-step login off (needs the password and a code or recovery code). */
export async function disable_two_step({ req, user }: AuthedContext): Promise<Response> {
  const body = await parse_body(req, disable_two_step_body);
  const row = await confirm_password(user.id, body.password);
  if (row.totpEnabledAt) {
    const attempt = await begin_attempt(`two-step:${user.id}`, 15, 15 * 60_000, "Too many wrong codes. Wait 15 minutes and try again.");
    if (!(await check_second_factor(row, body.code))) throw wrong_code();
    await attempt.release();
  }
  await db
    .update(schema.users)
    .set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: null })
    .where(eq(schema.users.id, user.id));
  if (row.totpEnabledAt) {
    await send_mail({
      to: row.email,
      subject: "Two-step login is off",
      text: `Hi ${row.name},\n\nTwo-step login was turned off for your WizCatalog account. Signing in now needs only your password.\n\nIf this was not you, reset your password right away.\n`,
    }).catch((err) => console.error("[auth] two-step email", err));
  }
  return new Response(null, { status: 204 });
}
