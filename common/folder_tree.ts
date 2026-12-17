import type { FolderNode } from "@/types/api";

type FlatFolder = { id: string; name: string; parentId: string | null; position: number };

/** Builds a nested tree from flat folder rows, sorted by position then name. */
export function buildFolderTree(rows: FlatFolder[], counts: Record<string, number> = {}): FolderNode[] {
  const nodes = new Map<string, FolderNode>();
  for (const r of rows) {
    nodes.set(r.id, { ...r, publicationCount: counts[r.id] ?? 0, children: [] });
  }
  const roots: FolderNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  const sort = (list: FolderNode[]) => {
    list.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
    list.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

/** True if `candidateId` is `folderId` itself or one of its descendants. */
export function isSelfOrDescendant(rows: FlatFolder[], folderId: string, candidateId: string): boolean {
  const parentOf = new Map(rows.map((r) => [r.id, r.parentId]));
  let current: string | null | undefined = candidateId;
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    if (current === folderId) return true;
    seen.add(current);
    current = parentOf.get(current);
  }
  return false;
}

/** Depth-first list for <select> menus: [{ id, name, depth }]. */
export function flattenFolders(tree: FolderNode[], depth = 0): { id: string; name: string; depth: number }[] {
  return tree.flatMap((n) => [{ id: n.id, name: n.name, depth }, ...flattenFolders(n.children, depth + 1)]);
}

/** Options for a folder picker: "No folder" first, then the tree indented by depth. */
export function folderOptions(tree: FolderNode[]) {
  return [
    { value: "", label: "No folder" },
    ...flattenFolders(tree).map((f) => ({ value: f.id, label: f.name, depth: f.depth })),
  ];
}

/** Path from root to the given folder, e.g. [Catalogs 2026, Autumn]. */
export function folderPath(tree: FolderNode[], folderId: string): FolderNode[] {
  for (const node of tree) {
    if (node.id === folderId) return [node];
    const sub = folderPath(node.children, folderId);
    if (sub.length) return [node, ...sub];
  }
  return [];
}
