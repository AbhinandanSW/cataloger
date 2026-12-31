import { connection } from "next/server";
import { dispatch_internal } from "@/server/api";

/** Every /api/internal/* request goes to server/api/internal/routes.ts. */

/** Seconds a call may run on hosts that limit it (uploads and report building can be slow). */
export const maxDuration = 60;

async function handle(req: Request) {
  await connection(); // never prerender API responses
  return dispatch_internal(req);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
