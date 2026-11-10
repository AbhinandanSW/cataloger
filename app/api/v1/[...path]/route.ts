import { connection } from "next/server";
import { dispatch } from "@/server";

/**
 * Single Next.js entry for the whole backend. Every request under /api/v1/*
 * is handed to server/routes.ts, which calls the matching server/<area>/handler.ts.
 */
/** Seconds a call may run on Vercel (uploads and image processing can be slow on free plans). */
export const maxDuration = 60;

async function handle(req: Request) {
  await connection(); // never prerender API responses
  return dispatch(req);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
