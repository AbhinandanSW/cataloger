import { connection } from "next/server";
import { load_public_catalog } from "@/server/services/seo";

/** Most characters of page text put in the HTML. */
const MAX_TEXT = 100_000;

/** Pages until `max` characters in total; the last one is cut short. */
function limit_text(pages: { pageNumber: number; text: string }[], max: number) {
  const kept: typeof pages = [];
  let left = max;
  for (const page of pages) {
    if (left <= 0) break;
    kept.push({ pageNumber: page.pageNumber, text: page.text.slice(0, left) });
    left -= page.text.length;
  }
  return kept;
}

/**
 * The catalog's text, page by page, visually hidden: what screen readers and search engines read,
 * since the reader shows pages as images.
 */
export async function CatalogText({ workspace, slug }: { workspace: string; slug: string }) {
  // Read from the database per request, never while prerendering.
  await connection();
  const catalog = await load_public_catalog(workspace, slug);
  if (!catalog || catalog.pages.length === 0) return null;

  return (
    <article aria-label={`Text of ${catalog.name}`} className="sr-only">
      <h1>{catalog.name}</h1>
      <p>By {catalog.workspaceName}</p>
      {limit_text(catalog.pages, MAX_TEXT).map((page) => (
        <section key={page.pageNumber}>
          <h2>
            <a href={`?page=${page.pageNumber}`}>Page {page.pageNumber}</a>
          </h2>
          <p>{page.text}</p>
        </section>
      ))}
    </article>
  );
}
