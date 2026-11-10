import path from "node:path";
import { mkdirSync } from "node:fs";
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
 *  - Not set: embedded Postgres (PGlite, WebAssembly) in data/pglite, so local development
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
export const PGLITE_DIR = process.env.PGLITE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "pglite");
/** Where the data lives, for log lines (never prints a password). */
export const DB_LABEL = DATABASE_URL ? DATABASE_URL.replace(/\/\/[^@]*@/, "//***@") : `embedded ${PGLITE_DIR}`;

type Handles = { db: Db; close: () => Promise<void> };

function createHandles(): Handles {
  if (DATABASE_URL) {
    const url = new URL(DATABASE_URL);
    const client = postgres(DATABASE_URL, {
      max: Number(process.env.DATABASE_POOL_MAX ?? 10),
      // Supabase's transaction pooler (port 6543) does not support prepared statements.
      prepare: process.env.DATABASE_PREPARE ? process.env.DATABASE_PREPARE !== "false" : url.port !== "6543",
      // Managed Postgres needs TLS; local servers usually do not offer it.
      ssl: /^(localhost|127\.0\.0\.1|::1)$/.test(url.hostname) ? false : "require",
      onnotice: () => {},
    });
    return { db: drizzlePostgres(client, { schema }) as unknown as Db, close: () => client.end({ timeout: 5 }) };
  }

  if (!PGLITE_DIR.startsWith("memory://")) mkdirSync(PGLITE_DIR, { recursive: true });
  const client = new PGlite(PGLITE_DIR);
  return { db: drizzlePglite(client, { schema }) as unknown as Db, close: () => client.close() };
}

// One client per process, kept across Next.js hot reloads in development.
const globalForDb = globalThis as unknown as { __dbHandles?: Handles };
const handles = globalForDb.__dbHandles ?? createHandles();
globalForDb.__dbHandles = handles;

export const db: Db = handles.db;

/** Closes the connection (scripts and tests). */
export async function closeDb() {
  await handles.close();
  delete globalForDb.__dbHandles;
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
