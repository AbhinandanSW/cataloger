import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { ViewerPage } from "@/types/api";
import type { TocEntry } from "@/types/overlay";

/**
 * Published snapshots, read once and kept in memory. A snapshot never changes after it is
 * written, so readers paging through a catalog cost no database read or JSON parsing at all.
 * SERVER ONLY.
 */

/** What publication_snapshots.data holds. `texts` is missing in snapshots made before it was added. */
export type SnapshotData = {
  draftVersion: number;
  pages: ViewerPage[];
  toc?: TocEntry[];
  /** The words on each page (same order as `pages`), for search in the reader and for search engines. */
  texts?: string[];
};

export type Snapshot = {
  id: string;
  version: number;
  pages: ViewerPage[];
  toc: TocEntry[];
  texts: string[];
  /** The same in lower case, for searching. */
  folded: string[];
  /** Every page image address in it: what the public may load (files/serve.ts). */
  images: Set<string>;
};

/** Snapshots stay in memory up to about this much JSON text in total, the most recently read ones. */
const MAX_CACHED_CHARS = 60_000_000;
type Entry = { snapshot: Promise<Snapshot | null>; chars: number };
const cached = new Map<string, Entry>();
let cached_chars = 0;

export function load_snapshot(id: string): Promise<Snapshot | null> {
  const found = cached.get(id);
  if (found) {
    cached.delete(id); // move to the end: most recently used
    cached.set(id, found);
    return found.snapshot;
  }
  const entry: Entry = { snapshot: read_snapshot(id, (chars) => remember(id, entry, chars)), chars: 0 };
  cached.set(id, entry);
  entry.snapshot.then(
    (s) => s ?? cached.delete(id),
    () => cached.delete(id),
  );
  return entry.snapshot;
}

function remember(id: string, entry: Entry, chars: number) {
  entry.chars = chars;
  cached_chars += chars;
  for (const [other, e] of cached) {
    if (cached_chars <= MAX_CACHED_CHARS) break;
    if (other === id) continue;
    cached.delete(other);
    cached_chars -= e.chars;
  }
}

async function read_snapshot(id: string, on_size: (chars: number) => void): Promise<Snapshot | null> {
  const s = schema.publication_snapshots;
  const [row] = await db.select({ version: s.version, data: s.data }).from(s).where(eq(s.id, id));
  if (!row) return null;
  const data = row.data as SnapshotData;
  const texts = data.texts ?? [];
  // A rough size (exact would mean writing the JSON out again): hotspots and words dominate.
  on_size(data.pages.reduce((n, p) => n + 600 + p.overlays.items.length * 400, 0) + texts.reduce((n, t) => n + t.length * 2, 0));
  return {
    id,
    version: row.version,
    pages: data.pages,
    toc: data.toc ?? [],
    texts,
    folded: texts.map((t) => t.toLowerCase()),
    images: new Set(data.pages.flatMap((p) => Object.values(p.images))),
  };
}
