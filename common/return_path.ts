/**
 * The studio page to go back to from full-screen pages (the editor, the preview). The workspace
 * sidebar records each page it shows; the editor's back arrow returns there, so leaving the
 * editor lands where you opened it (the list, a folder, the publication's page …).
 */
const KEY = "fb_return_to";

export function remember_return_path(path: string) {
  try {
    sessionStorage.setItem(KEY, path);
  } catch {
    // Storage blocked: the back arrow falls back to the publication list.
  }
}

/** The last studio page of this workspace, else the workspace's publication list. */
export function return_path(ws: string): string {
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(KEY);
  } catch {}
  return saved && saved.startsWith(`/w/${ws}`) ? saved : `/w/${ws}`;
}
