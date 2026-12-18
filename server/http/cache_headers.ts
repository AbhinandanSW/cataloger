/**
 * Cache-Control values for the public reader. Browsers and CDNs (s-maxage) may keep published
 * catalogs; drafts, team members' views and password-protected catalogs are never stored.
 */

/** Published, unversioned (manifest, archive): fresh for a minute, then served stale while it refreshes. */
export const CACHE_PUBLISHED = "public, max-age=60, s-maxage=60, stale-while-revalidate=86400";

/** Published and versioned in the URL (&v=): the content for that URL never changes. */
export const CACHE_IMMUTABLE = "public, max-age=31536000, immutable";

/** Drafts, members, password-protected catalogs. */
export const CACHE_PRIVATE = "private, no-store";
