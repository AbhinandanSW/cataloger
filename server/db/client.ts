import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { backup, DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import type { SQL, SQLWrapper } from "drizzle-orm";
import { SQLiteAsyncDialect } from "drizzle-orm/sqlite-core";
import { drizzle, type SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";
import * as schema from "./schema";

/**
 * SQLite in one local file (DB_FILE, default local/app.db), through Node's built-in driver:
 * nothing to install and no server to run.
 *
 *  - Two connections in WAL mode. Reads outside a transaction use a read-only one, which sees
 *    the last committed state and never waits. Writes and transactions use the other, one at a
 *    time: a transaction holds it until it commits, later writes queue behind it.
 *  - The file belongs to ONE process (a lock file guards it), so the worker runs inside the
 *    Next.js server (instrumentation.ts).
 *
 * Atomic multi-statement writes: `db.transaction(async (tx) => { ... })`. Everything awaited
 * inside the callback is part of the transaction, whether it is built on `tx` or on `db`.
 * Keep slow work (files, hashing, network) out of it: other writes wait. SERVER ONLY.
 */

export { schema };

export type Db = SqliteRemoteDatabase<typeof schema>;
/** `db` itself or a transaction (`tx`): both build and run queries the same way. */
export type Executor = Pick<Db, "select" | "selectDistinct" | "insert" | "update" | "delete" | "run">;

export const DB_FILE = process.env.DB_FILE
  ? path.resolve(/*turbopackIgnore: true*/ process.env.DB_FILE)
  : path.join(/*turbopackIgnore: true*/ process.cwd(), "local", "app.db");
/** Where the data lives, for log lines. */
export const DB_LABEL = `sqlite ${DB_FILE}`;

type Method = "run" | "all" | "get" | "values";
type Transaction = { open: boolean; depth: number };
type Handles = { writer: Connection; reader: Connection; db: Db; close: () => void };
type Shared = {
  handles?: Handles;
  transaction: AsyncLocalStorage<Transaction>;
  /** The end of the write queue: settles when every earlier write or transaction is finished. */
  last_write: Promise<unknown>;
  writes_waiting: number;
};

/**
 * One state per process, on globalThis: Next.js bundles the API routes and instrumentation.ts
 * (the worker) separately, so this module exists more than once, and hot reloads make more
 * copies. They must all share the two connections and, above all, the one write queue.
 */
const shared = ((globalThis as unknown as { __wizcatalog_db?: Shared }).__wizcatalog_db ??= {
  transaction: new AsyncLocalStorage<Transaction>(),
  last_write: Promise.resolve(),
  writes_waiting: 0,
});

/** One SQLite connection with its prepared statements, kept for reuse (most recently used last). */
class Connection {
  readonly raw: DatabaseSync;
  private statements = new Map<string, StatementSync>();

  constructor(file: string, read_only: boolean) {
    this.raw = new DatabaseSync(file, { readOnly: read_only, timeout: 5000 });
    if (!read_only) this.raw.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
    // 64 MB page cache, reads through a memory map, sorting in memory.
    this.raw.exec("PRAGMA cache_size = -65536; PRAGMA mmap_size = 268435456; PRAGMA temp_store = MEMORY; PRAGMA trusted_schema = OFF;");
    // Lower case for every alphabet (SQLite's own LIKE only folds A-Z); see contains_text.
    this.raw.function("fold", { deterministic: true }, (v) => (typeof v === "string" ? v.toLowerCase() : null));
  }

  private statement(sql: string, arrays: boolean): StatementSync {
    const key = arrays ? sql : `o:${sql}`;
    let found = this.statements.get(key);
    if (found) this.statements.delete(key);
    else {
      found = this.raw.prepare(sql);
      found.setReturnArrays(arrays);
      if (this.statements.size >= 400) this.statements.delete(this.statements.keys().next().value!);
    }
    this.statements.set(key, found);
    return found;
  }

  rows(sql: string, params: unknown[], arrays: boolean): unknown[] {
    return this.statement(sql, arrays).all(...params.map(to_sqlite)) as unknown[];
  }
}

function to_sqlite(v: unknown): SQLInputValue {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Date) return v.getTime();
  return v as SQLInputValue;
}

const open_transaction = () => {
  const tx = shared.transaction.getStore();
  return tx?.open ? tx : null; // work that outlives its transaction is on its own again
};

function exclusive<T>(work: () => Promise<T> | T): Promise<T> {
  shared.writes_waiting++;
  const mine = shared.last_write.then(work).finally(() => shared.writes_waiting--);
  shared.last_write = mine.catch(() => undefined);
  return mine;
}

const READS = /^\s*(select|values)\b/i;

/** Runs one statement on the right connection. */
async function execute(sql: string, params: unknown[], arrays: boolean): Promise<unknown[]> {
  const h = handles();
  if (open_transaction()) return h.writer.rows(sql, params, arrays);
  if (READS.test(sql)) return h.reader.rows(sql, params, arrays);
  if (shared.writes_waiting === 0) return h.writer.rows(sql, params, arrays);
  return exclusive(() => h.writer.rows(sql, params, arrays));
}

async function run_transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
  const outer = open_transaction();
  if (outer) {
    // Nested: a savepoint, so only the inner part is undone when it throws.
    const { raw } = handles().writer;
    const name = `sp_${++outer.depth}`;
    raw.exec(`SAVEPOINT ${name}`);
    try {
      const result = await work(db);
      raw.exec(`RELEASE ${name}`);
      return result;
    } catch (err) {
      raw.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
      throw err;
    }
  }
  return exclusive(async () => {
    const { raw } = handles().writer;
    const tx: Transaction = { open: true, depth: 0 };
    raw.exec("BEGIN IMMEDIATE");
    try {
      const result = await shared.transaction.run(tx, () => work(db));
      raw.exec("COMMIT");
      return result;
    } catch (err) {
      if (raw.isTransaction) raw.exec("ROLLBACK");
      throw err;
    } finally {
      tx.open = false;
    }
  });
}

function create_handles(): Handles {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    // next build renders pages in several processes; none of them may need the database.
    throw new Error("The database is not opened during `next build`.");
  }
  mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const release = lock_file();
  const writer = new Connection(DB_FILE, false);
  const reader = new Connection(DB_FILE, true);

  const real = drizzle(
    async (sql: string, params: unknown[], method: Method) => {
      const rows = await execute(sql, params, true);
      return { rows: (method === "get" ? rows[0] : rows) as never };
    },
    { schema },
  );
  real.transaction = run_transaction as never;

  return {
    writer,
    reader,
    db: real,
    close: () => {
      reader.raw.close();
      writer.raw.exec("PRAGMA optimize");
      writer.raw.close(); // also folds the write-ahead log back into the file
      release();
    },
  };
}

/**
 * The database belongs to one process at a time: two servers on one file would run every
 * scheduled job twice and each take the other's running jobs for crashed ones. A lock file next
 * to it records the owner's process id; another process refuses to start while that one lives.
 */
function lock_file(): () => void {
  const file = `${DB_FILE}.lock`;
  if (existsSync(file)) {
    const owner = Number(readFileSync(file, "utf8").trim());
    if (owner && owner !== process.pid && is_alive(owner)) {
      throw new Error(
        `The local database (${DB_FILE}) is open in another process (pid ${owner}), probably another \`npm run dev\` or \`npm start\` ` +
          `(check other terminal windows). Stop it first (Ctrl+C there).`,
      );
    }
  }
  writeFileSync(file, String(process.pid));
  const release = () => {
    try {
      if (readFileSync(file, "utf8").trim() === String(process.pid)) unlinkSync(file);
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

// Opened on first use, so importing this module (e.g. while Next.js collects page data) opens nothing.
const handles = () => (shared.handles ??= create_handles());

export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = handles().db;
    const value = Reflect.get(real, prop, real) as unknown;
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});

/** Closes the database (scripts and tests), after any write still under way. */
export async function close_db() {
  await shared.last_write;
  const open = shared.handles;
  if (!open) return;
  shared.handles = undefined;
  open.close();
}

const dialect = new SQLiteAsyncDialect();

/** Rows of a raw statement as objects keyed by column name. Inside a transaction it is part of it. */
export async function query<T>(statement: SQL): Promise<T[]> {
  const { sql, params } = dialect.sqlToQuery(statement);
  return (await execute(sql, params, false)) as T[];
}

/** Runs a script of several statements (migrations). */
export function execute_script(script: string) {
  handles().writer.raw.exec(script);
}

/**
 * Runs query builders that were prepared in advance (e.g. a list built in a loop) inside ONE
 * transaction, in order. Use db.transaction directly when you need results.
 */
export async function atomic(statements: SQLWrapper[]): Promise<void> {
  if (statements.length === 0) return;
  await db.transaction(async (tx) => {
    for (const statement of statements) await tx.run(statement.getSQL());
  });
}

/** Writes a consistent copy of the database to `file` while it is in use, a few pages at a time. */
export async function back_up_database(file: string): Promise<void> {
  await backup(handles().reader.raw, file, { rate: 500 });
}
