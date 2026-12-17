import Link from "next/link";
import type { FolderNode } from "@/types/api";

/** The folder's own subfolders, above its publications. */
export function Subfolders({ ws, folders }: { ws: string; folders: FolderNode[] }) {
  return (
    <section aria-label="Subfolders" className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5">
      {folders.map((folder) => (
        <Link
          key={folder.id}
          href={`/w/${ws}/folders/${folder.id}`}
          className="flex items-center gap-2.5 rounded-md border border-line bg-surface px-3 py-2.5 text-ink no-underline hover:border-accent"
        >
          <span aria-hidden="true" className="h-3.5 w-[18px] rounded-[2px_3px_3px_3px] border border-accent bg-accent-soft" />
          <span>{folder.name}</span>
          <small className="ml-auto tabular-nums text-muted">{folder.publicationCount}</small>
        </Link>
      ))}
    </section>
  );
}
