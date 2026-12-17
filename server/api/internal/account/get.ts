import {
    type MeResponse,
} from "@/types/api";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { listUserWorkspaces } from "@/server/auth/session";

/** GET /me — Current user and the workspaces they belong to. */
export async function get_account({ user }: AuthedContext): Promise<Response> {
  const body: MeResponse = { user, workspaces: await listUserWorkspaces(user.id) };
  return json(body);
}
