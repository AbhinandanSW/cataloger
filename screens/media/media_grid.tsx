import { AssetTile } from "@/components/media_library";
import type { AssetItem } from "@/types/api";

type MediaGridProps = { items: AssetItem[]; loading: boolean; filtered: boolean; onOpen: (id: string) => void };

export function MediaGrid({ items, loading, filtered, onOpen }: MediaGridProps) {
  if (loading) return <p className="text-sm text-muted">Loading…</p>;

  if (items.length === 0) {
    return (
      <p className="rounded-lg border-2 border-dashed border-line-strong px-4 py-14 text-center text-muted">
        {filtered ? "Nothing matches." : "No media yet. Upload product photos, lifestyle shots or short videos."}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3.5 rounded-lg border border-line bg-surface p-4">
      {items.map((item) => (
        <AssetTile key={item.id} item={item} onClick={() => onOpen(item.id)} />
      ))}
    </div>
  );
}
