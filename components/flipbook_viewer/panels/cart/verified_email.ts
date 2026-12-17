/**
 * A confirmed checkout email, remembered in this browser for 2 hours so a second order skips
 * the code. Stored per publication.
 */

export type Verified = { token: string; email: string; expiresAt: string };

const storageKey = (publication_id: string) => `fb_checkout_${publication_id}`;

/** The remembered email, if it is still valid for at least another minute. */
export function readVerified(publication_id: string): Verified | null {
  try {
    const verified = JSON.parse(localStorage.getItem(storageKey(publication_id)) ?? "null") as Verified | null;
    return verified && new Date(verified.expiresAt).getTime() > Date.now() + 60_000 ? verified : null;
  } catch {
    return null;
  }
}

export function saveVerified(publication_id: string, verified: Verified | null) {
  try {
    if (verified) localStorage.setItem(storageKey(publication_id), JSON.stringify(verified));
    else localStorage.removeItem(storageKey(publication_id));
  } catch {
    // Private mode or storage full: the reader confirms by code next time.
  }
}
