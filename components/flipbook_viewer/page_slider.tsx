type PageSliderProps = { label: string; pageCount: number; spreadCount: number; spreadIndex: number; onSpread: (index: number) => void };

/** The bar under the reader: current pages, a slider through the spreads, the page count. */
export function PageSlider({ label, pageCount, spreadCount, spreadIndex, onSpread }: PageSliderProps) {
  const number_class = "min-w-10 text-center font-mono text-xs text-reader-muted";

  return (
    <footer className="flex flex-none items-center gap-3 border-t border-reader-line bg-reader-panel px-4 py-2">
      <span className={number_class}>{label}</span>
      <input
        type="range"
        min={0}
        max={spreadCount - 1}
        value={spreadIndex}
        onChange={(event) => onSpread(Number(event.target.value))}
        aria-label="Go to page"
        className="flex-1 accent-reader-accent"
      />
      <span className={number_class}>{pageCount}</span>
    </footer>
  );
}
