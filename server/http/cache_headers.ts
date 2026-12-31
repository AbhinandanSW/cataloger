/**
 * Cache-Control values. Only the reader's own browser keeps anything ("private"): a shared cache
 * could go on serving a catalog after it is unpublished or gets a password.
 */

/** Published, unversioned (manifest, archive, live prices): fresh for 30 s, then refreshed in the background. */
export const CACHE_PUBLISHED = "private, max-age=30, stale-while-revalidate=300";

/** Published and versioned in the URL (&v=): the content for that URL never changes. */
export const CACHE_VERSIONED = "private, max-age=86400, immutable";

/** Stored files: the key contains an id, so a key's bytes never change. */
export const CACHE_FILE = "private, max-age=31536000, immutable";

/** Drafts, members, password-protected catalogs. */
export const CACHE_PRIVATE = "private, no-store";
