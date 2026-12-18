import { db, schema } from "@/server/db/client";
import { new_totp_secret, otpauth_url } from "@/server/services/totp";
import {
    type TwoStepSetup,
} from "@/types/api";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { conflict, json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /me/two-step/setup — A new secret and QR code to scan. Nothing changes until /enable. */
export async function set_up_two_step({ user }: AuthedContext): Promise<Response> {
  const [row] = await db.select({ enabledAt: schema.users.totpEnabledAt }).from(schema.users).where(eq(schema.users.id, user.id));
  if (row?.enabledAt) throw conflict("Two-step login is already on. Turn it off first to move it to a new phone.");
  const secret = new_totp_secret();
  await db.update(schema.users).set({ totpSecret: secret }).where(eq(schema.users.id, user.id));
  const url = otpauth_url(secret, user.email);
  const qr_svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return json({ secret, otpauthUrl: url, qrSvg: qr_svg } satisfies TwoStepSetup);
}
