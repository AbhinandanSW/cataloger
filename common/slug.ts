/** "Autumn Catalog 2026!" -> "autumn-catalog-2026" */
export function slugify(input: string, max_length = 80): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max_length)
    .replace(/-+$/g, "");
}

/**
 * Returns `root`, or `root-2`, `root-3`… — the first one not taken.
 * `findTaken(root)` returns the existing slugs equal to `root` or starting with `root-`
 * (one query), so this never loops over the database.
 */
export async function unique_slug(base: string, find_taken: (root: string) => Promise<string[]>): Promise<string> {
  const root = slugify(base) || "untitled";
  const taken = new Set(await find_taken(root));
  if (!taken.has(root)) return root;
  for (let n = 2; ; n++) {
    if (!taken.has(`${root}-${n}`)) return `${root}-${n}`;
  }
}
