import { existsSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { db, DB_FILE, query, schema } from "./client";

/**
 * Brings the data of earlier versions along. They kept it in an embedded Postgres (PGlite) in
 * db/ next to today's SQLite file. When the SQLite database has no users yet and that folder
 * exists, its rows are copied over once. The old folder is only read (from a temporary copy)
 * and stays where it is; delete it yourself when you no longer want it.
 */
const OLD_DIR = path.join(path.dirname(DB_FILE), "db");

/** Parents before children is not needed: foreign keys are checked at the end of the transaction. */
const SKIP = new Set(["migrations", "rate_limits", "login_challenges", "released_aliases", "sqlite_sequence"]);

type OldColumn = { table_name: string; column_name: string; data_type: string };

export async function import_old_database(): Promise<Record<string, number> | null> {
  if (!existsSync(path.join(OLD_DIR, "PG_VERSION"))) return null;
  if ((await db.select({ id: schema.users.id }).from(schema.users).limit(1)).length > 0) return null;

  const { PGlite } = await import("@electric-sql/pglite").catch(() => {
    throw new Error(`Your data from an earlier version is in ${OLD_DIR}, but the package that reads it is missing. Run "npm install" (with dev packages) and start again.`);
  });
  const copy = await mkdtemp(path.join(os.tmpdir(), "wizcatalog-import-"));
  try {
    await cp(OLD_DIR, copy, { recursive: true });
    await rm(path.join(copy, "postmaster.pid"), { force: true });
    const old = await PGlite.create(copy);
    try {
      return await copy_rows((text) => old.query(text).then((r) => r.rows as Record<string, unknown>[]));
    } finally {
      await old.close();
    }
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
}

/** How a Postgres column is read so that SQLite can store it as this app does. */
function select_column({ column_name, data_type }: OldColumn): string {
  const name = `"${column_name}"`;
  if (data_type.startsWith("timestamp")) return `round(extract(epoch from ${name}) * 1000)::float8 as ${name}`;
  if (data_type === "jsonb" || data_type === "json") return `${name}::text as ${name}`;
  if (data_type === "boolean") return `${name}::int as ${name}`;
  if (["numeric", "bigint", "real"].includes(data_type)) return `${name}::float8 as ${name}`;
  return name;
}

/** Older versions served files under /api/v1; the addresses are stored in snapshots, products and settings. */
const today = (value: unknown) => (typeof value === "string" ? value.replaceAll("/api/v1/files/", "/api/internal/files/") : (value ?? null));

async function copy_rows(old_query: (text: string) => Promise<Record<string, unknown>[]>): Promise<Record<string, number>> {
  const old_columns = (await old_query(
    "select table_name, column_name, data_type from information_schema.columns where table_schema = 'public'",
  )) as OldColumn[];
  const tables = await query<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`);
  const counts: Record<string, number> = {};

  await db.transaction(async (tx) => {
    await tx.run(sql`PRAGMA defer_foreign_keys = ON`);
    for (const { name: table } of tables) {
      if (SKIP.has(table)) continue;
      const own = new Set((await query<{ name: string }>(sql`SELECT name FROM pragma_table_info(${table})`)).map((c) => c.name));
      const shared = old_columns.filter((c) => c.table_name === table && own.has(c.column_name));
      if (shared.length === 0) continue;

      const rows = await old_query(`select ${shared.map(select_column).join(", ")} from "${table}"`);
      const columns = sql.join(shared.map((c) => sql.identifier(c.column_name)), sql`, `);
      for (const row of rows) {
        const values = sql.join(shared.map((c) => sql`${today(row[c.column_name])}`), sql`, `);
        await tx.run(sql`INSERT INTO ${sql.identifier(table)} (${columns}) VALUES (${values})`);
      }
      counts[table] = rows.length;
    }
    await fill_snapshots();
    const broken = await query<{ table: string; parent: string }>(sql`PRAGMA foreign_key_check`);
    if (broken.length) throw new Error(`The old data has rows that point nowhere (${broken[0].table} → ${broken[0].parent}); nothing was imported.`);
  });
  return counts;
}

/** Fills what snapshots hold today and did not before: cover, page count, and each page's words (from the draft page with the same image). */
async function fill_snapshots() {
  const s = schema.publication_snapshots;
  const pages = schema.publication_pages;
  for (const { id, publicationId } of await db.select({ id: s.id, publicationId: s.publicationId }).from(s)) {
    const [{ data }] = await db.select({ data: s.data }).from(s).where(sql`${s.id} = ${id}`);
    const snapshot = data as { pages: { images: { thumb: string; md: string } }[]; texts?: string[] };
    const drafts = await db.select({ keys: pages.imageKeys, text: pages.text }).from(pages).where(sql`${pages.publicationId} = ${publicationId}`);
    const text_of = new Map(drafts.flatMap((d) => (d.keys ? [[d.keys.thumb, d.text?.replace(/\s+/g, " ").trim() ?? ""]] : [])));
    // An image's address ends with its storage key, "pages/…".
    const key_of = (url: string) => url.slice(Math.max(0, url.lastIndexOf("/pages/") + 1));
    await db
      .update(s)
      .set({
        data: { ...snapshot, texts: snapshot.texts ?? snapshot.pages.map((p) => text_of.get(key_of(p.images.thumb)) ?? "") },
        cover: snapshot.pages[0]?.images.md ?? null,
        pageCount: snapshot.pages.length,
      })
      .where(sql`${s.id} = ${id}`);
  }
}
