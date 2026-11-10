import { connection } from "next/server";
import { dispatch } from "@/api";

/**
 * Single Next.js entry for the whole backend. Every request under /api/v1/*
 * is handed to api/routes.ts, which calls the matching api/<area>/handler.ts.
 */
async function handle(req: Request) {
  await connection(); // never prerender API responses
  return dispatch(req);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
