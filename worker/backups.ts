import { mkdir, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { back_up_database, DB_FILE } from "@/server/db/client";

/**
 * A copy of the database once a day in backups/ next to it; the last BACKUPS_KEPT are kept.
 * To restore one: stop the app, copy it over the database file and delete the -wal and -shm
 * files next to that. Uploaded files (STORAGE_DIR) are not in here. BACKUPS=off turns it off.
 */
const BACKUPS_KEPT = 7;
const DIR = path.join(path.dirname(DB_FILE), "backups");
const NAME = path.basename(DB_FILE, path.extname(DB_FILE));

export async function back_up_daily(now = new Date()): Promise<string | null> {
  if (process.env.BACKUPS === "off") return null;
  await mkdir(DIR, { recursive: true });
  const file = `${NAME}-${now.toISOString().slice(0, 10)}.db`;
  const mine = (await readdir(DIR)).filter((n) => n.startsWith(`${NAME}-`) && n.endsWith(".db")).sort();
  if (mine.includes(file)) return null;
  const partial = path.join(DIR, `${file}.part`);
  await rm(partial, { force: true });
  await back_up_database(partial);
  await rename(partial, path.join(DIR, file));
  const old = mine.slice(0, Math.max(0, mine.length + 1 - BACKUPS_KEPT));
  await Promise.all(old.map((n) => rm(path.join(DIR, n), { force: true })));
  return file;
}
