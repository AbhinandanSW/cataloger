/** Pure helpers for the page manager (selection and drag-and-drop of page ids). */

/**
 * Moves the `moving` ids to `dropIndex` (a gap in the current order: 0 = before the first
 * page, order.length = after the last). Moved pages keep their relative order.
 */
export function move_ids(order: string[], moving: ReadonlySet<string>, drop_index: number): string[] {
  const before = order.slice(0, drop_index).filter((id) => !moving.has(id));
  const after = order.slice(drop_index).filter((id) => !moving.has(id));
  return [...before, ...order.filter((id) => moving.has(id)), ...after];
}

/** Click selection like a file manager: plain click, Ctrl/Cmd toggles, Shift selects a range. */
export function click_select(
  order: string[],
  selected: ReadonlySet<string>,
  anchor: string | null,
  id: string,
  mods: { toggle: boolean; range: boolean },
): { selected: Set<string>; anchor: string } {
  if (mods.range && anchor && order.includes(anchor)) {
    const [a, b] = [order.indexOf(anchor), order.indexOf(id)].sort((x, y) => x - y);
    const range = order.slice(a, b + 1);
    return { selected: new Set(mods.toggle ? [...selected, ...range] : range), anchor };
  }
  if (mods.toggle) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return { selected: next, anchor: id };
  }
  return { selected: new Set([id]), anchor: id };
}

export const same_order = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
