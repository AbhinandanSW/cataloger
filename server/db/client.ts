import path from "node:path";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { SQL, SQLWrapper } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Postgres, two ways:
 *
 *  - DATABASE_URL set (Supabase, Cloud SQL, RDS, any Postgres): postgres.js connection pool.
 *    The website and the worker are separate processes sharing the database.
 *  - Not set: embedded Postgres (PGlite, WebAssembly) in local/db, so local development
 *    needs nothing installed. PGlite belongs to ONE process, so in this mode the worker runs
 *    inside the Next.js server (instrumentation.ts) instead of as its own process.
 *    PGLITE_DIR="memory://" keeps it in memory (tests).
 *
 * Atomic multi-statement writes: `db.transaction(async (tx) => { ... })`, building every
 * query on `tx`. Helpers that write take an `Executor` (db or tx) for that reason.
 */

export { schema };

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
/** `db` itself or a transaction (`tx`): both build and run queries the same way. */
export type Executor = Db;

export const DATABASE_URL = process.env.DATABASE_URL;
export const PGLITE_DIR = process.env.PGLITE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "local", "db");
/** Where the data lives, for log lines (never prints a password). */
export const DB_LABEL = DATABASE_URL ? DATABASE_URL.replace(/\/\/[^@]*@/, "//***@") : `embedded ${PGLITE_DIR}`;

type Handles = { db: Db; close: () => Promise<void> };

function create_handles(): Handles {
  if (DATABASE_URL) {
    const url = new URL(DATABASE_URL);
    // Serverless (Vercel) runs many short-lived copies of the app, each with its own pool: keep
    // each pool small and let idle connections go, or the database's connection limit (Supabase
    // session pooler: about 15) fills up and requests wait until they time out.
    const serverless = !!process.env.VERCEL;
    const client = postgres(DATABASE_URL, {
      max: Number(process.env.DATABASE_POOL_MAX ?? (serverless ? 3 : 10)),
      idle_timeout: serverless ? 5 : 30, // seconds an unused connection stays open
      max_lifetime: 60 * 30,
      connect_timeout: 10, // fail with a clear error instead of waiting for a free connection
      // Supabase's transaction pooler (port 6543) does not support prepared statements.
      prepare: process.env.DATABASE_PREPARE ? process.env.DATABASE_PREPARE !== "false" : url.port !== "6543",
      // Managed Postgres needs TLS; local servers usually do not offer it.
      ssl: /^(localhost|127\.0\.0\.1|::1)$/.test(url.hostname) ? false : "require",
      onnotice: () => {},
    });
    return { db: drizzlePostgres(client, { schema }) as unknown as Db, close: () => client.end({ timeout: 5 }) };
  }

  if (process.env.NEXT_PHASE === "phase-production-build") {
    // next build runs several worker processes; opening one embedded database from all of them
    // corrupts it. Pages must not query the database while building.
    throw new Error("The embedded database is not opened during `next build`. Set DATABASE_URL to build against Postgres.");
  }
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Add Supabase's transaction pooler connection string in Vercel > Settings > Environment Variables, then redeploy.");
  }
  if (PGLITE_DIR.startsWith("memory://")) {
    const client = new PGlite(PGLITE_DIR);
    return { db: drizzlePglite(client, { schema }) as unknown as Db, close: () => client.close() };
  }
  mkdirSync(PGLITE_DIR, { recursive: true });
  const release = lock_embedded_db();
  const client = new PGlite(PGLITE_DIR);
  return {
    db: drizzlePglite(client, { schema }) as unknown as Db,
    close: async () => {
      await client.close();
      release();
    },
  };
}

/**
 * The embedded database belongs to one process at a time; a second process writing to the
 * same folder corrupts it. A lock file next to the folder records the owner's process id, and
 * another process refuses to open the database while that process is alive.
 */
function lock_embedded_db(): () => void {
  const lock_file = `${PGLITE_DIR}.lock`;
  if (existsSync(lock_file)) {
    const owner = Number(readFileSync(lock_file, "utf8").trim());
    if (owner && owner !== process.pid && is_alive(owner)) {
      throw new Error(
        `The local database (${PGLITE_DIR}) is open in another process (pid ${owner}), probably another \`npm run dev\` or \`npm run demo\` ` +
          `(check other terminal windows). Stop it first (Ctrl+C there); two programs using it at once corrupt it.`,
      );
    }
  }
  writeFileSync(lock_file, String(process.pid));
  const release = () => {
    try {
      if (readFileSync(lock_file, "utf8").trim() === String(process.pid)) unlinkSync(lock_file);
    } catch {
      // already gone
    }
  };
  process.once("exit", release);
  return release;
}

function is_alive(pid: number) {
  try {
    process.kill(pid, 0); // signal 0 only checks that the process exists
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

// One client per process, kept across Next.js hot reloads in development. Opened on first use,
// so importing this module (e.g. while Next.js collects page data) never opens a database.
const global_for_db = globalThis as unknown as { __dbHandles?: Handles };
const handles = () => (global_for_db.__dbHandles ??= create_handles());

export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = handles().db;
    const value = Reflect.get(real, prop, real) as unknown;
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});

/** Closes the connection (scripts and tests). */
export async function close_db() {
  const open = global_for_db.__dbHandles;
  if (!open) return;
  delete global_for_db.__dbHandles;
  await open.close();
}

/** Rows of a raw `db.execute(sql)` (postgres.js returns an array, PGlite an object with rows). */
export async function query<T>(executor: Executor, statement: SQL): Promise<T[]> {
  const result = (await executor.execute(statement)) as unknown as T[] | { rows: T[] };
  return Array.isArray(result) ? result : result.rows;
}

/**
 * Runs query builders that were prepared in advance (e.g. a list built in a loop) inside ONE
 * transaction, in order. Each builder renders its own SQL and parameters (getSQL), so it runs
 * on the transaction's connection. Use db.transaction directly when you need results.
 */
export async function atomic(statements: SQLWrapper[]): Promise<void> {
  if (statements.length === 0) return;
  await db.transaction(async (tx) => {
    for (const statement of statements) await tx.execute(statement.getSQL());
  });
}
