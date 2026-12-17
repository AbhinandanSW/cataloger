import { db, schema } from "@/server/db/client";
import {
    type TwoStepStatus,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /me/two-step — Whether two-step login is on. */
export async function get_two_step_status({ user }: AuthedContext): Promise<Response> {
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  return json({ enabled: !!row?.totpEnabledAt, recoveryCodesLeft: row?.recoveryCodes?.length ?? 0 } satisfies TwoStepStatus);
}
