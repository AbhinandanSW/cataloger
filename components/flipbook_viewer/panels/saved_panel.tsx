import { ProductThumb } from "../reader_ui";
import type { SavedItem } from "../types";

/** Products the reader saved with ♡. */
export function SavedPanel({ items, onRemove }: { items: SavedItem[]; onRemove: (sku: string) => void }) {
  if (items.length === 0) return <p className="text-sm text-reader-muted">Tap ♡ on a product to save it here.</p>;

  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {items.map((item) => (
        <li key={item.sku} className="grid grid-cols-[40px_1fr_auto] items-center gap-2 text-xs">
          <ProductThumb src={item.image} size={40} className="rounded-[4px]" />
          <span>
            {item.url ? (
              <a href={item.url} target="_blank" rel="noreferrer" className="text-reader-ink">
                {item.title}
              </a>
            ) : (
              item.title
            )}
            <small className="block text-reader-muted">{item.sku}</small>
          </span>
          <button type="button" onClick={() => onRemove(item.sku)} aria-label={`Remove ${item.title}`} className="cursor-pointer border-0 bg-transparent text-base text-reader-muted">
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
