import { connection } from "next/server";
import { dispatch_external } from "@/server/api";

/** Every /api/v1/* request (the external API, API keys) goes to server/api/external/routes.ts. */

export const maxDuration = 60;

async function handle(req: Request) {
  await connection(); // never prerender API responses
  return dispatch_external(req);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
