import { describe, expect, it } from "vitest";
import { slugify, uniqueSlug } from "@/common/slug";
import { normalizeRect, rectFromPoints, toSpreads } from "@/common/geometry";
import { buildFolderTree, folderPath, isSelfOrDescendant } from "@/common/folder_tree";
import { safeNext } from "@/hooks/queries/use_auth";
import { pageOverlaysSchema } from "@/types/overlay";
import { clickSelect, moveIds } from "@/common/page_order";

describe("slug", () => {
  it("slugifies names", () => {
    expect(slugify("Autumn Catalog 2026!")).toBe("autumn-catalog-2026");
    expect(slugify("Crème Brûlée & Co")).toBe("creme-brulee-co");
    expect(slugify("---")).toBe("");
  });

  it("finds the next free slug", async () => {
    expect(await uniqueSlug("Book", async () => ["book", "book-2"])).toBe("book-3");
    expect(await uniqueSlug("Book", async () => [])).toBe("book");
  });
});

describe("geometry", () => {
  it("groups pages into spreads", () => {
    expect(toSpreads(5, "booklet")).toEqual([[1], [2, 3], [4, 5]]);
    expect(toSpreads(4, "booklet")).toEqual([[1], [2, 3], [4]]);
    expect(toSpreads(3, "single")).toEqual([[1], [2], [3]]);
  });

  it("keeps rects inside the page", () => {
    expect(rectFromPoints(0.9, 0.9, 0.5, 0.6)).toMatchObject({ x: 0.5, y: 0.6 });
    const r = normalizeRect({ kind: "rect", x: 0.95, y: 0, w: 0.2, h: 0.1 });
    expect(r.x + r.w).toBeLessThanOrEqual(1);
  });
});

describe("folder tree", () => {
  const rows = [
    { id: "a", name: "A", parentId: null, position: 1 },
    { id: "b", name: "B", parentId: null, position: 0 },
    { id: "a1", name: "A1", parentId: "a", position: 0 },
  ];

  it("nests and sorts", () => {
    const tree = buildFolderTree(rows, { a1: 3 });
    expect(tree.map((n) => n.id)).toEqual(["b", "a"]);
    expect(tree[1].children[0]).toMatchObject({ id: "a1", publicationCount: 3 });
    expect(folderPath(tree, "a1").map((n) => n.name)).toEqual(["A", "A1"]);
  });

  it("detects cycles", () => {
    expect(isSelfOrDescendant(rows, "a", "a1")).toBe(true);
    expect(isSelfOrDescendant(rows, "a", "b")).toBe(false);
  });
});

describe("safeNext", () => {
  it("only allows same-site paths", () => {
    expect(safeNext("/w/acme")).toBe("/w/acme");
    expect(safeNext("//evil.com")).toBeNull();
    expect(safeNext("https://evil.com")).toBeNull();
    expect(safeNext("/\\evil.com")).toBeNull();
  });
});

describe("overlay schema", () => {
  it("accepts a product hotspot and rejects out-of-page coordinates", () => {
    const ok = pageOverlaysSchema.safeParse({
      schemaVersion: 1,
      items: [{ id: "h1", shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.3, h: 0.2 }, action: { type: "product", skus: ["KT-1"] } }],
    });
    expect(ok.success).toBe(true);
    const bad = pageOverlaysSchema.safeParse({
      schemaVersion: 1,
      items: [{ id: "h1", shape: { kind: "rect", x: 1.4, y: 0, w: 0.1, h: 0.1 }, action: { type: "page", page: 2 } }],
    });
    expect(bad.success).toBe(false);
  });
});

describe("page manager helpers", () => {
  const order = ["a", "b", "c", "d", "e"];
  it("moves several pages to a gap, keeping their order", () => {
    expect(moveIds(order, new Set(["b", "d"]), 0)).toEqual(["b", "d", "a", "c", "e"]);
    expect(moveIds(order, new Set(["a", "c"]), 5)).toEqual(["b", "d", "e", "a", "c"]);
    expect(moveIds(order, new Set(["a", "b"]), 4)).toEqual(["c", "d", "a", "b", "e"]);
    expect(moveIds(order, new Set(["c"]), 3)).toEqual(order); // dropped right where it was
  });
  it("selects like a file manager", () => {
    let s = clickSelect(order, new Set(), null, "b", { toggle: false, range: false });
    s = clickSelect(order, s.selected, s.anchor, "d", { toggle: false, range: true });
    expect([...s.selected]).toEqual(["b", "c", "d"]);
    s = clickSelect(order, s.selected, s.anchor, "c", { toggle: true, range: false });
    expect([...s.selected].sort()).toEqual(["b", "d"]);
  });
});
