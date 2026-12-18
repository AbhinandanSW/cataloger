import { describe, expect, it } from "vitest";
import { slugify, unique_slug } from "@/common/slug";
import { normalize_rect, rect_from_points, to_spreads } from "@/common/geometry";
import { build_folder_tree, folder_path, is_self_or_descendant } from "@/common/folder_tree";
import { safe_next } from "@/hooks/queries/use_auth";
import { page_overlays_schema } from "@/types/overlay";
import { click_select, move_ids } from "@/common/page_order";

describe("slug", () => {
  it("slugifies names", () => {
    expect(slugify("Autumn Catalog 2026!")).toBe("autumn-catalog-2026");
    expect(slugify("Crème Brûlée & Co")).toBe("creme-brulee-co");
    expect(slugify("---")).toBe("");
  });

  it("finds the next free slug", async () => {
    expect(await unique_slug("Book", async () => ["book", "book-2"])).toBe("book-3");
    expect(await unique_slug("Book", async () => [])).toBe("book");
  });
});

describe("geometry", () => {
  it("groups pages into spreads", () => {
    expect(to_spreads(5, "booklet")).toEqual([[1], [2, 3], [4, 5]]);
    expect(to_spreads(4, "booklet")).toEqual([[1], [2, 3], [4]]);
    expect(to_spreads(3, "single")).toEqual([[1], [2], [3]]);
  });

  it("keeps rects inside the page", () => {
    expect(rect_from_points(0.9, 0.9, 0.5, 0.6)).toMatchObject({ x: 0.5, y: 0.6 });
    const r = normalize_rect({ kind: "rect", x: 0.95, y: 0, w: 0.2, h: 0.1 });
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
    const tree = build_folder_tree(rows, { a1: 3 });
    expect(tree.map((n) => n.id)).toEqual(["b", "a"]);
    expect(tree[1].children[0]).toMatchObject({ id: "a1", publicationCount: 3 });
    expect(folder_path(tree, "a1").map((n) => n.name)).toEqual(["A", "A1"]);
  });

  it("detects cycles", () => {
    expect(is_self_or_descendant(rows, "a", "a1")).toBe(true);
    expect(is_self_or_descendant(rows, "a", "b")).toBe(false);
  });
});

describe("safeNext", () => {
  it("only allows same-site paths", () => {
    expect(safe_next("/w/acme")).toBe("/w/acme");
    expect(safe_next("//evil.com")).toBeNull();
    expect(safe_next("https://evil.com")).toBeNull();
    expect(safe_next("/\\evil.com")).toBeNull();
  });
});

describe("overlay schema", () => {
  it("accepts a product hotspot and rejects out-of-page coordinates", () => {
    const ok = page_overlays_schema.safeParse({
      schemaVersion: 1,
      items: [{ id: "h1", shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.3, h: 0.2 }, action: { type: "product", skus: ["KT-1"] } }],
    });
    expect(ok.success).toBe(true);
    const bad = page_overlays_schema.safeParse({
      schemaVersion: 1,
      items: [{ id: "h1", shape: { kind: "rect", x: 1.4, y: 0, w: 0.1, h: 0.1 }, action: { type: "page", page: 2 } }],
    });
    expect(bad.success).toBe(false);
  });
});

describe("page manager helpers", () => {
  const order = ["a", "b", "c", "d", "e"];
  it("moves several pages to a gap, keeping their order", () => {
    expect(move_ids(order, new Set(["b", "d"]), 0)).toEqual(["b", "d", "a", "c", "e"]);
    expect(move_ids(order, new Set(["a", "c"]), 5)).toEqual(["b", "d", "e", "a", "c"]);
    expect(move_ids(order, new Set(["a", "b"]), 4)).toEqual(["c", "d", "a", "b", "e"]);
    expect(move_ids(order, new Set(["c"]), 3)).toEqual(order); // dropped right where it was
  });
  it("selects like a file manager", () => {
    let s = click_select(order, new Set(), null, "b", { toggle: false, range: false });
    s = click_select(order, s.selected, s.anchor, "d", { toggle: false, range: true });
    expect([...s.selected]).toEqual(["b", "c", "d"]);
    s = click_select(order, s.selected, s.anchor, "c", { toggle: true, range: false });
    expect([...s.selected].sort()).toEqual(["b", "d"]);
  });
});
